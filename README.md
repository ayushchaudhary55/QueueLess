# QueueLess

QueueLess is a virtual queue for clinics, salons, and service centers. Customers take a token before travelling, check their position and estimated wait, and see when staff call their turn. Business owners publish queues and work through them from a staff dashboard.

## Run locally in demo mode

Install Node.js 22+ and Python 3.11+. Open two terminals from the repository root. Demo mode starts with four sample locations and stores data in a local SQLite file. It needs no Supabase account.

**Terminal 1 — API**

```bash
cd backend
python -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements-dev.txt
cp .env.example .env
python -m uvicorn main:from_env --factory --host 127.0.0.1 --port 8000
```

On Windows PowerShell, use `py -m venv .venv`, `.\.venv\Scripts\Activate.ps1`, and `Copy-Item .env.example .env`.

**Terminal 2 — web app**

```bash
cd frontend
npm ci
cp .env.example .env
npm run dev -- --host localhost --port 5173 --strictPort
```

Open [http://localhost:5173](http://localhost:5173). FastAPI serves interactive API documentation at [http://localhost:8000/docs](http://localhost:8000/docs). Keep `localhost` in the frontend browser URL to match the default CORS origin.

| Demo role | Sign-in shortcut | Email |
| --- | --- | --- |
| Customer | Try customer demo | `customer@queueless.demo` |
| Business owner | For businesses → Try staff demo | `staff@queueless.demo` |

Both demo accounts use `QueueLess123`. Use separate browser profiles or a normal and private window to keep both roles open. Sample waits expire on the same schedule as real waits. To reset the demo, stop the API, rename `backend/queueless.sqlite3` to a backup filename and start the API again. Demo sessions require a fresh sign-in after an API restart.

## Screenshots

| Directory | Staff queue |
| --- | --- |
| ![Landing page and queue directory](docs/screenshots/landing.png) | ![Staff queue with a called token, daily counts and a QR code](docs/screenshots/staff.png) |

<img src="docs/screenshots/customer-mobile.png" alt="Customer token dashboard on a mobile viewport" width="300">

## Architecture

```text
React + TypeScript + Vite + Tailwind
                │ REST + bearer token
                ▼
              FastAPI ────── Supabase Auth (live token verification)
                │
            SQLAlchemy
                │
       Supabase PostgreSQL (live)
         or SQLite (local demo)
```

The browser polls the API about every five seconds. The API owns roles, queue order, token transitions, and wait estimates. PostgreSQL locks the location row while a queue changes, so one join, staff action, or closure can finish before the next changes the same location. Each transition writes a ticket event in the same transaction.

## Two-minute interview demo

| Time | Show |
| --- | --- |
| 0:00–0:20 | Open the directory. Compare Harbor’s estimated wait with the open, empty Fixwell queue and the closed Cedar queue. |
| 0:20–0:45 | In the staff window, open Fixwell → Device intake. Show the QR code and open its public link in the customer window. Sign in there and join. |
| 0:45–1:10 | Open **My tokens**. Explain why position 1 has a zero-minute estimate when the queue is empty. Click **Call next** in the staff window and wait for the customer view to show the call. |
| 1:10–1:35 | Skip, recall, then mark the token served. Show customer history and the staff daily counts. |
| 1:35–2:00 | Explain how the PostgreSQL row lock and unique indexes protect concurrent joins. Mention polling, the fixed service-time estimate, and what the live Supabase setup still needs. |

## Project summary

This MVP fits a single service desk per queue with multiple locations per business owner. It supports independent customer and business accounts, queue sharing, FIFO calls, skip and recall, and daily UTC counts. Waits are estimates based on configured service time. Customers track their turn while the web app is open. Team invitations, appointment scheduling, push notifications, and load testing are outside the MVP. The hosted Supabase setup needs project credentials and a provider smoke test.

## Learn and deploy

- [Product requirements](PRD.md), [architecture](ARCHITECTURE.md), [database](DATABASE.md), and [API documentation](API_DOCUMENTATION.md)
- [Beginner guide](BEGINNER_GUIDE.md), [code walkthrough](CODE_WALKTHROUGH.md), [interview questions](INTERVIEW_QUESTIONS.md), and [practice tasks](PRACTICE_TASKS.md)
- [Testing](TESTING.md) and [free-tier deployment](DEPLOYMENT.md)
