"""FastAPI entry point. The browser only has access to these queue operations."""

import asyncio
import logging
import os
from collections import defaultdict
from contextlib import asynccontextmanager
from threading import Lock
import secrets
import time
from hmac import compare_digest
from typing import Annotated, Literal
from uuid import UUID

import httpx
import jwt
from dotenv import load_dotenv
from fastapi import Depends, FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import BaseModel, EmailStr, Field, StringConstraints
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError

from db import Account, DemoLogin, Event, Location, Queue, Service, Store, Ticket
from db import new_id, password_hash, seed_demo
from notifications import (
    configured_channels,
    enqueue,
    notification_updates,
    process_outbox,
)
from product_api import is_public, setup_product
from product_db import (
    OnboardingPending,
    ServiceProfile,
    allocate_number,
    business_details,
    display_number,
    operating_open,
)
from queue_logic import (
    HOLD_SECONDS,
    active_tickets,
    change_status,
    choose_ticket,
    estimate_minutes,
    ticket_view,
)

Label = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)
]
Role = Literal["customer", "business"]
Action = Literal["call", "serve", "skip", "recall", "cancel"]


class Credentials(BaseModel):
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)


class Profile(BaseModel):
    name: Label
    role: Role


class Registration(Credentials, Profile):
    pass


class LocationForm(BaseModel):
    name: Label
    address: Annotated[
        str, StringConstraints(strip_whitespace=True, min_length=1, max_length=180)
    ]
    category: Literal["Clinic", "Salon", "Service center", "Other"]


class ServiceForm(BaseModel):
    name: Label
    minutes: int = Field(ge=1, le=120)
    description: str = Field(default="", max_length=1000)
    capacity: int = Field(default=100, ge=1, le=500)


class OpenForm(BaseModel):
    is_open: bool


class StaffAction(BaseModel):
    action: Action
    ticket_id: str | None = None


def now_seconds():
    return int(time.time())


def require_role(account, role):
    if account.role != role:
        raise HTTPException(403, f"This action requires a {role} account.")


def location_view(location):
    return {
        key: getattr(location, key)
        for key in ("id", "name", "address", "category", "is_open")
    }


def service_view(service):
    return {
        key: getattr(service, key) for key in ("id", "location_id", "name", "minutes")
    }


def queue_view(queue, service, location, active, now, details=None, capacity=100):
    waiting = sum(ticket.status == "waiting" for ticket in active)
    called = next((ticket for ticket in active if ticket.status == "called"), None)
    is_open = queue.is_open and operating_open(location, details or {}, now)
    return {
        "id": queue.id,
        "service": service_view(service),
        "location": {
            **location_view(location),
            "public": (details or {}).get("public", True),
        },
        "queue_open": queue.is_open,
        "is_open": is_open,
        "waiting": waiting,
        "joinable": is_open and waiting < capacity,
        "now_serving_number": display_number(called) if called else None,
        "eta": estimate_minutes(
            waiting, service.minutes, called.called_at if called else None, now
        )
        if is_open
        else None,
        "now_serving": f"{queue.code}-{called.number:03d}" if called else None,
    }


def create_app(
    *,
    mode,
    database_url,
    supabase_url="",
    publishable_key="",
    frontend_origin="http://localhost:5173",
    clock=now_seconds,
    seed=True,
    notification_mode="simulator",
    public_origin="",
    run_worker=False,
):
    if mode not in ("demo", "live"):
        raise RuntimeError("APP_MODE must be demo or live.")
    demo = mode == "demo"
    if not demo and (
        not supabase_url.startswith("https://")
        or not publishable_key
        or not database_url.startswith(("postgresql://", "postgresql+psycopg://"))
    ):
        raise RuntimeError(
            "Live mode requires a Supabase HTTPS URL, publishable key, and PostgreSQL URL."
        )
    if demo and not database_url.startswith("sqlite"):
        raise RuntimeError("Demo mode requires SQLite.")
    store = Store(database_url.replace("postgresql://", "postgresql+psycopg://", 1))
    if demo and seed:
        seed_demo(store, clock())
    demo_secret = secrets.token_hex(32)
    bearer = HTTPBearer(auto_error=False)

    @asynccontextmanager
    async def lifespan(_app):
        async def worker():
            while True:
                try:
                    await asyncio.to_thread(refresh_queue_notifications, clock())
                    await asyncio.to_thread(
                        process_outbox,
                        store,
                        clock(),
                        "live"
                        if mode == "live" and notification_mode == "live"
                        else "simulator",
                        public_origin,
                    )
                except Exception:
                    logging.getLogger("queueless").error(
                        "Notification job processing failed."
                    )
                await asyncio.sleep(12)

        task = asyncio.create_task(worker()) if run_worker else None
        try:
            yield
        finally:
            if task:
                task.cancel()
                await asyncio.gather(task, return_exceptions=True)

    app = FastAPI(title="QueueLess API", version="2.0", lifespan=lifespan)
    rate_lock = Lock()
    counts = defaultdict(int)
    window = -1

    @app.middleware("http")
    async def private_api(request: Request, call_next):
        from fastapi.responses import JSONResponse

        nonlocal window
        path = request.url.path
        if path.startswith("/api/") and request.method in ("POST", "PATCH"):
            scope = (
                "demo-auth"
                if path in ("/api/demo/login", "/api/demo/register")
                else "write"
            )
            key = (request.client.host if request.client else "unknown", scope)
            with rate_lock:
                minute = int(time.monotonic() // 60)
                if minute != window:
                    counts.clear()
                    window = minute
                counts[key] += 1
                limited = counts[key] > (12 if scope == "demo-auth" else 120)
            if limited:
                return JSONResponse(
                    {"detail": "Too many requests. Try again in a minute."},
                    status_code=429,
                    headers={"Retry-After": "60", "Cache-Control": "no-store"},
                )
        response = await call_next(request)
        if path.startswith("/api/") and path != "/api/places":
            response.headers["Cache-Control"] = "no-store"
        return response

    app.state.store = store
    app.add_middleware(
        CORSMiddleware,
        allow_origins=[frontend_origin],
        allow_methods=["GET", "POST", "PATCH"],
        allow_headers=["Authorization", "Content-Type"],
    )

    def demo_token(account_id):
        return {
            "access_token": jwt.encode(
                {"sub": account_id, "exp": now_seconds() + 86400},
                demo_secret,
                algorithm="HS256",
            )
        }

    def identity(
        request: Request,
        credentials: HTTPAuthorizationCredentials | None = Depends(bearer),
    ):
        if credentials is None:
            raise HTTPException(401, "Sign in to continue.")
        token = credentials.credentials
        if demo:
            try:
                return jwt.decode(
                    token,
                    demo_secret,
                    algorithms=["HS256"],
                    options={"require": ["exp", "sub"]},
                )["sub"]
            except jwt.InvalidTokenError:
                raise HTTPException(
                    401, "Your demo session expired. Sign in again."
                ) from None
        try:
            res = httpx.get(
                f"{supabase_url.rstrip('/')}/auth/v1/user",
                headers={"apikey": publishable_key, "Authorization": f"Bearer {token}"},
                timeout=5,
            )
        except httpx.RequestError:
            raise HTTPException(
                503, "Authentication is temporarily unavailable."
            ) from None
        if res.status_code in (401, 403):
            raise HTTPException(401, "Your session expired. Sign in again.")
        if res.status_code != 200:
            raise HTTPException(503, "Authentication is temporarily unavailable.")
        try:
            user = res.json()
            request.state.verified_email = (
                user.get("email") if user.get("email_confirmed_at") else None
            )
            request.state.verified_phone = (
                user.get("phone") if user.get("phone_confirmed_at") else None
            )
            return str(UUID(user["id"]))
        except (KeyError, ValueError, TypeError):
            raise HTTPException(
                503, "Authentication returned an invalid user."
            ) from None

    def actor(account_id: str = Depends(identity)):
        with store.session() as db:
            account = db.get(Account, account_id)
            if not account:
                raise HTTPException(404, "Complete your QueueLess profile to continue.")
            db.expunge(account)
            return account

    def get_location(db, location_id, owner=None):
        statement = select(Location).where(Location.id == location_id)
        if owner:
            statement = statement.where(Location.owner_id == owner.id)
        location = db.scalar(statement.with_for_update())
        if not location:
            raise HTTPException(404, "Location not found.")
        return location

    def lock_queue(db, queue_id, owner=None):
        ids = db.execute(
            select(Queue.service_id, Service.location_id)
            .join(Service)
            .where(Queue.id == queue_id)
        ).one_or_none()
        if not ids:
            raise HTTPException(404, "Queue not found.")
        # All mutations acquire the location lock before touching queue state.
        location = get_location(db, ids.location_id, owner)
        queue = db.get(Queue, queue_id)
        service = db.get(Service, ids.service_id)
        return queue, service, location

    queue_catalog = (
        select(Queue, Service, Location)
        .join(Service, Queue.service_id == Service.id)
        .join(Location, Service.location_id == Location.id)
    )

    def catalog_row(db, queue_id):
        row = db.execute(queue_catalog.where(Queue.id == queue_id)).one_or_none()
        if not row:
            raise HTTPException(404, "Queue not found.")
        return row

    def public_queue(db, queue, service, location, now):
        active = db.scalars(
            select(Ticket).where(
                Ticket.queue_id == queue.id,
                Ticket.status.in_(("waiting", "called")),
                Ticket.expires_at > now,
            )
        ).all()
        profile = db.get(ServiceProfile, service.id)
        return queue_view(
            queue,
            service,
            location,
            active,
            now,
            business_details(db, location),
            profile.capacity if profile else 100,
        )

    @app.get("/api/config")
    def config():
        return {"mode": mode}

    @app.post("/api/demo/register", status_code=201)
    def register(form: Registration):
        if not demo:
            raise HTTPException(404, "Demo accounts are disabled.")
        account_id = new_id()
        try:
            with store.session(write=True) as db:
                db.add(Account(id=account_id, name=form.name, role=form.role))
                db.flush()
                db.add(OnboardingPending(account_id=account_id))
                db.add(
                    DemoLogin(
                        email=form.email.lower(),
                        account_id=account_id,
                        password_hash=password_hash(form.password),
                    )
                )
        except IntegrityError:
            raise HTTPException(409, "This email is already registered.") from None
        return demo_token(account_id)

    @app.post("/api/demo/login")
    def login(form: Credentials):
        if not demo:
            raise HTTPException(404, "Demo accounts are disabled.")
        with store.session() as db:
            entry = db.get(DemoLogin, form.email.lower())
            salt = (
                bytes.fromhex(entry.password_hash.split(":")[0]) if entry else bytes(16)
            )
            candidate = password_hash(form.password, salt)
            if not entry or not compare_digest(entry.password_hash, candidate):
                raise HTTPException(401, "Email or password is incorrect.")
            return demo_token(entry.account_id)

    @app.get("/api/me")
    def me(account: Account = Depends(actor)):
        with store.session() as db:
            ready = db.get(OnboardingPending, account.id) is None
        return {"name": account.name, "role": account.role, "onboarded": ready}

    @app.post("/api/me", status_code=201)
    def create_profile(form: Profile, account_id: str = Depends(identity)):
        try:
            with store.session(write=True) as db:
                db.add(Account(id=account_id, name=form.name, role=form.role))
                db.flush()
                db.add(OnboardingPending(account_id=account_id))
        except IntegrityError:
            raise HTTPException(409, "This account already has a profile.") from None
        return form

    @app.get("/api/queues")
    def browse():
        now = clock()
        with store.session() as db:
            rows = db.execute(queue_catalog.order_by(Location.name, Service.name)).all()
            return [
                public_queue(db, *row, now) for row in rows if is_public(db, row[2])
            ]

    @app.get("/api/queues/{queue_id}")
    def queue_detail(queue_id: str):
        with store.session() as db:
            queue, service, location = catalog_row(db, queue_id)
            if not is_public(db, location):
                raise HTTPException(404, "Queue not found.")
            return public_queue(db, queue, service, location, clock())

    @app.post("/api/queues/{queue_id}/join", status_code=201)
    def join(queue_id: str, account: Account = Depends(actor)):
        require_role(account, "customer")
        with store.session(write=True) as db:
            queue, service, location = lock_queue(db, queue_id)
            now = clock()
            if not is_public(db, location):
                raise HTTPException(404, "Queue not found.")
            if not (
                queue.is_open
                and operating_open(location, business_details(db, location), now)
            ):
                raise HTTPException(409, "This queue is currently closed.")
            active = active_tickets(db, queue.id, now)
            if any(ticket.customer_id == account.id for ticket in active):
                raise HTTPException(
                    409, "You already have an active token in this queue."
                )
            profile = db.get(ServiceProfile, service.id)
            if sum(item.status == "waiting" for item in active) >= (
                profile.capacity if profile else 100
            ):
                raise HTTPException(409, "This queue is full. Try again later.")
            db.flush()
            ticket = Ticket(
                queue_id=queue.id,
                customer_id=account.id,
                number=queue.next_number,
                status="waiting",
                joined_at=now,
                updated_at=now,
                expires_at=now + HOLD_SECONDS,
            )
            queue.next_number += 1
            db.add(ticket)
            db.flush()
            allocate_number(db, ticket, now)
            db.add(Event(ticket_id=ticket.id, status="waiting", occurred_at=now))
            view = ticket_view(ticket, queue, active, service.minutes, now)
            enqueue(db, ticket, location, service, "joined", now, view["eta"])
            return view

    @app.get("/api/tickets")
    def customer_tickets(account: Account = Depends(actor)):
        require_role(account, "customer")
        with store.session() as db:
            queue_ids = db.scalars(
                select(Ticket.queue_id)
                .where(Ticket.customer_id == account.id)
                .distinct()
                .order_by(Ticket.queue_id)
            ).all()
            # Expiry is persisted by mutations. This read presents expired tickets immediately.
            now = clock()
            result = []
            for queue_id in queue_ids:
                queue, service, location = catalog_row(db, queue_id)
                active = db.scalars(
                    select(Ticket).where(
                        Ticket.queue_id == queue_id,
                        Ticket.status.in_(("waiting", "called")),
                        Ticket.expires_at > now,
                    )
                ).all()
                tickets = db.scalars(
                    select(Ticket)
                    .where(
                        Ticket.customer_id == account.id, Ticket.queue_id == queue_id
                    )
                    .order_by(Ticket.number.desc())
                    .limit(100)
                ).all()
                for ticket in tickets:
                    item = ticket_view(ticket, queue, active, service.minutes, now)
                    if (
                        ticket.status in ("waiting", "called", "skipped")
                        and ticket.expires_at <= now
                    ):
                        item.update(status="expired", position=None, eta=None)
                    result.append(
                        {
                            **item,
                            "service": service.name,
                            "location": location.name,
                        }
                    )
            return sorted(result, key=lambda item: item["joined_at"], reverse=True)

    @app.post("/api/tickets/{ticket_id}/cancel")
    def leave(ticket_id: str, account: Account = Depends(actor)):
        require_role(account, "customer")
        with store.session(write=True) as db:
            queue_id = db.scalar(
                select(Ticket.queue_id).where(
                    Ticket.id == ticket_id, Ticket.customer_id == account.id
                )
            )
            if not queue_id:
                raise HTTPException(404, "Token not found.")
            queue, service, location = lock_queue(db, queue_id)
            now = clock()
            active = active_tickets(db, queue.id, now)
            ticket, status = choose_ticket("cancel", active, ticket_id)
            change_status(db, ticket, status, now)
            enqueue(db, ticket, location, service, "cancelled", now)
            return ticket_view(ticket, queue, active, service.minutes, now)

    @app.get("/api/business")
    def business(account: Account = Depends(actor)):
        require_role(account, "business")
        with store.session() as db:
            locations = db.scalars(
                select(Location)
                .where(Location.owner_id == account.id)
                .order_by(Location.name)
            ).all()
            services = db.scalars(
                select(Service)
                .join(Location)
                .where(Location.owner_id == account.id)
                .order_by(Service.name)
            ).all()
            rows = db.execute(
                queue_catalog.where(Location.owner_id == account.id).order_by(
                    Service.name
                )
            ).all()
            now = clock()
            return {
                "locations": [
                    {**location_view(item), "public": is_public(db, item)}
                    for item in locations
                ],
                "services": [service_view(item) for item in services],
                "queues": [public_queue(db, *row, now) for row in rows],
            }

    @app.post("/api/business/locations", status_code=201)
    def add_location(form: LocationForm, account: Account = Depends(actor)):
        require_role(account, "business")
        if not demo:
            raise HTTPException(
                422,
                "Register a complete location through the business profiles endpoint.",
            )
        with store.session(write=True) as db:
            location = Location(owner_id=account.id, **form.model_dump())
            db.add(location)
            db.flush()
            return location_view(location)

    @app.post("/api/business/locations/{location_id}/services", status_code=201)
    def add_service(
        location_id: str, form: ServiceForm, account: Account = Depends(actor)
    ):
        require_role(account, "business")
        try:
            with store.session(write=True) as db:
                get_location(db, location_id, account)
                service = Service(
                    location_id=location_id, name=form.name, minutes=form.minutes
                )
                db.add(service)
                db.flush()
                db.add(
                    ServiceProfile(
                        service_id=service.id,
                        description=form.description,
                        capacity=form.capacity,
                    )
                )
                return service_view(service)
        except IntegrityError:
            raise HTTPException(
                409, "That service already exists at this location."
            ) from None

    @app.post("/api/business/services/{service_id}/queue", status_code=201)
    def add_queue(service_id: str, account: Account = Depends(actor)):
        require_role(account, "business")
        try:
            with store.session(write=True) as db:
                location_id = db.scalar(
                    select(Service.location_id).where(Service.id == service_id)
                )
                get_location(db, location_id, account)
                queue = Queue(service_id=service_id)
                db.add(queue)
                db.flush()
                return {"id": queue.id}
        except IntegrityError:
            raise HTTPException(409, "This service already has a queue.") from None

    def close_active(db, queue_id, now):
        _, service, location = catalog_row(db, queue_id)
        for ticket in active_tickets(db, queue_id, now):
            change_status(db, ticket, "cancelled", now)
            enqueue(db, ticket, location, service, "cancelled", now)

    @app.patch("/api/business/locations/{location_id}")
    def toggle_location(
        location_id: str, form: OpenForm, account: Account = Depends(actor)
    ):
        require_role(account, "business")
        with store.session(write=True) as db:
            location = get_location(db, location_id, account)
            location.is_open = form.is_open
            if not form.is_open:
                now = clock()
                queue_ids = db.scalars(
                    select(Queue.id)
                    .join(Service)
                    .where(Service.location_id == location_id)
                )
                for queue_id in queue_ids.all():
                    close_active(db, queue_id, now)
            return location_view(location)

    @app.patch("/api/business/queues/{queue_id}")
    def toggle_queue(queue_id: str, form: OpenForm, account: Account = Depends(actor)):
        require_role(account, "business")
        with store.session(write=True) as db:
            queue, _, _ = lock_queue(db, queue_id, account)
            queue.is_open = form.is_open
            if not form.is_open:
                close_active(db, queue_id, clock())
            return {"is_open": queue.is_open}

    @app.post("/api/business/queues/{queue_id}/actions")
    def staff_action(
        queue_id: str, form: StaffAction, account: Account = Depends(actor)
    ):
        require_role(account, "business")
        with store.session(write=True) as db:
            queue, service, location = lock_queue(db, queue_id, account)
            now = clock()
            if not (queue.is_open and location.is_open):
                raise HTTPException(409, "Open the location and queue first.")
            active = active_tickets(db, queue_id, now)
            ticket, status = choose_ticket(form.action, active, form.ticket_id)
            change_status(db, ticket, status, now, service_minutes=service.minutes)
            event = {
                "called": "called",
                "served": "completed",
                "cancelled": "cancelled",
            }.get(status)
            if event:
                enqueue(
                    db,
                    ticket,
                    location,
                    service,
                    event,
                    now,
                    0 if status == "called" else None,
                )
            notification_updates(db, location, service, active, now, ticket_view, queue)
            return ticket_view(ticket, queue, active, service.minutes, now)

    @app.get("/api/business/queues/{queue_id}")
    def staff_queue(queue_id: str, account: Account = Depends(actor)):
        require_role(account, "business")
        with store.session(write=True) as db:
            queue, service, location = lock_queue(db, queue_id, account)
            now = clock()
            active = active_tickets(db, queue_id, now)
            notification_updates(db, location, service, active, now, ticket_view, queue)
            db.flush()
            history = db.scalars(
                select(Ticket)
                .where(
                    Ticket.queue_id == queue_id,
                    Ticket.status.in_(("served", "cancelled", "expired")),
                )
                .order_by(Ticket.updated_at.desc(), Ticket.number.desc())
                .limit(50)
            ).all()
            day_start = now - now % 86400
            counts = dict(
                db.execute(
                    select(Event.status, func.count())
                    .join(Ticket)
                    .where(Ticket.queue_id == queue_id, Event.occurred_at >= day_start)
                    .group_by(Event.status)
                ).all()
            )
            return {
                **queue_view(
                    queue,
                    service,
                    location,
                    active,
                    now,
                    business_details(db, location),
                ),
                "active": [
                    ticket_view(ticket, queue, active, service.minutes, now)
                    for ticket in active
                ],
                "history": [
                    ticket_view(ticket, queue, active, service.minutes, now)
                    for ticket in history
                ],
                "today": {
                    status: counts.get(status, 0)
                    for status in ("waiting", "served", "cancelled", "expired")
                },
            }

    def refresh_queue_notifications(now):
        with store.session() as db:
            queue_ids = db.scalars(
                select(Ticket.queue_id)
                .where(
                    Ticket.status == "waiting",
                    Ticket.expires_at > now,
                )
                .distinct()
            ).all()
        for queue_id in queue_ids:
            with store.session(write=True) as db:
                queue, service, location = lock_queue(db, queue_id)
                active = active_tickets(db, queue_id, now)
                notification_updates(
                    db, location, service, active, now, ticket_view, queue
                )

    @app.get("/api/integrations")
    def integrations():
        enabled = (
            not demo
            and notification_mode == "live"
            and public_origin.startswith("https://")
        )
        return {
            "notifications": "providers" if enabled else "simulator",
            "channels": {
                key: enabled and configured
                for key, configured in configured_channels().items()
            },
        }

    setup_product(
        app,
        store,
        actor,
        require_role,
        get_location,
        catalog_row,
        public_queue,
        clock,
        demo,
    )
    return app


def from_env():
    load_dotenv()
    mode = os.getenv("APP_MODE", "demo")
    return create_app(
        mode=mode,
        database_url=os.getenv("DATABASE_URL")
        or ("sqlite:///queueless.sqlite3" if mode == "demo" else ""),
        supabase_url=os.getenv("SUPABASE_URL", ""),
        publishable_key=os.getenv("SUPABASE_PUBLISHABLE_KEY", ""),
        frontend_origin=os.getenv("FRONTEND_ORIGIN", "http://localhost:5173"),
        notification_mode=os.getenv("NOTIFICATION_MODE", "simulator"),
        public_origin=os.getenv("PUBLIC_FRONTEND_URL", ""),
        run_worker=True,
    )
