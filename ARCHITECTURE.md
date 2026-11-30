# QueueLess architecture

React renders profiles, discovery, queue operations, and tracking. FastAPI verifies identity, enforces ownership, and commits queue changes to PostgreSQL. Demo mode runs the same domain logic with SQLite and a separate local sign-in endpoint.

## A customer joins a queue

1. The customer opens a business link and chooses a service. The link contains the stable location ID, so renaming the business preserves its QR code.
2. The browser sends a bearer token to `POST /api/queues/{id}/join`. Live bearer tokens are checked through the configured Supabase Auth project's user endpoint.
3. FastAPI locks the location and checks publication, hours, capacity, and active entries.
4. It allocates a daily display number and increments the legacy sequence used for queue order. The ticket UUID, event, daily number, and notification jobs commit in the same transaction.
5. The tracking page polls the authorized snapshot about every five seconds. It retains the last result if a request fails and explicitly labels it as stale while reconnecting.

The location lock serializes queue changes and closure for the same location. PostgreSQL can process separate locations concurrently, while SQLite serializes demo writes. A partial unique index allows only one active token per customer per queue and one called ticket per queue.

## Data boundaries

Account type is immutable after selection. The API resolves the role and location owner from database rows. Public endpoints return a projected business profile and service summary. Owner contact names and customer profiles, token UUIDs, and delivery logs are restricted. Public business email and phone appear only if the owner enables contact publication.

Supabase Auth handles Google, Apple, phone OTP, email confirmation, and recovery. The browser uses a publishable key. Database and messaging credentials stay on the backend. QueueLess tables use RLS and revoke access for browser database roles, so all queue reads and writes pass through the API.

## Notifications

The outbox creates one job per ticket, event, and channel. A background loop looks for approaching or delayed turns, claims jobs, checks current consent and rate limits, and passes jobs to the simulator or an enabled provider. A failed or uncertain delivery leaves the queue transaction intact. Shared links are read-only, random capabilities valid for 24 hours.

The existing message estimate is based on waiting tokens ahead and the remaining estimated service time at the desk. The directory is designed for a small pilot, the queue update transport is HTTP polling, and desk operations assume one called token per service.
