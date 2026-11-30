"""Additive product tables. Legacy ticket IDs and sequence values remain intact."""

from datetime import datetime, time, timedelta
from zoneinfo import ZoneInfo

from sqlalchemy import JSON, ForeignKey, UniqueConstraint, func, select
from sqlalchemy.orm import Mapped, mapped_column, relationship

from db import Account, Base, Location, Queue, Service, Ticket


class OnboardingPending(Base):
    __tablename__ = "ql_onboarding_pending"
    account_id: Mapped[str] = mapped_column(ForeignKey(Account.id), primary_key=True)


class CustomerProfile(Base):
    __tablename__ = "ql_customer_profiles"
    account_id: Mapped[str] = mapped_column(ForeignKey(Account.id), primary_key=True)
    details: Mapped[dict] = mapped_column(JSON)


class BusinessProfile(Base):
    __tablename__ = "ql_business_profiles"
    location_id: Mapped[str] = mapped_column(ForeignKey(Location.id), primary_key=True)
    state: Mapped[str] = mapped_column(index=True)
    city: Mapped[str] = mapped_column(index=True)
    public: Mapped[bool] = mapped_column(index=True)
    details: Mapped[dict] = mapped_column(JSON)


class ServiceProfile(Base):
    __tablename__ = "ql_service_profiles"
    service_id: Mapped[str] = mapped_column(ForeignKey(Service.id), primary_key=True)
    description: Mapped[str]
    capacity: Mapped[int]


class DailyCounter(Base):
    __tablename__ = "ql_daily_counters"
    queue_id: Mapped[str] = mapped_column(ForeignKey(Queue.id), primary_key=True)
    day: Mapped[str] = mapped_column(primary_key=True)
    next_number: Mapped[int]


class TicketNumber(Base):
    __tablename__ = "ql_ticket_numbers"
    ticket_id: Mapped[str] = mapped_column(ForeignKey(Ticket.id), primary_key=True)
    queue_id: Mapped[str] = mapped_column(ForeignKey(Queue.id))
    day: Mapped[str]
    number: Mapped[int]
    __table_args__ = (UniqueConstraint("queue_id", "day", "number"),)


class Delivery(Base):
    __tablename__ = "ql_deliveries"
    ticket_id: Mapped[str] = mapped_column(ForeignKey(Ticket.id), primary_key=True)
    event: Mapped[str] = mapped_column(primary_key=True)
    channel: Mapped[str] = mapped_column(primary_key=True)
    status: Mapped[str] = mapped_column(index=True)
    payload: Mapped[dict] = mapped_column(JSON)
    attempts: Mapped[int] = mapped_column(default=0)
    next_attempt: Mapped[int]
    created_at: Mapped[int]


class TrackingLink(Base):
    __tablename__ = "ql_tracking_links"
    digest: Mapped[str] = mapped_column(primary_key=True)
    ticket_id: Mapped[str] = mapped_column(ForeignKey(Ticket.id), index=True)
    expires_at: Mapped[int]


Ticket.daily = relationship(TicketNumber, uselist=False, lazy="selectin")

INDIA = ZoneInfo("Asia/Kolkata")
DEMO_PLACES = {
    "harbor": (
        "Karnataka",
        "Bengaluru",
        "Indiranagar",
        "Primary care and walk-in consultations.",
    ),
    "studio": (
        "Karnataka",
        "Bengaluru",
        "Koramangala",
        "A neighborhood salon for everyday cuts and styling.",
    ),
    "repair": (
        "Maharashtra",
        "Mumbai",
        "Bandra",
        "Walk-in intake for phones, laptops, and other devices.",
    ),
    "cedar": (
        "Delhi",
        "New Delhi",
        "Saket",
        "Dental consultations and new-patient check-ins.",
    ),
}


def local_day(now, timezone=INDIA):
    return datetime.fromtimestamp(now, timezone).date()


def business_details(db, location):
    profile = db.get(BusinessProfile, location.id)
    if profile:
        return {
            **profile.details,
            "state": profile.state,
            "city": profile.city,
            "public": profile.public,
        }
    state, city, locality, description = DEMO_PLACES.get(location.id, ("", "", "", ""))
    # Locations published by the first release keep their existing public URLs.
    return {
        "state": state,
        "city": city,
        "locality": locality,
        "description": description,
        "public": True,
    }


def operating_open(location, details, now):
    if not location.is_open:
        return False
    opens, closes = details.get("opens"), details.get("closes")
    if not opens or not closes:
        return True
    local = datetime.fromtimestamp(now, INDIA).strftime("%H:%M")
    return (
        opens <= local < closes if opens < closes else local >= opens or local < closes
    )


def allocate_number(db, ticket, now):
    # The caller already holds the location lock. The legacy monotonic sequence
    # still orders the line across midnight and preserves old API clients.
    date = local_day(now)
    day = date.isoformat()
    counter = db.get(DailyCounter, (ticket.queue_id, day))
    if counter is None:
        start = int(datetime.combine(date, time.min, INDIA).timestamp())
        end = int(
            datetime.combine(date + timedelta(days=1), time.min, INDIA).timestamp()
        )
        existing = db.scalar(
            select(func.max(Ticket.number)).where(
                Ticket.queue_id == ticket.queue_id,
                Ticket.joined_at >= start,
                Ticket.joined_at < end,
                Ticket.id != ticket.id,
            )
        )
        counter = DailyCounter(
            queue_id=ticket.queue_id, day=day, next_number=(existing or 0) + 1
        )
        db.add(counter)
    ticket.daily = TicketNumber(
        queue_id=ticket.queue_id, day=day, number=counter.next_number
    )
    counter.next_number += 1


def display_number(ticket):
    return ticket.daily.number if ticket.daily else ticket.number


def operating_date(ticket):
    return ticket.daily.day if ticket.daily else local_day(ticket.joined_at).isoformat()
