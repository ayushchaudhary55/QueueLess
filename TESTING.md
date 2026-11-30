# QueueLess testing

Install dependencies using [the README](README.md). From `backend`, run:

```powershell
.\.venv\Scripts\python.exe -m ruff check .
.\.venv\Scripts\python.exe -m ruff format --check .
.\.venv\Scripts\python.exe -m pytest -q
```

From `frontend`, run:

```powershell
npm.cmd run lint
npm.cmd run typecheck
npm.cmd run build
```

The SQLite suite covers lifecycle, eligibility, private profile ownership, publication, all-state city coverage, business-first discovery, service listing, capacity, independent queues, concurrent joins and calls, IST rollover, tracking permissions, notification deduplication and retry, and shared-link expiry.

## PostgreSQL integration test

Use an empty, disposable PostgreSQL database and an account that can create roles and schemas. The test creates Supabase-shaped roles and an Auth stub, applies both migrations, verifies grants, and executes real concurrent joins and staff calls. The test mocks the Supabase Auth HTTP service. It does not call the real providers. Use a fresh database for each run and never point this test at production.

```powershell
$env:QUEUELESS_TEST_POSTGRES_URL = "postgresql://USER:PASSWORD@localhost:5432/DISPOSABLE_DB"
.\.venv\Scripts\python.exe -m pytest -q
Remove-Item Env:QUEUELESS_TEST_POSTGRES_URL
```

On macOS and Linux use the venv's `python` and prefix the test command with the database environment variable.

## Browser walkthrough

1. Load the welcome screen and verify the provider status matches the configured environment.
2. Register as a new demo customer and business owner in two isolated browser profiles. Complete onboarding and confirm reload keeps the session.
3. Publish a business, add services, and generate the business QR. Decode it and confirm the URL contains the stable business ID and no service selection.
4. Open the QR signed out, choose a service, sign in, and confirm the business and service selection are restored. Join to open the tracking page.
5. Call, skip, recall, and serve from the staff dashboard. Wait for each customer update. Interrupt the tracking request and verify the reconnecting message clears after recovery.
6. Filter by state and city, then browse all. Verify the body fits narrow mobile widths and the business card is shown once per location.
7. Confirm the inbox has one call notification after recall. In hosted demo mode, external messages should remain simulated.

Live launch verification still includes real Supabase email confirmation and password recovery, configured OAuth providers, phone OTP, and one permitted delivery per enabled notification channel.
