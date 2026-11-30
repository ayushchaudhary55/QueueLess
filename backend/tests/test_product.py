from concurrent.futures import ThreadPoolExecutor
from datetime import datetime
from threading import Barrier

import httpx
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select

from main import create_app
from notifications import process_outbox
from product_db import INDIA, Delivery
from test_queue import action, login, register


@pytest.fixture
def product(tmp_path):
    now = [int(datetime(2026, 11, 30, 12, tzinfo=INDIA).timestamp())]
    app = create_app(
        mode="demo",
        database_url=f"sqlite:///{tmp_path / 'product.sqlite3'}",
        clock=lambda: now[0],
    )
    with TestClient(app) as client:
        yield client, now, app.state.store
    app.state.store.engine.dispose()


def customer_profile(**changes):
    return {
        "name": "Asha Sharma",
        "email": "asha@example.com",
        "phone": "+919876543210",
        "state": "Karnataka",
        "city": "Bengaluru",
        "locality": "Indiranagar",
        **changes,
    }


def business_profile(**changes):
    return {
        "name": "Riverstone Clinic",
        "category": "Clinic",
        "description": "Walk-in primary care.",
        "contact_name": "Private Operator",
        "email": "clinic@example.com",
        "phone": "+919812345678",
        "state": "Karnataka",
        "city": "Bengaluru",
        "locality": "Jayanagar",
        "address": "2 Park Road",
        "pin": "560011",
        "opens": "08:00",
        "closes": "20:00",
        **changes,
    }


def test_auth_profile_and_places(product):
    client, _, _ = product
    assert client.get("/api/tracking/id").status_code == 401
    assert client.get("/api/customer/profile").status_code == 401
    assert client.get("/api/notifications").status_code == 401
    assert client.get("/api/health").json() == {"status": "ok"}
    assert len(client.get("/api/places").json()) == 36
    customer = register(client, "asha")
    staff = login(client, "staff@queueless.demo")
    assert client.get("/api/me", headers=customer).json()["onboarded"] is False
    assert client.get("/api/me", headers=staff).json()["onboarded"] is True
    assert (
        client.patch(
            "/api/customer/profile", headers=staff, json=customer_profile()
        ).status_code
        == 403
    )
    assert (
        client.patch(
            "/api/customer/profile",
            headers=customer,
            json=customer_profile(city="Mumbai"),
        ).status_code
        == 422
    )
    assert (
        client.patch(
            "/api/customer/profile",
            headers=customer,
            json=customer_profile(notifications={"sms": True}),
        ).status_code
        == 422
    )
    assert (
        client.patch(
            "/api/customer/profile", headers=customer, json=customer_profile()
        ).status_code
        == 200
    )
    assert client.get("/api/me", headers=customer).json()["onboarded"] is True
    assert (
        client.get("/api/customer/profile", headers=customer).json()["city"]
        == "Bengaluru"
    )


def test_business_discovery_service_capacity_and_privacy(product):
    client, current, _ = product
    owner = register(client, "riverowner", role="business")
    other_owner = login(client, "staff@queueless.demo")
    customer = login(client)
    assert client.get("/api/me", headers=owner).json()["onboarded"] is False
    data = business_profile()
    assert (
        client.post(
            "/api/business/profiles", headers=owner, json={**data, "locality": ""}
        ).status_code
        == 422
    )
    assert (
        client.post("/api/business/profiles", headers=customer, json=data).status_code
        == 403
    )
    result = client.post("/api/business/profiles", headers=owner, json=data)
    assert result.status_code == 201, result.text
    location = result.json()["id"]
    assert client.get("/api/me", headers=owner).json()["onboarded"] is True
    assert client.get(f"/api/discovery/{location}").status_code == 404
    route = f"/api/business/profiles/{location}"
    assert client.get(route, headers=other_owner).status_code == 404
    assert client.patch(route, headers=other_owner, json=data).status_code == 404

    queues = []
    for name in ("Intake", "Consultation", "Follow-up"):
        response = client.post(
            f"/api/business/locations/{location}/services",
            headers=owner,
            json={
                "name": name,
                "minutes": 10,
                "description": name + " visit",
                "capacity": 1,
            },
        )
        assert response.status_code == 201
        if name != "Follow-up":
            service = response.json()["id"]
            queues.append(
                client.post(
                    f"/api/business/services/{service}/queue", headers=owner
                ).json()["id"]
            )
    assert client.get(f"/api/queues/{queues[0]}").status_code == 404
    assert (
        client.post(f"/api/queues/{queues[0]}/join", headers=customer).status_code
        == 404
    )
    assert (
        client.patch(route, headers=owner, json={**data, "public": True}).status_code
        == 200
    )
    discovery = client.get(
        "/api/discovery",
        params={
            "state": "Karnataka",
            "city": "Bengaluru",
            "locality": "jaya",
            "category": "Clinic",
            "q": "riverstone",
            "opening": "open",
        },
    ).json()
    assert [item["id"] for item in discovery["items"]] == [location]
    assert discovery["items"][0]["service_count"] == 3
    assert discovery["items"][0]["available_count"] == 2
    assert (
        client.get(
            "/api/discovery", params={"city": "Mumbai", "q": "Riverstone"}
        ).json()["items"]
        == []
    )
    detail = client.get(f"/api/discovery/{location}").json()
    assert detail["email"] is detail["phone"] is None
    assert "contact_name" not in detail and "owner_id" not in detail
    assert [service["name"] for service in detail["services"]] == [
        "Consultation",
        "Follow-up",
        "Intake",
    ]
    assert detail["services"][1]["queue"] is None
    assert (
        client.patch(
            route,
            headers=owner,
            json={
                **data,
                "public": True,
                "public_contact": True,
                "name": "Riverstone Health",
            },
        ).status_code
        == 200
    )
    detail = client.get(f"/api/discovery/{location}").json()
    assert detail["name"] == "Riverstone Health"
    assert detail["email"] == "clinic@example.com"
    assert "contact_name" not in detail

    assert (
        client.post(f"/api/queues/{queues[0]}/join", headers=customer).status_code
        == 201
    )
    other = register(client, "waiting")
    assert (
        client.post(f"/api/queues/{queues[0]}/join", headers=other).status_code == 409
    )
    current[0] += 10 * 3600
    assert client.get(f"/api/discovery/{location}").json()["is_open"] is False
    assert (
        client.post(f"/api/queues/{queues[1]}/join", headers=other).status_code == 409
    )


def test_daily_numbers_cross_midnight_and_live_state(product):
    client, current, _ = product
    customer = login(client)
    other = register(client, "otherday")
    third = register(client, "third")
    staff = login(client, "staff@queueless.demo")
    current[0] = int(datetime(2026, 11, 30, 23, 59, 50, tzinfo=INDIA).timestamp())
    previous = client.post("/api/queues/repair/join", headers=customer).json()
    assert (previous["number"], previous["operating_date"]) == (1, "2026-11-30")
    current[0] += 20

    barrier = Barrier(2)

    def join(headers):
        barrier.wait(timeout=5)
        response = client.post("/api/queues/repair/join", headers=headers)
        assert response.status_code == 201
        return response.json()

    with ThreadPoolExecutor(max_workers=2) as pool:
        tickets = list(pool.map(join, [other, third]))
    assert sorted(ticket["number"] for ticket in tickets) == [1, 2]
    assert {ticket["operating_date"] for ticket in tickets} == {"2026-12-01"}
    assert action(client, staff, "call").json()["id"] == previous["id"]
    view = client.get(f"/api/tracking/{tickets[0]['id']}", headers=other).json()
    assert view["now_serving_number"] == 1 and view["ahead"] >= 1
    assert view["as_of"] == current[0]
    assert (
        client.get(f"/api/tracking/{tickets[0]['id']}", headers=customer).status_code
        == 404
    )
    assert action(client, staff, "serve", previous["id"]).status_code == 200
    assert (
        client.get(f"/api/tracking/{previous['id']}", headers=customer).json()["status"]
        == "served"
    )


def test_notifications_deduplication_simulation_expiry_and_retry(product, monkeypatch):
    client, current, store = product
    staff = login(client, "staff@queueless.demo")
    customer = login(client)
    assert (
        client.patch(
            "/api/customer/profile",
            headers=customer,
            json=customer_profile(
                notifications={
                    "consent": True,
                    "sms": True,
                    "email": True,
                    "completed": True,
                }
            ),
        ).status_code
        == 200
    )
    ticket = client.post("/api/queues/repair/join", headers=customer).json()
    current[0] += 60
    for _ in range(2):
        assert (
            client.get("/api/business/queues/repair", headers=staff).status_code == 200
        )
    assert action(client, staff, "call").status_code == 200
    assert action(client, staff, "skip", ticket["id"]).status_code == 200
    assert action(client, staff, "recall", ticket["id"]).status_code == 200
    inbox = client.get("/api/notifications", headers=customer).json()
    assert sorted(item["event"] for item in inbox) == [
        "approaching",
        "called",
        "joined",
    ]
    assert all(
        "tracking" not in item and "email" not in item and "phone" not in item
        for item in inbox
    )

    with store.session() as db:
        job = db.get(Delivery, (ticket["id"], "called", "sms"))
        value = job.payload["tracking"]
    shared = client.get("/api/shared/" + value)
    assert shared.headers["cache-control"] == "no-store"
    assert shared.json()["number"] == 1
    assert "id" not in shared.json() and "email" not in shared.json()

    monkeypatch.setattr("notifications.send_provider", lambda *_: httpx.Response(429))
    process_outbox(store, current[0], "live", "https://example.com")
    with store.session() as db:
        assert db.get(Delivery, (ticket["id"], "called", "sms")).status == "retry"
    current[0] += 61
    process_outbox(store, current[0], "simulator", "")
    with store.session() as db:
        assert db.get(Delivery, (ticket["id"], "called", "sms")).status == "simulated"
    assert action(client, staff, "serve", ticket["id"]).status_code == 200
    with store.session() as db:
        statuses = db.scalars(
            select(Delivery.event).where(Delivery.channel == "in_app")
        ).all()
        assert sorted(statuses) == ["approaching", "called", "completed", "joined"]

    current[0] += 86400
    assert client.get("/api/shared/" + value).status_code == 404
