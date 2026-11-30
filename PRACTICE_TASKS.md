# QueueLess practice tasks

1. **Read a response.** Open `/docs`, call `GET /api/queues`, and find the service duration and ETA. Explain why a closed queue returns a null ETA.
2. **Add a directory filter.** Add an “Open only” control. Verify that Cedar Dental disappears from a fresh demo while other categories still filter correctly.
3. **Add an edge case test.** Write a test where a skipped ticket expires while another one is called. Verify that the expired ticket cannot be recalled and the other ticket stays called.
4. **Race a join against closure.** Use the concurrency test as a starting point. Assert that the customer either gets a cancelled ticket or a conflict and that no active token survives closure.
5. **Add an API field.** Add a server-derived `people_ahead` value and display it beside the position. Update the TypeScript type and tests, then check how the display behaves for called and terminal tickets.
6. **Analyze service durations.** Design a query using call and served events. Describe how recalled tickets affect measurement before changing the ETA algorithm.
7. **Try a second owner.** Register a new business and verify the API denies reading and acting on the seeded owner's queues.

- Add a browser test that scans a business QR after the owner renames the business and verifies the updated name.
- Drive a queue across midnight using the test clock. Explain which sequence controls the display number and which controls staff call order.
- Add a test for opting out after a notification job is queued. Verify the worker marks it suppressed before making any network request.
