"""Storage shared by the local demo and the Supabase deployment."""

import hashlib
import os
from contextlib import contextmanager
from uuid import uuid4

from sqlalchemy import (
    ForeignKey,
    Index,
    UniqueConstraint,
    create_engine,
    event,
    select,
    text,
)
from sqlalchemy.orm import DeclarativeBase, Mapped, Session, mapped_column


def new_id():
    return str(uuid4())


class Base(DeclarativeBase):
    pass


class Account(Base):
    __tablename__ = "ql_accounts"
    id: Mapped[str] = mapped_column(primary_key=True)
    role: Mapped[str]
    name: Mapped[str]


class DemoLogin(Base):
    __tablename__ = "ql_demo_logins"
    email: Mapped[str] = mapped_column(primary_key=True)
    account_id: Mapped[str] = mapped_column(ForeignKey(Account.id))
    password_hash: Mapped[str]


class Location(Base):
    __tablename__ = "ql_locations"
    id: Mapped[str] = mapped_column(primary_key=True, default=new_id)
    owner_id: Mapped[str] = mapped_column(ForeignKey(Account.id), index=True)
    name: Mapped[str]
    address: Mapped[str]
    category: Mapped[str]
    is_open: Mapped[bool] = mapped_column(default=True)


class Service(Base):
    __tablename__ = "ql_services"
    id: Mapped[str] = mapped_column(primary_key=True, default=new_id)
    location_id: Mapped[str] = mapped_column(ForeignKey(Location.id), index=True)
    name: Mapped[str]
    minutes: Mapped[int]
    __table_args__ = (UniqueConstraint("location_id", "name"),)


class Queue(Base):
    __tablename__ = "ql_queues"
    id: Mapped[str] = mapped_column(primary_key=True, default=new_id)
    service_id: Mapped[str] = mapped_column(ForeignKey(Service.id), unique=True)
    code: Mapped[str] = mapped_column(
        unique=True, default=lambda: uuid4().hex[:10].upper()
    )
    is_open: Mapped[bool] = mapped_column(default=True)
    next_number: Mapped[int] = mapped_column(default=1)


class Ticket(Base):
    __tablename__ = "ql_tickets"
    id: Mapped[str] = mapped_column(primary_key=True, default=new_id)
    queue_id: Mapped[str] = mapped_column(ForeignKey(Queue.id), index=True)
    customer_id: Mapped[str] = mapped_column(ForeignKey(Account.id), index=True)
    number: Mapped[int]
    status: Mapped[str]
    joined_at: Mapped[int]
    updated_at: Mapped[int]
    called_at: Mapped[int | None]
    expires_at: Mapped[int]
    __table_args__ = (UniqueConstraint("queue_id", "number"),)


ACTIVE = ("waiting", "called", "skipped")
active_filter = Ticket.status.in_(ACTIVE)
called_filter = Ticket.status == "called"
Index(
    "ql_one_active",
    Ticket.queue_id,
    Ticket.customer_id,
    unique=True,
    sqlite_where=active_filter,
    postgresql_where=active_filter,
)
Index(
    "ql_one_called",
    Ticket.queue_id,
    unique=True,
    sqlite_where=called_filter,
    postgresql_where=called_filter,
)


class Event(Base):
    __tablename__ = "ql_events"
    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    ticket_id: Mapped[str] = mapped_column(ForeignKey(Ticket.id), index=True)
    status: Mapped[str]
    occurred_at: Mapped[int]


def password_hash(password, salt=None):
    salt = salt or os.urandom(16)
    digest = hashlib.scrypt(password.encode(), salt=salt, n=16384, r=8, p=1)
    return salt.hex() + ":" + digest.hex()


def enable_sqlite_foreign_keys(connection, _record):
    connection.execute("PRAGMA foreign_keys=ON")


class Store:
    def __init__(self, url):
        self.engine = create_engine(url, pool_pre_ping=True, hide_parameters=True)
        self.demo = self.engine.dialect.name == "sqlite"
        if self.demo:
            event.listen(self.engine, "connect", enable_sqlite_foreign_keys)
            Base.metadata.create_all(self.engine)

    @contextmanager
    def session(self, *, write=False):
        with Session(self.engine) as session, session.begin():
            if write and self.demo:
                session.execute(text("BEGIN IMMEDIATE"))
            yield session


def seed_demo(store, now):
    with store.session(write=True) as db:
        if db.scalar(select(Account.id).where(Account.id == "demo-owner")):
            return
        for identifier, role, name, email in [
            ("demo-owner", "business", "Alex Morgan", "staff@queueless.demo"),
            ("demo-customer", "customer", "Sam Rivera", "customer@queueless.demo"),
        ]:
            db.add(Account(id=identifier, role=role, name=name))
            db.flush()
            db.add(
                DemoLogin(
                    email=email,
                    account_id=identifier,
                    password_hash=password_hash("QueueLess123"),
                )
            )
        for identifier, name, address, category, service, minutes, count, is_open in [
            (
                "harbor",
                "Harbor Family Clinic",
                "24 Willow Avenue",
                "Clinic",
                "General consultation",
                8,
                3,
                True,
            ),
            (
                "studio",
                "Studio North",
                "18 Juniper Street",
                "Salon",
                "Haircut & styling",
                15,
                1,
                True,
            ),
            (
                "repair",
                "Fixwell Service Center",
                "105 Market Lane",
                "Service center",
                "Device intake",
                6,
                0,
                True,
            ),
            (
                "cedar",
                "Cedar Dental",
                "9 Orchard Road",
                "Clinic",
                "New patient check-in",
                12,
                0,
                False,
            ),
        ]:
            db.add(
                Location(
                    id=identifier,
                    owner_id="demo-owner",
                    name=name,
                    address=address,
                    category=category,
                    is_open=is_open,
                )
            )
            db.flush()
            db.add(
                Service(
                    id=identifier, location_id=identifier, name=service, minutes=minutes
                )
            )
            db.flush()
            db.add(
                Queue(
                    id=identifier,
                    service_id=identifier,
                    code=identifier.upper(),
                    next_number=count + 1,
                )
            )
            db.flush()
            for number in range(1, count + 1):
                identifier_customer = f"{identifier}-sample-{number}"
                db.add(
                    Account(
                        id=identifier_customer,
                        role="customer",
                        name=f"Sample visitor {number}",
                    )
                )
                db.flush()
                ticket = Ticket(
                    queue_id=identifier,
                    customer_id=identifier_customer,
                    number=number,
                    status="waiting",
                    joined_at=now - 60,
                    updated_at=now - 60,
                    expires_at=now + 7200,
                )
                db.add(ticket)
                db.flush()
                db.add(
                    Event(ticket_id=ticket.id, status="waiting", occurred_at=now - 60)
                )
