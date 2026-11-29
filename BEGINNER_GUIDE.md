# Beginner guide

Start with the two terminal commands in the [README](README.md). Keep both running. The browser tab is the frontend. The terminal on port 8000 runs the backend. A request is how the web app asks the backend to read or change data.

## Your first queue

1. Open **For businesses** and choose **Try staff demo**.
2. Add a new clinic under **New location**. Expand **Add a service** and create **Intake** with eight minutes per visitor. Select **Create queue**, then **Manage**.
3. Copy the public queue link. Open it in a private browser window and choose **Sign in to join** → **Try customer demo**.
4. Join the queue and select **Track my token**. The first waiting ticket has position 1 and an estimate of zero minutes when the desk is free.
5. Back in the staff window, click **Call next**. Give the customer window a few seconds to poll and display the call. Click **Mark served** to move the token into history.

## Understand what happened

- A **location** is the place people visit. A **service** gives the visit a name and expected duration. A **queue** orders visits for one service.
- A **token** identifies one visit. The display code combines the queue's prefix and a sequence number.
- A **bearer token** identifies the signed-in user to the API. It is separate from the visible queue token. Treat bearer tokens like passwords.
- A **migration** creates or changes database tables. Demo mode creates SQLite tables automatically. Live mode applies the SQL migration to Supabase first.
- An **environment variable** configures an app without putting credentials in source files. Copy the examples to `.env` and keep your filled versions private.

Open the browser's Network panel and join a queue. Look for the POST that creates your ticket, then the repeated GET requests. Try leaving the queue and watch the status move to cancelled.
