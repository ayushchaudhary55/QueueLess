# Deploy QueueLess on free tiers

Use a free Supabase project for Auth and PostgreSQL, a Render Free web service for FastAPI, and Cloudflare Pages for the static frontend. Free service availability and limits can change. The local demo requires no hosting accounts.

## 1. Set up Supabase

1. Create a free Supabase project. Save the database password in your password manager.
2. Run [the SQL migration](supabase/migrations/202611300001_queueless.sql) once in the SQL Editor.
3. Copy the project URL and publishable key from the project settings. Copy the **session pooler** PostgreSQL URI from **Connect**. The session pooler works on IPv4 and preserves session features used by the database client.
4. Substitute the database password into the URI. URL-encode special characters in the password and add `?sslmode=require` if the URI has no query string. If it already has query parameters, append `&sslmode=require` instead.
5. Optional sandbox seed. Create a dedicated user under Authentication → Users, copy the user's UUID, replace `YOUR_SANDBOX_STAFF_AUTH_UUID` in [seed.sql](supabase/seed.sql), and run the edited SQL in the SQL Editor. That user signs in as the owner. The seed creates example listings with empty queues.

## 2. First test live mode locally

Use the README's install and start commands after adjusting the local env files.

```dotenv
# backend/.env
APP_MODE=live
DATABASE_URL=postgresql://DATABASE_USER:ENCODED_PASSWORD@SESSION_POOLER_HOST:5432/postgres?sslmode=require
SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
SUPABASE_PUBLISHABLE_KEY=YOUR_PUBLISHABLE_KEY
FRONTEND_ORIGIN=http://localhost:5173
```

```dotenv
# frontend/.env
VITE_API_URL=http://localhost:8000
VITE_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=YOUR_PUBLISHABLE_KEY
```

Under Supabase Authentication → URL Configuration, allow `http://localhost:5173/**` for development. Enable email sign-in. Create two test users in the dashboard, or confirm the sign-up emails if email confirmation is enabled. Supabase's default email sender has restrictions and tight rate limits. Dashboard-created test users can verify sign-in without depending on outbound email delivery. Use a supported SMTP configuration and test public sign-up before inviting real users.

## 3. Deploy the API

Create a Render Web Service using this repository. Select the free instance where available.

| Setting | Value |
| --- | --- |
| Root directory | `backend` |
| Runtime | Python 3.12 |
| Build command | `pip install -r requirements.txt` |
| Start command | `uvicorn main:from_env --factory --host 0.0.0.0 --port "$PORT"` |
| Health check path | `/api/config` |

Set the backend live variables from step 2 in the service's Environment settings. Set `FRONTEND_ORIGIN` to the final Pages origin, such as `https://YOUR_SITE.pages.dev`, with no path or trailing slash. Keep `DATABASE_URL` private. Copy the deployed API URL and check `/api/config` for `{"mode":"live"}`.

## 4. Deploy the frontend

Create a Cloudflare Pages Git project for this repository. Set the root directory to `frontend`, build command to `npm run build`, output directory to `dist`, and Node.js to 22 or later. Set `VITE_API_URL` to the deployed API origin and set the two publishable Supabase variables from step 2. Trigger a new build after changing any Vite environment variable.

Set the Supabase Auth site URL to the resulting Pages URL and add the matching redirect pattern, such as `https://YOUR_SITE.pages.dev/**`. Test sign-up and email confirmation, business setup, QR joining from a second device, customer tracking, and a completed staff action. A hosted QR must use the public web origin. On free compute, the first request after idle time may take longer.

The project has no payment integration or paid API dependency. Keep any experimental seed data in a sandbox project. See [testing](TESTING.md) for the live smoke test.
