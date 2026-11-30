# QueueLess database

A fresh Supabase database runs the original migration followed by the product migration. An existing instance applies only the product migration after checking its migration history. Demo SQLite creates the added tables automatically on startup.

| Tables | Purpose |
| --- | --- |
| `ql_accounts`, `ql_onboarding_pending` | Auth user UUID, immutable application role, name, and pending first-time details |
| `ql_customer_profiles` | Private contact, location and notification preferences |
| `ql_locations`, `ql_business_profiles` | One owned location and its extended profile, city, hours, and publication settings |
| `ql_services`, `ql_service_profiles` | Service metadata, expected duration and queue capacity |
| `ql_queues` | One queue per service, with a separate historical ordering sequence |
| `ql_tickets`, `ql_ticket_numbers` | Stable ticket UUID, status, timestamps, and allocation in the daily sequence |
| `ql_daily_counters` | Next display number per queue and India operating date |
| `ql_events` | Append-only status transition history |
| `ql_deliveries` | Event and channel key, scheduled attempts, outcome, and minimal private payload |
| `ql_tracking_links` | Hash of a random token, ticket UUID, expiry |
| `ql_demo_logins` | SQLite-only demo password hashes and local account identifiers |

## How existing data is kept

The product migration creates tables, indexes, and constraints. It leaves old ticket IDs, status history, and sequences intact. Legacy rows preserve their existing display ordinal. The first new allocation on a day that already has legacy entries starts after that day's highest issued ordinal. New operating days start at 1. Existing locations keep their public profile link and can be completed or unpublished by the owner. The migration does not publish previously private contact fields.

The location row lock controls both daily counting and queue changes. The `(queue_id, day, number)` constraint provides an independent uniqueness check. The separate monotonic historical order determines FIFO even when the line crosses midnight. Each Indian location uses `Asia/Kolkata` and calendar-day rollover at midnight. Opening and closing times are daily and may cross midnight.

Tracking secrets are hashed for lookup. An outbound notification job carries the random link privately until it is dispatched. PostgreSQL revokes browser-role privileges on all rollout tables and enables RLS. Terminal ticket states are served, cancelled, and expired. Skipped tickets remain active for duplicate checks but leave the FIFO waiting line.
