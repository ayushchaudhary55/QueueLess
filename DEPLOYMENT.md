# Deploy QueueLess

Cloudflare Pages and comparable hosts such as Netlify can serve the Vite build. Render can run FastAPI on a free web service where available. A free Supabase project provides PostgreSQL and Auth for a small pilot. Static-only hosting needs a separate API, and the Sites Worker runtime does not run this FastAPI service. Confirm each provider's current free limits before creating resources.

## Choice A — Public portfolio demo

1. Sign in to Render, choose **New → Web Service**, connect GitHub, and select `ayushchaudhary55/QueueLess` on branch `main`.
2. Set **Root Directory** to `backend`, **Build Command** to `pip install -r requirements.txt`, and **Start Command** to `uvicorn main:from_env --factory --host 0.0.0.0 --port "$PORT"`. Choose Python 3.12 and the **Free** instance. Set **Health Check Path** to `/api/health`.
3. Set `APP_MODE=demo` and `NOTIFICATION_MODE=simulator`. Leave `DATABASE_URL` and provider credentials blank. Deploy and copy the Render HTTPS URL. Requests to `/api/health` and `/api/config` should return successful JSON and demo mode.
4. In Cloudflare, open **Workers & Pages → Create → Pages → Connect to Git**. Select the repository and `main`. Set the root directory to `frontend`, build command to `npm run build`, output directory to `dist`, and set `NODE_VERSION=22`. Set `VITE_API_URL` to the Render HTTPS origin and keep all sign-in provider flags false. Deploy and copy the Pages HTTPS origin. The `frontend/public/_redirects` rule handles business, callback, and tracking deep links.
5. In Render, set `FRONTEND_ORIGIN` and `PUBLIC_FRONTEND_URL` to the exact Pages origin without a trailing slash. In Pages, set `VITE_PUBLIC_FRONTEND_URL` to the same origin and rebuild.
6. Open the Pages URL in Chrome and confirm the **Demo mode** label. Use separate regular and Incognito windows to verify the staff QR, customer join, tracking, closure, and notification inbox. Decode the published QR and confirm it opens the Pages domain.
7. After the public smoke check, add the exact URL to the README and the repository **About → Website** field.

A free Render instance can sleep and cold starts take time. Its demo SQLite storage can reset on deploy or restart. Use sample data only. Keep one instance and worker process for a demo so its local signing and queue state stay consistent.

## Choice B — Live authentication and durable data

1. Create a free Supabase project. For a fresh project, open **SQL Editor** and run [the original migration](supabase/migrations/202611300001_queueless.sql), then [the product migration](supabase/migrations/202611300002_product.sql). For an existing QueueLess project, check which files are already applied and run only the new product migration. Take a database backup before applying to a real project. The upgrade adds tables and retains all existing accounts, queues and tickets.
2. In Supabase **Connect**, copy the session pooler PostgreSQL URI. Fill in the URL-encoded database password and add `sslmode=require` to the query string. Put it in Render's secret `DATABASE_URL` setting. Never put this URI in a Vite variable. Set `APP_MODE=live`.
3. Copy the project HTTPS URL and publishable key into `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` in Render and into the corresponding `VITE_` variables in Pages. Deploy again. Keep `NOTIFICATION_MODE=simulator` during initial setup.
4. In **Supabase Authentication → URL Configuration**, set **Site URL** to the Pages HTTPS origin. Add `https://YOUR_SITE.pages.dev/auth/callback**` and `https://YOUR_SITE.pages.dev/reset-password` to the redirect allowlist. Add equivalent `http://localhost:5173` paths for local testing. Use the exact reset path and retain the callback query string for return to a selected business. Keep email confirmation enabled and configure SMTP in Supabase for public email confirmation and password recovery. Its default sender is restricted and rate-limited. A free SMTP allowance may require domain verification.
5. For **Google**, configure a Google Cloud OAuth web client. In Google, add the redirect URI shown by Supabase, usually `https://PROJECT_REF.supabase.co/auth/v1/callback`. In Supabase Authentication providers, enable Google and store the client ID and secret. Set `VITE_GOOGLE_AUTH=true` only after provider setup.
6. For **Apple**, set up Sign in with Apple with an Apple Developer Services ID, verified web domain, Supabase callback URI, and Apple client secret. Configure the provider in Supabase and rotate the secret before expiry. Apple enrollment can require payment. Leave `VITE_APPLE_AUTH=false` unless the required account and credentials are already available or explicitly authorized.
7. For **phone OTP**, enable Supabase Phone Auth and configure its supported SMS provider. Configure send limits and captcha where suitable for your deployment before making phone sign-in public. SMS can incur charges, so keep `VITE_PHONE_AUTH=false` until provider access and spending are authorized. Set it to true only after testing on a permitted number.
8. Rebuild the frontend after changing any `VITE_` setting. Verify real sign-up and email confirmation, Google and Apple return navigation if configured, phone OTP, password reset, session restore, and sign-out. Verify that an unrelated user cannot read a customer's token or private business data.

## Optional queue notifications

In-app notifications work without provider credentials. The default worker simulates external sends and records them as simulated. Before enabling real delivery, verify available credits and approved senders and templates. Never commit credentials.

| Channel | Backend settings |
| --- | --- |
| SMS | `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_SMS_FROM` |
| WhatsApp | `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_WHATSAPP_FROM`, `TWILIO_WHATSAPP_TEMPLATE_SID` |
| Queue email | `RESEND_API_KEY`, `NOTIFICATION_EMAIL_FROM` |

Use Twilio's approved sender, applicable carrier and Indian registration requirements, and an approved WhatsApp template. The WhatsApp adapter supplies seven variables in this order: event title, business, service, token number, status, estimated wait, and tracking URL. Configure the sender as `whatsapp:+COUNTRYCODE_NUMBER`; use the raw E.164 phone number in customer profiles. Configure a verified Resend sender domain. Resend handles queue notices, while the Supabase SMTP settings handle authentication emails.

Set `PUBLIC_FRONTEND_URL` to the HTTPS Pages origin and `NOTIFICATION_MODE=live` only after authorization. QueueLess requires consent and matches the email or phone used for outbound updates to a verified contact on the sign-in account. Enable an external channel for a permitted test recipient and verify receipt on their device. A successful provider response records acceptance, and the app does not display a final carrier delivery receipt.

The worker retries explicit throttling and connection failures with a bounded delay. It marks ambiguous results uncertain to avoid resending a message that a provider may have accepted. Review the private delivery table for simulated, suppressed, accepted, failed, rate-limited or uncertain jobs. Provider credentials and raw tracking links stay in the backend and private database.
