# QueueLess testing

## Run the checks

From the repository root, use the dependency installation commands in the [README](README.md), then run the following.

```bash
cd backend
source .venv/bin/activate
ruff check .
ruff format --check .
python -m pytest -q
cd ../frontend
npm run lint
npm run typecheck
npm run build
```

The default suite tests ETA math, creation, roles and ownership, duplicate joins, FIFO, call/skip/recall/serve/cancel, closure, expiry, history, analytics and concurrent calls. It skips the optional PostgreSQL test unless the URL below is set. Tests give the app a temporary SQLite file and a controllable clock.

## PostgreSQL integration test

Run against an **empty disposable PostgreSQL database** with an account that can create roles and schema objects. The test creates Supabase-shaped roles and an `auth.users` stub, applies the migration and seed, checks browser-role grants, and exercises concurrent joins and staff calls against PostgreSQL. It uses a mock for the upstream Supabase Auth endpoint. Create a fresh database for each run.

```bash
cd backend
source .venv/bin/activate
QUEUELESS_TEST_POSTGRES_URL='postgresql://USER:PASSWORD@localhost:5432/DISPOSABLE_DB' \
  python -m pytest -q
```

## Browser smoke test

1. Open the demo in separate staff and customer browser profiles.
2. Staff opens **Fixwell Service Center → Manage**. Scan or copy the public link and open it as a guest customer. Sign in and join.
3. Track the token. In the staff view call, skip, recall, and serve it, waiting for the customer view to update after each action.
4. Verify customer history and staff daily counts. Create a location, service, and queue. Verify closure and reopen behavior.
5. Filter the directory and check a mobile viewport. Confirm there is no horizontal scroll and the controls are reachable.
6. For a live provider smoke test, repeat with two real Auth users and confirm email verification, profile setup, and token refresh.

## Verification scope

Local browser and database checks can verify queue behavior without a Supabase project. Provider email delivery, token validation against a hosted project, and a public deployment require project credentials and deployment setup.

The MVP was checked with Chromium against the production Vite build, including real QR decoding, separate customer and staff sessions, and 320px and 390px mobile viewports. The local PostgreSQL suite passed with the migration and seed applied to a fresh database and Supabase Auth mocked.
