# QueueLess product requirements

## Problem and audience

People wait in physical lines even when the business could tell them approximately when to arrive. Receptionists and service desks need a clear order without calling names publicly. The MVP serves walk-in businesses with a single active service desk per queue.

## Customer journey

1. Sign in and browse public businesses by city, category, opening status or name. A business QR can open a public profile before sign-in.
2. Compare location, service, availability, waiting count, and estimated wait.
3. Register or sign in as a customer. Join an open queue and receive a token unique across queues.
4. Open My tokens to follow position and wait, see when called, or leave. Served, cancelled, and expired tokens appear in history.

## Business journey

1. Register or sign in as a business. Add a location, a service with typical minutes per visitor, and one queue for that service.
2. Share the stable business profile link or downloadable QR code.
3. Call the first waiting token. Mark it served, skip it, recall it when the desk is free, or cancel it.
4. Close the queue or location when service ends. Closing cancels remaining active tokens and blocks joins until reopening.
5. Review active tokens, recent terminal tickets, and daily joins, served, cancelled, and expired counts.

## Acceptance criteria

| Situation | Expected behavior |
| --- | --- |
| Two simultaneous joins by the same customer | One active token and one conflict response |
| Two staff calls arrive together | FIFO selects one waiting token and the other request reports a conflict |
| Different business tries to manage a queue | The API denies access without returning private queue data |
| Queue is empty | Public wait is zero when the queue is open. Staff see an empty state and Call next is unavailable. |
| Queue or location is closed | Customers see the closure, cannot join, and existing active tokens become cancelled. |
| Token passes its deadline | It is removed from the line and appears as expired in customer history. |
| Network fails | The interface reports the failure and offers a retry where relevant. |

Good pilot metrics include completed joins, percentage served, and customer-reported usefulness of the ETA. The MVP displays event counts. Instrumenting additional product metrics, verification of business listings, multi-staff permissions, and external notifications are follow-up work.

## Product upgrade

The default entry screen is sign-in and registration. A scanned business QR opens a public business page that shows all published services. A customer can select a service, authenticate, and return to that selection without automatically joining. Business owners complete one location profile at a time and explicitly control public listing and contact visibility.

Customer discovery defaults to the selected city and offers an all-business view. Each location has one card independent of its service count. State, city, locality, category, opening status, and name filters help narrow results. The city selector uses Indian GeoNames data. Device location requires an explicit button press and permission.

Customers see daily numeric tokens and a tracking snapshot with their wait, people ahead, current token and last observed update. Staff use existing queue actions. External notices require consent and configured providers. The app provides a notification inbox and a simulator for portfolio use.
