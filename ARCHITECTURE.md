# QueueLess architecture

## Components

| Component | Responsibility |
| --- | --- |
| React and Vite | Build the web app. React renders the response data and Vite supplies the dev server and production bundle. |
| TypeScript | Documents the shapes of queues, tickets, and profiles and checks how components consume them. |
| Tailwind CSS and shared CSS | Compose layout utilities and keep colors, buttons, and responsive layouts consistent. |
| FastAPI | Validates input, verifies identity, checks authorization, and runs queue operations. |
| SQLAlchemy | Lets the same Python operations use SQLite in demo mode and PostgreSQL in live mode. |
| Supabase | Provides hosted PostgreSQL and Auth. The web app uses the Auth SDK and FastAPI calls Supabase Auth to validate bearer tokens. |

## Joining a queue

1. The browser sends a bearer token to `POST /api/queues/{id}/join`.
2. FastAPI resolves the account and requires the customer role.
3. A database transaction locks the location before reading current openness and active tickets.
4. The server expires overdue tickets and checks that this customer has no active token for this queue.
5. The server increments the queue counter, inserts the ticket, and records the join event. All three changes commit together.
6. The browser shows the token and polls for current position and status.

Closure uses the same location lock, including when it updates several queues. PostgreSQL allows separate locations to make progress independently. SQLite uses a database-wide write transaction, which is suitable for a local demo.

## Authorization boundary

Live sign-in and sign-up go through Supabase Auth. FastAPI sends the bearer credential to the configured project's `/auth/v1/user` endpoint and accepts the validated user's UUID from that response. QueueLess looks up the role in its own accounts table. Supabase user metadata can prefill first-time setup, and the role becomes fixed once the database profile is created. A business can create and manage its own locations. It cannot become another location's owner by changing a request payload.

The browser receives a publishable key for Auth. Only FastAPI connects directly to PostgreSQL. The migration enables Row Level Security and revokes grants from the browser-facing database roles on the QueueLess tables. Platform operators who manage the backend database connection have separate access.

## Update and ETA model

Polling about every five seconds works with basic static frontend hosting and a standard HTTP API. Customer and public screens exclude overdue tickets immediately at read time. Staff queue reads and successful mutations record expired tickets in the database.

The estimate is the number of waiting tickets ahead times the configured service minutes, plus the estimated time remaining on a currently called ticket. The displayed position includes the called ticket ahead of a waiting customer. Skipped tokens hold their active uniqueness slot until recalled, cancelled, or expired, while waiting customers move past them.

## MVP trade-offs

A location lock covers several services to make location closure atomic. High-volume locations could eventually use finer locking. The public directory uses a small unpaginated catalog and counts active tickets at read time. The first-run demo seeds a file-backed database and uses process-local demo signing keys. Hosted deployments should use live mode.
