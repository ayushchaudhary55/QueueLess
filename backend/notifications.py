"""Transactional outbox and channel adapters for QueueLess notifications."""

import hashlib
import json
import os
import secrets
from urllib.parse import quote

import httpx
from sqlalchemy import func, select

from db import Ticket
from product_db import CustomerProfile, Delivery, TrackingLink, display_number

EVENTS = {
    "joined": "You joined the queue",
    "approaching": "Your turn is approaching",
    "called": "It is your turn",
    "delayed": "Your estimated wait increased",
    "cancelled": "Your token was cancelled",
    "completed": "Your service is complete",
}
CHANNELS = ("sms", "whatsapp", "email")
MAX_MESSAGES_PER_HOUR = 12
PROVIDER_SETTINGS = {
    "email": ("RESEND_API_KEY", "NOTIFICATION_EMAIL_FROM"),
    "sms": ("TWILIO_ACCOUNT_SID", "TWILIO_AUTH_TOKEN", "TWILIO_SMS_FROM"),
    "whatsapp": (
        "TWILIO_ACCOUNT_SID",
        "TWILIO_AUTH_TOKEN",
        "TWILIO_WHATSAPP_FROM",
        "TWILIO_WHATSAPP_TEMPLATE_SID",
    ),
}


def configured_channels():
    return {
        channel: all(os.getenv(name) for name in settings)
        for channel, settings in PROVIDER_SETTINGS.items()
    }


def digest(value):
    return hashlib.sha256(value.encode()).hexdigest()


def enqueue(db, ticket, location, service, event, now, eta=None):
    if db.get(Delivery, (ticket.id, event, "in_app")):
        return
    payload = {
        "business": location.name,
        "service": service.name,
        "number": display_number(ticket),
        "title": EVENTS[event],
        "status": ticket.status,
        "eta": eta,
    }
    profile = db.get(CustomerProfile, ticket.customer_id)
    preferences = profile.details.get("notifications", {}) if profile else {}
    if event == "completed" and not preferences.get("completed"):
        return
    db.add(
        Delivery(
            ticket_id=ticket.id,
            event=event,
            channel="in_app",
            status="available",
            payload=payload,
            created_at=now,
            next_attempt=now,
        )
    )
    if not preferences.get("consent"):
        return
    channels = [channel for channel in CHANNELS if preferences.get(channel)]
    if not channels:
        return
    value = secrets.token_urlsafe(32)
    db.add(
        TrackingLink(digest=digest(value), ticket_id=ticket.id, expires_at=now + 86400)
    )
    for channel in channels:
        db.add(
            Delivery(
                ticket_id=ticket.id,
                event=event,
                channel=channel,
                status="pending",
                payload={**payload, "tracking": value},
                created_at=now,
                next_attempt=now,
            )
        )


def notification_updates(db, location, service, active, now, ticket_view, queue):
    for ticket in active:
        if ticket.status != "waiting":
            continue
        view = ticket_view(ticket, queue, active, service.minutes, now)
        if now - ticket.joined_at >= 30 and view["position"] <= 3 and view["eta"] <= 10:
            enqueue(db, ticket, location, service, "approaching", now, view["eta"])
        joined = db.get(Delivery, (ticket.id, "joined", "in_app"))
        initial_eta = joined.payload["eta"] if joined else None
        if initial_eta is not None and view["eta"] >= initial_eta + 15:
            enqueue(db, ticket, location, service, "delayed", now, view["eta"])


def send_provider(channel, destination, payload, key, origin):
    if not configured_channels()[channel]:
        raise ValueError("Channel credentials are missing.")
    if not origin.startswith("https://"):
        raise ValueError("An HTTPS frontend URL is required for external deliveries.")
    link = origin.rstrip("/") + "/track/shared/" + quote(payload["tracking"], safe="")
    eta = "Unavailable" if payload["eta"] is None else f"{payload['eta']} min"
    text = (
        f"QueueLess: {payload['title']}. {payload['business']} · {payload['service']}. "
        f"Token {payload['number']} ({payload['status']}). Estimated wait: {eta}. Track: {link}"
    )
    if channel == "email":
        return httpx.post(
            "https://api.resend.com/emails",
            headers={
                "Authorization": "Bearer " + os.environ["RESEND_API_KEY"],
                "Idempotency-Key": key,
            },
            json={
                "from": os.environ["NOTIFICATION_EMAIL_FROM"],
                "to": [destination],
                "subject": "QueueLess · " + payload["title"],
                "text": text,
            },
            timeout=8,
        )
    account = os.environ["TWILIO_ACCOUNT_SID"]
    data = (
        {"From": os.environ["TWILIO_SMS_FROM"], "To": destination, "Body": text}
        if channel == "sms"
        else {
            "From": os.environ["TWILIO_WHATSAPP_FROM"],
            "To": "whatsapp:" + destination,
            "ContentSid": os.environ["TWILIO_WHATSAPP_TEMPLATE_SID"],
            "ContentVariables": json.dumps(
                {
                    "1": payload["title"],
                    "2": payload["business"],
                    "3": payload["service"],
                    "4": str(payload["number"]),
                    "5": payload["status"],
                    "6": eta,
                    "7": link,
                },
                ensure_ascii=False,
            ),
        }
    )
    return httpx.post(
        f"https://api.twilio.com/2010-04-01/Accounts/{quote(account, safe='')}/Messages.json",
        auth=(account, os.environ["TWILIO_AUTH_TOKEN"]),
        data=data,
        timeout=8,
    )


def process_outbox(store, now, mode, origin):
    """Claim one job per transaction. A crashed send stays uncertain and is never resent."""
    for _ in range(20):
        with store.session(write=True) as db:
            db.query(Delivery).filter(
                Delivery.status == "sending", Delivery.next_attempt <= now
            ).update(
                {Delivery.status: "uncertain"},
                synchronize_session=False,
            )
            job = db.scalar(
                select(Delivery)
                .where(
                    Delivery.status.in_(("pending", "retry")),
                    Delivery.next_attempt <= now,
                )
                .order_by(
                    Delivery.created_at,
                    Delivery.ticket_id,
                    Delivery.event,
                    Delivery.channel,
                )
                .limit(1)
                .with_for_update(skip_locked=True)
            )
            if job is None:
                return
            key = (job.ticket_id, job.event, job.channel)
            profile = db.scalar(
                select(CustomerProfile)
                .where(
                    CustomerProfile.account_id
                    == db.get(Ticket, job.ticket_id).customer_id
                )
                .with_for_update()
            )
            details = profile.details if profile else {}
            preferences = details.get("notifications", {})
            destination = details.get("email" if job.channel == "email" else "phone")
            if (
                not preferences.get("consent")
                or not preferences.get(job.channel)
                or not destination
            ):
                job.status = "suppressed"
                continue
            if mode != "live":
                job.status = "simulated"
                continue
            recent = db.scalar(
                select(func.count())
                .select_from(Delivery)
                .join(Ticket)
                .where(
                    Ticket.customer_id == profile.account_id,
                    Delivery.channel == job.channel,
                    Delivery.created_at >= now - 3600,
                    Delivery.status.in_(("accepted", "sending", "uncertain")),
                )
            )
            if recent >= MAX_MESSAGES_PER_HOUR:
                job.status = "rate_limited"
                continue
            job.status = "sending"
            job.attempts += 1
            attempt, payload = job.attempts, job.payload
            job.next_attempt = now + 300
        try:
            response = send_provider(
                key[2], destination, payload, ":".join(key), origin
            )
            if response.is_success:
                status = "accepted"
            elif response.status_code == 429 and attempt < 4:
                status = "retry"
            elif response.status_code >= 500:
                status = "uncertain"
            else:
                status = "failed"
        except (KeyError, ValueError):
            status = "unconfigured"
        except httpx.ConnectError:
            status = "retry" if attempt < 4 else "failed"
        except httpx.RequestError:
            status = "uncertain"
        with store.session(write=True) as db:
            job = db.get(Delivery, key)
            job.status = status
            job.next_attempt = now + 30 * 2**attempt
