# QueueLess REST API

Base URL in local development is `http://localhost:8000`. Interactive OpenAPI is at `/docs`. Send `Authorization: Bearer <access-token>` on protected requests and `Content-Type: application/json` for bodies.

| Method and path | Who | Body or result |
| --- | --- | --- |
| `GET /api/config` | Public | `{mode}` |
| `GET /api/queues` | Public | Array of queue summaries |
| `GET /api/queues/{id}` | Public | One queue summary |
| `POST /api/demo/register` | Demo only | `{email, password, name, role}` → access token |
| `POST /api/demo/login` | Demo only | `{email, password}` → access token |
| `GET /api/me` | Signed in | `{name, role}`; 404 when live profile setup is required |
| `POST /api/me` | Signed in | `{name, role}` → first-time profile |
| `POST /api/queues/{id}/join` | Customer | Creates and returns a ticket |
| `GET /api/tickets` | Customer | Own active and recent historical tickets |
| `POST /api/tickets/{id}/cancel` | Ticket owner | Updated ticket |
| `GET /api/business` | Business | Owned `locations`, `services`, and `queues` |
| `POST /api/business/locations` | Business | `{name, address, category}` |
| `PATCH /api/business/locations/{id}` | Location owner | `{is_open}` |
| `POST /api/business/locations/{id}/services` | Location owner | `{name, minutes}` |
| `POST /api/business/services/{id}/queue` | Service owner | Creates a queue and returns its ID |
| `GET /api/business/queues/{id}` | Queue owner | Queue summary plus `active`, `history`, and `today` |
| `PATCH /api/business/queues/{id}` | Queue owner | `{is_open}` |
| `POST /api/business/queues/{id}/actions` | Queue owner | `{action, ticket_id?}` → updated ticket |

Valid roles are `customer` and `business`. Categories are `Clinic`, `Salon`, `Service center`, and `Other`. Service time is an integer from 1 to 120 minutes. Staff actions are `call`, `serve`, `skip`, `recall`, and `cancel`. A `call` takes the next waiting ticket and needs no `ticket_id`. Other actions target a specific ticket.

A public queue summary contains the location, service, open state, waiting count, estimated wait (`eta` in minutes or null when closed), and currently called token if applicable. Ticket responses include ID, queue ID, display token, status, position, ETA, join time, and expiry time. Position and ETA are nullable when a ticket is skipped or terminal.

```bash
curl http://localhost:8000/api/queues/repair
curl -X POST http://localhost:8000/api/demo/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"customer@queueless.demo","password":"QueueLess123"}'
curl -X POST http://localhost:8000/api/queues/repair/join \
  -H 'Authorization: Bearer REPLACE_WITH_ACCESS_TOKEN'
```

Successful reads and updates return 200. Creation returns 201. Errors use FastAPI's `detail` field. Typical codes are 401 for missing or expired auth, 403 for a disallowed role, 404 for missing or inaccessible resources, 409 for queue state conflicts, and 422 for invalid inputs. A 503 indicates an unavailable upstream authentication service.

## Product endpoints

| Method and path | Access | Purpose |
| --- | --- | --- |
| `GET /api/health` | Public | Check that the upgraded schema is reachable |
| `GET /api/integrations` | Public | External notification mode label |
| `GET /api/places` | Public | State or union territory mapped to city name and approximate coordinates |
| `GET /api/discovery` | Public | Published location cards. Filters use `q`, `category`, `state`, `city`, `locality`, `opening`, and `offset`. Response has `items` and `next`. |
| `GET /api/discovery/{location_id}` | Public | Published business profile, service list, and per-service queue summaries |
| `GET /api/customer/profile` | Customer | Own profile |
| `PATCH /api/customer/profile` | Customer | Full name, email, E.164 phone, state, city, optional locality and notification selections |
| `POST /api/business/profiles` | Business | Create an owned location and complete business profile |
| `GET /api/business/profiles/{location_id}` | Owner | Full profile, including private contact fields |
| `PATCH /api/business/profiles/{location_id}` | Owner | Update location/profile and publication settings |
| `GET /api/tracking/{ticket_id}` | Ticket owner | Current token, date, status, ahead count, ETA, and snapshot timestamp |
| `GET /api/shared/{capability}` | Link holder | Minimal read-only tracking snapshot until the 24-hour expiry |
| `GET /api/notifications` | Customer | Recent in-app events for own tickets |

`GET /api/me` adds `onboarded`. Complete new profiles through the role-specific endpoints. The original simple location creation endpoint is a demo compatibility route. When adding a service, use optional `description` and `capacity` alongside `name` and `minutes`. A full or closed queue returns 409. A location unpublished from discovery returns 404 on public lookups. Rate-limited writes return 429 with `Retry-After`.

New ticket payloads include numeric `number`, `operating_date`, `ahead`, and `now_serving_number`. The legacy `token` string remains in authenticated or compatibility responses. Business QR links target the frontend route `/business/{location_id}`. That route never joins a service until the customer explicitly selects one and submits the join.
