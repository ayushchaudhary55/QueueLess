# QueueLess feature status

| Area | Status | Verification |
| --- | --- | --- |
| Sign-in-first welcome, navigation, terms, and privacy | Implemented | Chromium, including mobile sizes |
| Demo email registration, login, persistence, and logout | Implemented | SQLite API and Chromium |
| Supabase email/password, email confirmation, reset, Google, Apple, and phone OTP | Implemented in code | Hosted project and provider credentials required for live verification. The API tests use mocked Supabase token validation. |
| Customer and business onboarding and profile editing | Implemented | API validation, ownership tests, browser flows |
| Indian state, city, and locality filters | Implemented | Sourced GeoNames subset, API and browser filters |
| Optional device location | Implemented with permission | Browser matching is local. Physical-device permission and GPS accuracy were not verified. |
| Discovery and public business pages | Implemented | API tests cover privacy and one card per location. Browser tests cover filters and selection. |
| Daily token numbering, capacity, hours, and staff operations | Implemented | SQLite and PostgreSQL coverage. IST rollover is tested on SQLite. |
| Customer live tracking and stale-data status | Implemented | Browser verified staff-to-customer updates and a connection interruption. Uses polling. |
| Business QR, PNG and SVG, copy link, and print layout | Implemented | Browser decoded PNG, checked SVG and navigation after sign-in. Physical printing was not verified. |
| In-app notifications and delivery simulator | Implemented | API and browser verified event deduplication. Tests covered retry and link expiry. |
| SMS and WhatsApp via Twilio, email via Resend | Adapters implemented | Credentials, recipient verification, and provider approvals required. Actual messages were not sent. |
| Non-destructive migration | Implemented | Tested on disposable local PostgreSQL. Apply to the intended Supabase project before live use. |
| Public deployment and homepage URL | Awaiting hosting accounts | Render and Cloudflare Pages deployment steps are documented. No verified public URL is available. |

The app serves one desk per queue and assumes Indian business hours in Asia/Kolkata. Discovery uses a city subset and supports localities as free text. The free hosted demo has shared sample accounts and ephemeral storage. Live notification status records provider acceptance only. It does not track final delivery receipts.
