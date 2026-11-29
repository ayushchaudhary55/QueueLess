# QueueLess database

Run the migration in the Supabase SQL Editor before starting a live backend. The numbered file is a one-time migration. The optional SQL seed expects an existing sandbox Supabase Auth user UUID.

| Table | Purpose | Important links |
| --- | --- | --- |
| `ql_accounts` | Name and fixed application role | The live primary key is the validated Auth user UUID as text. |
| `ql_locations` | Business listing and open/closed setting | Owned by one account. |
| `ql_services` | Service name and configured minutes | Belongs to one location. Its name is unique within the location. |
| `ql_queues` | Availability, public identifier, unique token prefix, and next sequence number | One queue per service. |
| `ql_tickets` | Token number, customer, state, and timestamps | Belongs to one queue and one customer. |
| `ql_events` | Append-only status events | Belongs to one ticket. |
| `ql_demo_logins` | Demo-only email and salted scrypt hash | Created by SQLite demo startup. |

IDs are text to let the demo use memorable IDs alongside UUIDs for new resources. Timestamps are stored as Unix seconds and calculated daily counts use UTC. Expired tickets count on the day of their deadline once a staff read or mutation records the event. Staff history shows the latest 50 terminal tickets per queue. Customer history returns up to 100 tickets per queue.

## Protecting queue invariants

- A unique queue prefix and a unique `(queue_id, number)` pair make display tokens unique. Numbers increase across reopens.
- A partial unique index protects `(queue_id, customer_id)` whenever the ticket is waiting, called, or skipped. A partial index applies to rows matching its condition.
- Another partial unique index permits one called ticket per queue.
- PostgreSQL `SELECT … FOR UPDATE` locks the location until a transaction ends. A join racing a closure either commits first and is cancelled by closure, or sees the closed location and is rejected.
- SQLite uses `BEGIN IMMEDIATE` in the demo so simultaneous writers still take turns.

## Ticket states

| State | How it changes |
| --- | --- |
| Waiting | Called, cancelled, or expired after two hours |
| Called | Served, skipped, cancelled, or expired after service time plus ten minutes |
| Skipped | Recalled when the desk is free, cancelled, or expired after ten minutes |
| Served, cancelled, expired | Terminal states preserved in history |

To experiment locally, use the API docs and the demo. For sandbox PostgreSQL, see [deployment](DEPLOYMENT.md) for the migration and seed steps.
