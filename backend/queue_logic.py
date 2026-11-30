"""Queue order, lifecycle rules, and the estimated time until the next call."""

from fastapi import HTTPException
from sqlalchemy import select

from db import ACTIVE, Event, Ticket
from product_db import display_number, operating_date

HOLD_SECONDS = 2 * 60 * 60
CALL_GRACE_SECONDS = 10 * 60


def estimate_minutes(ahead, service_minutes, called_at, now):
    """Use the remaining configured service time for a currently called token."""
    remaining = 0
    if called_at is not None:
        elapsed_seconds = max(0, now - called_at)
        remaining = max(0, service_minutes - elapsed_seconds // 60)
    return ahead * service_minutes + remaining


def change_status(db, ticket, status, now, *, service_minutes=0):
    ticket.status = status
    ticket.updated_at = now
    if status == "called":
        ticket.called_at = now
        ticket.expires_at = now + CALL_GRACE_SECONDS + service_minutes * 60
    elif status == "skipped":
        ticket.expires_at = now + CALL_GRACE_SECONDS
    db.add(Event(ticket_id=ticket.id, status=status, occurred_at=now))


def active_tickets(db, queue_id, now):
    rows = db.scalars(
        select(Ticket)
        .where(Ticket.queue_id == queue_id, Ticket.status.in_(ACTIVE))
        .order_by(Ticket.number)
    ).all()
    active = []
    for ticket in rows:
        if ticket.expires_at <= now:
            change_status(db, ticket, "expired", ticket.expires_at)
        else:
            active.append(ticket)
    return active


def choose_ticket(action, tickets, ticket_id):
    called = next((ticket for ticket in tickets if ticket.status == "called"), None)
    if action in ("call", "recall") and called:
        raise HTTPException(409, "Finish, skip, or cancel the current token first.")
    if action == "call":
        ticket = next(
            (ticket for ticket in tickets if ticket.status == "waiting"), None
        )
        if not ticket:
            raise HTTPException(409, "Nobody is waiting in this queue.")
        return ticket, "called"
    ticket = next((ticket for ticket in tickets if ticket.id == ticket_id), None)
    if not ticket:
        raise HTTPException(409, "This token is no longer active.")
    allowed, new_status = {
        "serve": (("called",), "served"),
        "skip": (("called",), "skipped"),
        "recall": (("skipped",), "called"),
        "cancel": (ACTIVE, "cancelled"),
    }[action]
    if ticket.status not in allowed:
        raise HTTPException(409, f"Cannot {action} a {ticket.status} token.")
    return ticket, new_status


def ticket_view(ticket, queue, active, minutes, now):
    waiting_ahead = sum(
        item.status == "waiting" and item.number < ticket.number for item in active
    )
    called = next((item for item in active if item.status == "called"), None)
    position = None
    eta = None
    if ticket.status == "waiting":
        position = waiting_ahead + int(called is not None) + 1
        eta = estimate_minutes(
            waiting_ahead, minutes, called.called_at if called else None, now
        )
    elif ticket.status == "called":
        position, eta = 1, 0
    return {
        "id": ticket.id,
        "queue_id": ticket.queue_id,
        "token": f"{queue.code}-{ticket.number:03d}",
        "number": display_number(ticket),
        "operating_date": operating_date(ticket),
        "ahead": position - 1 if position is not None else None,
        "now_serving_number": display_number(called) if called else None,
        "now_serving_date": operating_date(called) if called else None,
        "status": ticket.status,
        "position": position,
        "eta": eta,
        "joined_at": ticket.joined_at,
        "expires_at": ticket.expires_at,
    }
