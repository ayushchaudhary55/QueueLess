## 🚀 Live Demo

[Launch QueueLess](https://queueless-5u7.pages.dev/)

Google authentication is currently restricted to authorized test users. External notifications are simulated.
# QueueLess

QueueLess lets customers take a virtual token for a clinic, salon, or service desk and follow their turn before arriving. Owners register a location, publish its services, share a permanent business QR, and manage the line from a staff dashboard.

## Features

- Authentication-first welcome with demo shortcuts and Supabase sign-in integrations for email/password, Google, Apple, and phone OTP.
- Customer and business profiles, Indian state and city selection, searchable business discovery, and dedicated service pages.
- Daily sequential token numbers, queue capacity, live tracking with a reconnecting indicator, and staff call, skip, recall, serve, or cancel actions.
- Business QR export as PNG or SVG, printable posters, in-app notifications, and optional external notification adapters.

| Welcome and sign-in | Staff queue and business QR |
| --- | --- |
| ![QueueLess authentication welcome](docs/screenshots/landing.png) | ![Queue operations with called token and business QR](docs/screenshots/staff.png) |

[Discovery screenshot](docs/screenshots/discovery.png)

<img src="docs/screenshots/customer-mobile.png" alt="Mobile live tracking showing a daily token number and queue status" width="320">

## Stack and architecture

React, TypeScript, Vite, and Tailwind CSS run in the browser. Python and FastAPI own the queue rules. Supabase provides live authentication and PostgreSQL, while the demo uses SQLite and local accounts.

```mermaid
flowchart LR
    Web[React and Vite] -->|REST and polling| API[FastAPI]
    Web -->|Live authentication| Auth[Supabase Auth]
    API -->|Validate live bearer| Auth
    API --> DB[(Supabase PostgreSQL or demo SQLite)]
    API --> Worker[Notification outbox worker]
    Worker --> Providers[Twilio or Resend when enabled]
```

## Run on Windows

Install Git, Python 3.11 or newer, and Node.js 22 or newer. Open two PowerShell windows.

**PowerShell 1 — API**

```powershell
git clone https://github.com/ayushchaudhary55/QueueLess.git
cd QueueLess\backend
py -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements-dev.txt
Copy-Item .env.example .env
.\.venv\Scripts\python.exe -m uvicorn main:from_env --factory --host 127.0.0.1 --port 8000
```

**PowerShell 2 — web app**

From the cloned `QueueLess` folder, run:

```powershell
cd frontend
npm.cmd ci
Copy-Item .env.example .env
npm.cmd run dev -- --host localhost --port 5173 --strictPort
```

Open [QueueLess in Chrome](http://localhost:5173/). Use **Try customer demo** or **Try staff demo**. To run both roles, open one in a regular window and the other in Incognito. The app uses the hostname `localhost` for the default frontend origin. The API docs are at [http://localhost:8000/docs](http://localhost:8000/docs).

On macOS or Linux use `python -m venv .venv`, `source .venv/bin/activate`, `cp .env.example .env`, and `npm` in the equivalent steps. Demo mode seeds a file-backed database with four example businesses. Sessions require a fresh sign-in after an API restart. To reseed, stop the API, rename `backend/queueless.sqlite3` to a backup file, and restart.

### Two-minute demonstration

1. Open the staff demo and expand **Business QR code** at Fixwell. Open the QR link in an Incognito window, then sign in as a customer and join Device intake.
2. Show token **1** and its live tracking metrics. In the staff window, click **Call next**, **Skip**, **Recall**, and **Mark served**. Allow one poll interval between actions.
3. Show the customer inbox and token history. Explain that two simultaneous joins take turns under a database lock, and that numbering restarts at midnight India time.
4. Open **Discover** and change the city. Talk through how one business profile can list several services and how publication protects private details.

## Deployment and configuration

Use the [deployment guide](DEPLOYMENT.md) for Render, Cloudflare Pages, and Supabase. Use the [feature status](FEATURE_STATUS.md) for live versus simulated integration evidence and the [testing guide](TESTING.md) for commands. No public deployment URL is available yet.

| Variable | Where | Purpose |
| --- | --- | --- |
| `APP_MODE`, `DATABASE_URL` | Backend | Demo SQLite or live PostgreSQL |
| `FRONTEND_ORIGIN`, `PUBLIC_FRONTEND_URL` | Backend | Exact CORS origin and HTTPS notification-link origin |
| `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` | Backend | Validate bearer tokens with Supabase Auth |
| `NOTIFICATION_MODE` | Backend | `simulator` by default, `live` after provider approval |
| `VITE_API_URL`, `VITE_PUBLIC_FRONTEND_URL` | Frontend | API origin and permanent business QR origin |
| `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` | Frontend | Supabase project and browser-safe key |
| `VITE_GOOGLE_AUTH`, `VITE_APPLE_AUTH`, `VITE_PHONE_AUTH` | Frontend | Enable choices after configuring the corresponding providers |
| `TWILIO_*`, `RESEND_API_KEY`, `NOTIFICATION_EMAIL_FROM` | Backend | Optional outbound messaging credentials and sender details |

The MVP supports one desk per service queue. Wait estimates use configured service durations and update by polling. Demo external messages are simulated. Hosted authentication, email confirmation, device permission, and actual provider delivery remain provider or device smoke tests.

## Learn the project

- [Product requirements](PRD.md), [architecture](ARCHITECTURE.md), [database](DATABASE.md), and [API reference](API_DOCUMENTATION.md)
- [Beginner guide](BEGINNER_GUIDE.md), [code walkthrough](CODE_WALKTHROUGH.md), [interview questions](INTERVIEW_QUESTIONS.md), and [practice tasks](PRACTICE_TASKS.md)
- [Changelog](CHANGELOG.md), [testing](TESTING.md), and [India dataset attribution](backend/data/README.md)
