"""Profile, business directory, and token tracking API."""

import base64
import json
from pathlib import Path
from typing import Annotated, Literal

from fastapi import Depends, HTTPException, Query, Request
from pydantic import (
    BaseModel,
    EmailStr,
    Field,
    HttpUrl,
    StringConstraints,
    field_validator,
    model_validator,
)
from sqlalchemy import func, or_, select

from db import ACTIVE, Account, Location, Queue, Service, Ticket
from notifications import digest
from product_db import (
    BusinessProfile,
    CustomerProfile,
    OnboardingPending,
    Delivery,
    ServiceProfile,
    TrackingLink,
    business_details,
    operating_open,
)
from queue_logic import ticket_view

PLACES = json.loads(
    (Path(__file__).parent / "data" / "india.json").read_text(encoding="utf-8")
)
Label = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)
]
Phone = Annotated[str, StringConstraints(pattern=r"^\+[1-9][0-9]{7,14}$")]
Hours = Annotated[str, StringConstraints(pattern=r"^(?:[01][0-9]|2[0-3]):[0-5][0-9]$")]
Category = Literal["Clinic", "Salon", "Service center", "Other"]


class Place(BaseModel):
    state: Label
    city: Label
    locality: str = Field(default="", max_length=100)

    @model_validator(mode="after")
    def city_in_state(self):
        if not any(place[0] == self.city for place in PLACES.get(self.state, ())):
            raise ValueError(
                "Choose a city from the selected Indian state or union territory."
            )
        return self


class Preferences(BaseModel):
    consent: bool = False
    sms: bool = False
    whatsapp: bool = False
    email: bool = False
    completed: bool = False

    @model_validator(mode="after")
    def require_consent(self):
        if (self.sms or self.email or self.whatsapp) and not self.consent:
            raise ValueError("External delivery requires your explicit consent.")
        return self


class CustomerForm(Place):
    name: Label
    email: EmailStr
    phone: Phone
    notifications: Preferences = Field(default_factory=Preferences)


class BusinessForm(Place):
    name: Label
    category: Category
    address: Annotated[
        str, StringConstraints(strip_whitespace=True, min_length=1, max_length=180)
    ]
    description: Annotated[
        str, StringConstraints(strip_whitespace=True, min_length=1, max_length=1000)
    ]
    contact_name: Label
    email: EmailStr
    phone: Phone
    pin: Annotated[str, StringConstraints(pattern=r"^[1-9][0-9]{5}$")]
    opens: Hours
    closes: Hours
    image: str = Field(default="", max_length=400000)
    website: HttpUrl | None = None
    latitude: float | None = Field(default=None, ge=-90, le=90)
    longitude: float | None = Field(default=None, ge=-180, le=180)
    public: bool = False
    public_contact: bool = False

    @field_validator("image")
    @classmethod
    def safe_image(cls, value):
        if not value:
            return value
        header, separator, data = value.partition(",")
        if separator and header in (
            "data:image/png;base64",
            "data:image/jpeg;base64",
            "data:image/webp;base64",
        ):
            binary = base64.b64decode(data, validate=True)
            if len(binary) <= 290_000 and (
                (
                    header.startswith("data:image/png")
                    and binary.startswith(b"\x89PNG\r\n\x1a\n")
                )
                or (
                    header.startswith("data:image/jpeg")
                    and binary.startswith(b"\xff\xd8\xff")
                )
                or (
                    header.startswith("data:image/webp")
                    and binary.startswith(b"RIFF")
                    and binary[8:12] == b"WEBP"
                )
            ):
                return value
        else:
            from pydantic import TypeAdapter

            url = TypeAdapter(HttpUrl).validate_python(value)
            if (
                url.scheme == "https"
                and len(value) <= 2000
                and not url.username
                and not url.password
            ):
                return str(url)
        raise ValueError(
            "Use an HTTPS image URL or a PNG, JPEG, or WebP image under 290 KB."
        )

    @model_validator(mode="after")
    def check_hours(self):
        if self.opens == self.closes:
            raise ValueError("Opening and closing times must differ.")
        if (self.latitude is None) != (self.longitude is None):
            raise ValueError("Provide both map coordinates or leave both blank.")
        if not self.locality.strip():
            raise ValueError("Business locality is required.")
        return self


def is_public(db, location):
    profile = db.get(BusinessProfile, location.id)
    return profile is None or profile.public


def tracking_view(db, ticket, queue, service, location, now):
    active = db.scalars(
        select(Ticket).where(
            Ticket.queue_id == queue.id,
            Ticket.status.in_(("waiting", "called")),
            Ticket.expires_at > now,
        )
    ).all()
    view = ticket_view(ticket, queue, active, service.minutes, now)
    if ticket.status in ACTIVE and ticket.expires_at <= now:
        view.update(status="expired", position=None, eta=None, ahead=None)
    return {
        **view,
        "business": location.name,
        "service": service.name,
        "as_of": now,
        "queue_open": queue.is_open
        and operating_open(location, business_details(db, location), now),
    }


def setup_product(
    app,
    store,
    actor,
    require_role,
    get_location,
    catalog_row,
    public_queue,
    clock,
    demo,
):
    @app.get("/api/health")
    def health():
        with store.session() as db:
            db.execute(select(BusinessProfile.location_id).limit(1))
        return {"status": "ok"}

    @app.get("/api/places")
    def places():
        # Kept as a single locally hosted dataset so matching needs no external API.
        from fastapi.responses import JSONResponse

        return JSONResponse(PLACES, headers={"Cache-Control": "public, max-age=86400"})

    @app.get("/api/customer/profile")
    def customer_profile(account=Depends(actor)):
        require_role(account, "customer")
        with store.session() as db:
            profile = db.get(CustomerProfile, account.id)
            return {"name": account.name, **(profile.details if profile else {})}

    def finish_onboarding(db, identifier):
        pending = db.get(OnboardingPending, identifier)
        if pending:
            db.delete(pending)

    @app.patch("/api/customer/profile")
    def save_customer(form: CustomerForm, request: Request, account=Depends(actor)):
        if not demo:
            verified_email = getattr(request.state, "verified_email", "") or ""
            verified_phone = getattr(request.state, "verified_phone", "") or ""
            if (
                form.notifications.email
                and form.email.casefold() != verified_email.casefold()
            ):
                raise HTTPException(
                    422, "Email updates require your verified sign-in email."
                )
            if (
                form.notifications.sms or form.notifications.whatsapp
            ) and form.phone.lstrip("+") != verified_phone.lstrip("+"):
                raise HTTPException(
                    422,
                    "SMS and WhatsApp updates require your verified sign-in phone number.",
                )
        require_role(account, "customer")
        with store.session(write=True) as db:
            db.scalar(
                select(Account).where(Account.id == account.id).with_for_update()
            ).name = form.name
            db.merge(
                CustomerProfile(
                    account_id=account.id, details=form.model_dump(mode="json")
                )
            )
            finish_onboarding(db, account.id)
        return form

    def save_business(db, location, form):
        location.name, location.category, location.address = (
            form.name,
            form.category,
            form.address,
        )
        db.merge(
            BusinessProfile(
                location_id=location.id,
                state=form.state,
                city=form.city,
                public=form.public,
                details=form.model_dump(
                    mode="json", exclude={"state", "city", "public"}
                ),
            )
        )
        return {"id": location.id}

    @app.post("/api/business/profiles", status_code=201)
    def create_business(form: BusinessForm, account=Depends(actor)):
        require_role(account, "business")
        with store.session(write=True) as db:
            location = Location(
                owner_id=account.id,
                name=form.name,
                category=form.category,
                address=form.address,
            )
            db.add(location)
            db.flush()
            result = save_business(db, location, form)
            finish_onboarding(db, account.id)
            return result

    @app.get("/api/business/profiles/{identifier}")
    def get_business(identifier: str, account=Depends(actor)):
        require_role(account, "business")
        with store.session() as db:
            location = db.scalar(
                select(Location).where(
                    Location.id == identifier, Location.owner_id == account.id
                )
            )
            if not location:
                raise HTTPException(404, "Location not found.")
            return {
                **business_details(db, location),
                "name": location.name,
                "address": location.address,
                "category": location.category,
            }

    @app.patch("/api/business/profiles/{identifier}")
    def edit_business(identifier: str, form: BusinessForm, account=Depends(actor)):
        require_role(account, "business")
        with store.session(write=True) as db:
            return save_business(db, get_location(db, identifier, account), form)

    def card(db, location, now, detail=False):
        details = business_details(db, location)
        is_open = operating_open(location, details, now)
        rows = db.execute(
            select(Service, Queue, ServiceProfile)
            .outerjoin(Queue, Queue.service_id == Service.id)
            .outerjoin(ServiceProfile, ServiceProfile.service_id == Service.id)
            .where(Service.location_id == location.id)
            .order_by(Service.name)
        ).all()
        services = []
        for service, queue, profile in rows:
            snapshot = (
                public_queue(db, queue, service, location, now) if queue else None
            )
            services.append(
                {
                    "id": service.id,
                    "name": service.name,
                    "minutes": service.minutes,
                    "description": profile.description if profile else "",
                    "queue": snapshot,
                }
            )
        result = {
            "id": location.id,
            "name": location.name,
            "category": location.category,
            "is_open": is_open,
            "service_count": len(services),
            "available_count": sum(
                bool(row["queue"] and row["queue"]["joinable"]) for row in services
            ),
            **{
                key: details.get(key, "")
                for key in ("state", "city", "locality", "image")
            },
        }
        if detail:
            result.update(
                address=location.address,
                services=services,
                **{
                    key: details.get(key)
                    for key in (
                        "description",
                        "pin",
                        "opens",
                        "closes",
                        "website",
                        "latitude",
                        "longitude",
                    )
                },
                email=details.get("email") if details.get("public_contact") else None,
                phone=details.get("phone") if details.get("public_contact") else None,
            )
        return result

    @app.get("/api/discovery")
    def discover(
        q: str = Query("", max_length=100),
        state: str = "",
        city: str = "",
        locality: str = "",
        category: str = "",
        opening: Literal["all", "open", "closed"] = "all",
        offset: int = Query(0, ge=0, le=10000),
    ):
        now = clock()
        with store.session() as db:
            stmt = (
                select(Location)
                .outerjoin(BusinessProfile, BusinessProfile.location_id == Location.id)
                .where(
                    or_(
                        BusinessProfile.public.is_(True),
                        BusinessProfile.location_id.is_(None),
                    )
                )
            )
            if q.strip():
                stmt = stmt.where(
                    func.lower(Location.name).contains(
                        q.strip().lower(), autoescape=True
                    )
                )
            if category:
                stmt = stmt.where(Location.category == category)
            eligible = []
            for location in db.scalars(stmt.order_by(Location.name, Location.id)):
                details = business_details(db, location)
                if (
                    state
                    and details.get("state") != state
                    or city
                    and details.get("city") != city
                ):
                    continue
                if (
                    locality
                    and locality.casefold()
                    not in details.get("locality", "").casefold()
                ):
                    continue
                is_open = operating_open(location, details, now)
                if opening != "all" and is_open != (opening == "open"):
                    continue
                eligible.append(location)
            return {
                "items": [
                    card(db, item, now) for item in eligible[offset : offset + 12]
                ],
                "next": offset + 12 if len(eligible) > offset + 12 else None,
            }

    @app.get("/api/discovery/{identifier}")
    def business_page(identifier: str):
        with store.session() as db:
            location = db.get(Location, identifier)
            if not location or not is_public(db, location):
                raise HTTPException(404, "This business is unavailable.")
            return card(db, location, clock(), detail=True)

    @app.get("/api/tracking/{ticket_id}")
    def tracking(ticket_id: str, account=Depends(actor)):
        require_role(account, "customer")
        with store.session() as db:
            ticket = db.scalar(
                select(Ticket).where(
                    Ticket.id == ticket_id, Ticket.customer_id == account.id
                )
            )
            if not ticket:
                raise HTTPException(404, "Token not found.")
            return tracking_view(db, ticket, *catalog_row(db, ticket.queue_id), clock())

    @app.get("/api/shared/{value}")
    def shared_tracking(value: str):
        with store.session() as db:
            link = db.get(TrackingLink, digest(value)) if len(value) == 43 else None
            now = clock()
            if not link or link.expires_at <= now:
                raise HTTPException(
                    404, "This tracking link is unavailable or expired."
                )
            ticket = db.get(Ticket, link.ticket_id)
            result = tracking_view(db, ticket, *catalog_row(db, ticket.queue_id), now)
            return {
                key: value
                for key, value in result.items()
                if key not in ("id", "queue_id", "token")
            }

    @app.get("/api/notifications")
    def inbox(account=Depends(actor)):
        require_role(account, "customer")
        with store.session() as db:
            rows = db.scalars(
                select(Delivery)
                .join(Ticket)
                .where(
                    Ticket.customer_id == account.id,
                    Delivery.channel == "in_app",
                )
                .order_by(Delivery.created_at.desc(), Delivery.event)
                .limit(40)
            ).all()
            return [
                {
                    "ticket_id": row.ticket_id,
                    "event": row.event,
                    "at": row.created_at,
                    **row.payload,
                }
                for row in rows
            ]
