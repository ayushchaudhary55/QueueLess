# Code walkthrough

Read the code in this order so each layer has a concrete purpose.

1. **`frontend/src/main.tsx`** chooses a screen from the current navigation state, URL, session, and role. A public `?queue=<id>` link opens the detail screen directly.
2. **`frontend/src/customer.tsx`** displays the directory, queue detail and customer tokens. The join button sends one POST and the dashboard reads the latest ticket state.
3. **`frontend/src/business.tsx`** builds locations and services, sends staff actions, and encodes the public URL as a QR image in the browser.
4. **`frontend/src/api.ts`** defines the types for the API response and sends requests with the bearer header. **`useData.ts`** loads and polls resources. It aborts requests when a view leaves so old results cannot leak into a new view.
5. **`frontend/src/auth.tsx`** uses local API sign-in in demo mode or the Supabase Auth SDK in live mode. First-time live users choose a QueueLess profile after Supabase has authenticated them.
6. **`backend/main.py`** creates the FastAPI application and binds handlers. Read `join`, `staff_action`, and `toggle_location` to see role checks, lock acquisition, and transaction boundaries.
7. **`backend/queue_logic.py`** resolves valid actions, estimates waiting time, and turns an internal row into a public ticket response. The logic is kept outside React so every client follows the same rules.
8. **`backend/db.py`** defines database models and opens transactions. The live schema and optional sandbox seed are in `supabase/`.
9. **`backend/tests/`** uses a temporary SQLite database and a fake clock for repeatable lifecycle tests. The optional PostgreSQL test runs the actual migration and mocks only the upstream Auth request.

For a small code-reading exercise, trace one click on **Call next** from `StaffDashboard` to `choose_ticket`, then find which read shows the updated status to the customer.
