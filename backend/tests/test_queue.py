from concurrent.futures import ThreadPoolExecutor
from threading import Barrier

import pytest
from fastapi.testclient import TestClient

from main import create_app
from queue_logic import CALL_GRACE_SECONDS, HOLD_SECONDS, estimate_minutes


@pytest.fixture
def setup(tmp_path):
    time = [1_800_000_000]
    app = create_app(
        mode="demo",
        database_url=f"sqlite:///{tmp_path / 'test.sqlite3'}",
        clock=lambda: time[0],
    )
    with TestClient(app) as client:
        yield client, time
    app.state.store.engine.dispose()


def login(client, email="customer@queueless.demo"):
    response = client.post(
        "/api/demo/login", json={"email": email, "password": "QueueLess123"}
    )
    assert response.status_code == 200, response.text
    return {"Authorization": "Bearer " + response.json()["access_token"]}


def register(client, name, role="customer"):
    response = client.post(
        "/api/demo/register",
        json={
            "email": f"{name}@example.com",
            "password": "QueueLess123",
            "name": name,
            "role": role,
        },
    )
    assert response.status_code == 201, response.text
    return {"Authorization": "Bearer " + response.json()["access_token"]}


def action(client, staff, verb, ticket_id=None, queue="repair"):
    return client.post(
        f"/api/business/queues/{queue}/actions",
        headers=staff,
        json={"action": verb, "ticket_id": ticket_id},
    )


@pytest.mark.parametrize(
    ("ahead", "minutes", "called_at", "now", "expected"),
    [
        (0, 8, None, 1000, 0),
        (3, 8, None, 1000, 24),
        (2, 8, 850, 1000, 22),
        (0, 8, 50, 1000, 0),
        (0, 8, 1100, 1000, 8),
    ],
)
def test_eta(ahead, minutes, called_at, now, expected):
    assert estimate_minutes(ahead, minutes, called_at, now) == expected


def test_full_lifecycle_and_analytics(setup):
    client, time = setup
    staff = login(client, "staff@queueless.demo")
    customer = login(client)
    second = register(client, "second")
    assert action(client, staff, "call").status_code == 409

    joined = client.post("/api/queues/repair/join", headers=customer)
    assert joined.status_code == 201
    first = joined.json()
    assert (first["token"], first["position"], first["eta"]) == ("REPAIR-001", 1, 0)
    assert client.post("/api/queues/repair/join", headers=customer).status_code == 409
    other = client.post("/api/queues/repair/join", headers=second).json()
    assert (other["token"], other["position"], other["eta"]) == ("REPAIR-002", 2, 6)
    assert action(client, staff, "call").json()["id"] == first["id"]
    assert action(client, staff, "call").status_code == 409
    time[0] += 120
    assert client.get("/api/tickets", headers=second).json()[0]["eta"] == 4

    assert action(client, staff, "skip", first["id"]).json()["status"] == "skipped"
    assert client.post("/api/queues/repair/join", headers=customer).status_code == 409
    assert client.get("/api/tickets", headers=second).json()[0]["position"] == 1
    assert action(client, staff, "recall", first["id"]).json()["status"] == "called"
    assert action(client, staff, "serve", first["id"]).json()["status"] == "served"
    assert action(client, staff, "cancel", other["id"]).json()["status"] == "cancelled"
    snapshot = client.get("/api/business/queues/repair", headers=staff).json()
    assert snapshot["active"] == []
    assert {entry["status"] for entry in snapshot["history"]} == {"served", "cancelled"}
    assert snapshot["today"] == {
        "waiting": 2,
        "served": 1,
        "cancelled": 1,
        "expired": 0,
    }
    assert client.get("/api/tickets", headers=customer).json()[0]["status"] == "served"


def test_expiry_and_rejoin(setup):
    client, time = setup
    staff = login(client, "staff@queueless.demo")
    customer = login(client)
    client.post("/api/queues/repair/join", headers=customer)
    time[0] += HOLD_SECONDS
    assert client.get("/api/tickets", headers=customer).json()[0]["status"] == "expired"
    assert client.get("/api/queues/repair").json()["waiting"] == 0
    assert (
        client.post("/api/queues/repair/join", headers=customer).json()["token"]
        == "REPAIR-002"
    )
    assert action(client, staff, "call").json()["status"] == "called"
    time[0] += CALL_GRACE_SECONDS + 6 * 60
    assert client.get("/api/queues/repair").json()["now_serving"] is None
    assert (
        client.get("/api/business/queues/repair", headers=staff).json()["today"][
            "expired"
        ]
        == 2
    )


def test_owner_boundaries_and_setup(setup):
    client, _ = setup
    staff = register(client, "operator", role="business")
    customer = login(client)
    assert client.get("/api/business", headers=customer).status_code == 403
    assert client.get("/api/business/queues/harbor", headers=staff).status_code == 404
    assert action(client, staff, "call", queue="harbor").status_code == 404
    assert (
        client.get(
            "/api/tickets", headers={"Authorization": "Bearer invalid"}
        ).status_code
        == 401
    )
    assert client.post("/api/queues/harbor/join", headers=staff).status_code == 403
    assert (
        client.post(
            "/api/me", headers=customer, json={"name": "Sam", "role": "business"}
        ).status_code
        == 409
    )
    assert (
        client.post("/api/business/services/harbor/queue", headers=staff).status_code
        == 404
    )

    result = client.post(
        "/api/business/locations",
        headers=staff,
        json={
            "name": "New Clinic",
            "address": "5 Oak Street",
            "category": "Clinic",
            "owner_id": "demo-owner",
        },
    )
    assert result.status_code == 201
    location = result.json()["id"]
    assert (
        client.get("/api/business", headers=staff).json()["locations"][0]["id"]
        == location
    )
    service = client.post(
        f"/api/business/locations/{location}/services",
        headers=staff,
        json={"name": "Intake", "minutes": 10},
    ).json()["id"]
    result = client.post(f"/api/business/services/{service}/queue", headers=staff)
    assert result.status_code == 201
    queue = result.json()["id"]
    assert client.get(f"/api/queues/{queue}").json()["location"]["id"] == location
    assert (
        client.post(
            f"/api/business/services/{service}/queue", headers=staff
        ).status_code
        == 409
    )

    ticket = client.post(f"/api/queues/{queue}/join", headers=customer).json()
    other = register(client, "other")
    assert (
        client.post(f"/api/tickets/{ticket['id']}/cancel", headers=other).status_code
        == 404
    )
    assert (
        client.post(f"/api/tickets/{ticket['id']}/cancel", headers=customer).json()[
            "status"
        ]
        == "cancelled"
    )


def test_closure_cancels_active_tokens_and_blocks_joins(setup):
    client, _ = setup
    staff = login(client, "staff@queueless.demo")
    customer = login(client)
    assert client.post("/api/queues/cedar/join", headers=customer).status_code == 409
    assert client.post("/api/queues/repair/join", headers=customer).status_code == 201

    queue_path = "/api/business/queues/repair"
    assert (
        client.patch(queue_path, headers=staff, json={"is_open": False}).status_code
        == 200
    )
    assert (
        client.get("/api/tickets", headers=customer).json()[0]["status"] == "cancelled"
    )
    assert client.post("/api/queues/repair/join", headers=customer).status_code == 409
    assert (
        client.patch(queue_path, headers=staff, json={"is_open": True}).status_code
        == 200
    )
    assert client.post("/api/queues/repair/join", headers=customer).status_code == 201

    location_path = "/api/business/locations/repair"
    assert (
        client.patch(location_path, headers=staff, json={"is_open": False}).status_code
        == 200
    )
    assert all(
        ticket["status"] == "cancelled"
        for ticket in client.get("/api/tickets", headers=customer).json()
    )
    assert client.get("/api/queues/repair").json()["eta"] is None


def test_simultaneous_joins_and_calls(setup):
    client, _ = setup
    customer = login(client)
    other = register(client, "another")
    staff = login(client, "staff@queueless.demo")

    def concurrent(requests):
        barrier = Barrier(len(requests))

        def run(request):
            barrier.wait(timeout=5)
            return request().status_code

        with ThreadPoolExecutor(max_workers=len(requests)) as pool:
            return sorted(pool.map(run, requests))

    def join(as_customer):
        return client.post("/api/queues/repair/join", headers=as_customer)

    assert concurrent(
        [lambda: join(customer), lambda: join(customer), lambda: join(other)]
    ) == [201, 201, 409]
    assert concurrent([lambda: action(client, staff, "call")] * 2) == [200, 409]
    snapshot = client.get("/api/business/queues/repair", headers=staff).json()
    assert [ticket["token"] for ticket in snapshot["active"]] == [
        "REPAIR-001",
        "REPAIR-002",
    ]
    assert [ticket["status"] for ticket in snapshot["active"]] == ["called", "waiting"]
