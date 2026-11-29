# QueueLess interview questions

| Question | Example answer |
| --- | --- |
| What problem does the app solve? | It lets walk-in customers follow a virtual line and gives staff tools to move that line forward. |
| How is FIFO enforced? | Each join increments the queue counter. Call next picks the waiting ticket with the lowest number. |
| What stops two calls at the same time? | Both transactions lock the location first. The second sees the called ticket and returns a conflict. A unique index also permits only one called ticket. |
| What stops duplicate joins? | The server checks for an active ticket under the same lock. A partial unique index independently protects active tickets in the database. |
| How are identity and ownership checked? | FastAPI has Supabase verify the bearer token. It uses the returned UUID to load the app profile and checks location ownership in the database. |
| Why use polling? | It is simple to host and debug. Updates usually appear within a poll interval plus request time. A busier system could use server-sent events or Supabase Realtime. |
| How do you estimate wait? | Multiply waiting tickets ahead by service minutes, then add the estimated time remaining for the currently called ticket. Actual service time varies. |
| How would you improve the ETA? | Measure service durations by queue, then compare a rolling estimate with the configured duration and show uncertainty when the sample is small. |
| How do you test expiry quickly? | Pass a controllable clock into the app and advance it in the test. |
| What remains to verify? | Live sign-up, confirmation email, token refresh, and deployment need to be exercised on a real hosted Supabase project. |
