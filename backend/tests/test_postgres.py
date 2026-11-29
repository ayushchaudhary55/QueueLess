"""Opt-in integration test for a disposable, empty PostgreSQL database."""

import os
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from threading import Barrier
from uuid import uuid4

import httpx
import psycopg
import pytest
from fastapi.testclient import TestClient

from main import create_app

URL = os.getenv("QUEUELESS_TEST_POSTGRES_URL")
ROOT = Path(__file__).resolve().parents[2]


@pytest.mark.skipif(
    not URL, reason="Set QUEUELESS_TEST_POSTGRES_URL to an empty disposable database."
)
def test_live_database_with_mocked_auth(monkeypatch):
    staff_id, customer_id, second_id = (str(uuid4()) for _ in range(3))
    migration = next((ROOT / "supabase/migrations").glob("*_queueless.sql")).read_text()
    seed = (
        (ROOT / "supabase/seed.sql")
        .read_text()
        .replace("YOUR_SANDBOX_STAFF_AUTH_UUID", staff_id)
    )

    with psycopg.connect(URL, autocommit=True) as db:
        assert db.execute("select to_regclass('ql_accounts')").fetchone()[0] is None
        db.execute("""
            DO $$
            BEGIN
              IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN CREATE ROLE anon; END IF;
              IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN CREATE ROLE authenticated; END IF;
            END $$;
        """)
        db.execute("CREATE SCHEMA auth; CREATE TABLE auth.users (id uuid PRIMARY KEY)")
        db.execute("INSERT INTO auth.users VALUES (%s)", (staff_id,))
        db.execute(migration)
        db.execute(seed)
        db.execute(seed)
        db.execute("SET ROLE authenticated")
        with pytest.raises(psycopg.errors.InsufficientPrivilege):
            db.execute("SELECT * FROM ql_accounts")
        db.execute("RESET ROLE")

    def user(url, *, headers, timeout):
        assert url == "https://mock-project.supabase.co/auth/v1/user"
        assert headers["apikey"] == "mock-publishable-key"
        assert timeout == 5
        identifier = headers["Authorization"].removeprefix("Bearer ")
        if identifier not in (staff_id, customer_id, second_id):
            return httpx.Response(401)
        return httpx.Response(
            200, json={"id": identifier, "user_metadata": {"role": "business"}}
        )

    monkeypatch.setattr("main.httpx.get", user)
    app = create_app(
        mode="live",
        database_url=URL,
        supabase_url="https://mock-project.supabase.co",
        publishable_key="mock-publishable-key",
    )
    staff, customer, second = (
        {"Authorization": f"Bearer {value}"}
        for value in (staff_id, customer_id, second_id)
    )

    try:
        with TestClient(app) as client:
            assert client.get("/api/config").json() == {"mode": "live"}
            assert (
                client.post(
                    "/api/demo/login",
                    json={
                        "email": "staff@queueless.demo",
                        "password": "QueueLess123",
                    },
                ).status_code
                == 404
            )
            assert (
                client.get(
                    "/api/me", headers={"Authorization": "Bearer invalid"}
                ).status_code
                == 401
            )
            assert client.get("/api/me", headers=customer).status_code == 404
            for headers in (customer, second):
                assert (
                    client.post(
                        "/api/me",
                        headers=headers,
                        json={
                            "name": "Taylor",
                            "role": "customer",
                        },
                    ).status_code
                    == 201
                )
                assert client.get("/api/business", headers=headers).status_code == 403
            assert len(client.get("/api/queues").json()) == 4

            def race(route, headers, body=None):
                barrier = Barrier(len(headers))

                def send(actor):
                    barrier.wait(timeout=5)
                    return client.post(route, headers=actor, json=body).status_code

                with ThreadPoolExecutor(max_workers=len(headers)) as pool:
                    return sorted(pool.map(send, headers))

            public_path = "/api/queues/seed-harbor"
            staff_path = "/api/business/queues/seed-harbor"
            assert race(public_path + "/join", [customer, customer, second]) == [
                201,
                201,
                409,
            ]
            assert race(
                staff_path + "/actions", [staff, staff], {"action": "call"}
            ) == [200, 409]
            snapshot = client.get(staff_path, headers=staff).json()
            called, waiting = snapshot["active"]
            assert (called["token"], waiting["token"]) == ("HARBOR-001", "HARBOR-002")
            assert (
                client.post(
                    staff_path + "/actions",
                    headers=staff,
                    json={
                        "action": "serve",
                        "ticket_id": called["id"],
                    },
                ).json()["status"]
                == "served"
            )
            assert (
                client.patch(
                    "/api/business/locations/seed-harbor",
                    headers=staff,
                    json={"is_open": False},
                ).status_code
                == 200
            )
            assert client.get(staff_path, headers=staff).json()["today"] == {
                "waiting": 2,
                "served": 1,
                "cancelled": 1,
                "expired": 0,
            }
    finally:
        app.state.store.engine.dispose()
