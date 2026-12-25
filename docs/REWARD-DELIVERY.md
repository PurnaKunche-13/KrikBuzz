# v0.17.0 — Reward checkout and delivery tracking

## Customer flow
1. Select a product in Reward store → Products and choose Redeem.
2. Enter the recipient name, mobile number, complete street address, town/city, state, postal/PIN code and country. Alternate mobile number, second address line and landmark are optional. India is the default country and uses a six-digit PIN code.
3. Review the practice-point cost, estimated balance and delivery estimate. Confirm redemption. The server validates the displayed cost and stock, locks the account and product, creates the order, decrements stock and deducts the exact practice-point cost once in a transaction. Reusing the request ID returns the same order.
4. My orders shows the order ID, original points deducted, estimated delivery date, milestone progress, courier, tracking number and customer-visible delivery update. The tracking view refreshes while open every 15 seconds and has a manual refresh button.

The estimate is the order's India calendar date plus **10 calendar days**, not a guaranteed delivery appointment or a live carrier ETA. The server stores the calculated date with the order. Example: an order placed 25 December 2026 has estimated delivery by 4 January 2027.

## Administrator workflow
In Admin dashboard → Orders, search/filter orders, view recipient contact and delivery address, enter courier (or self-delivery service), optional tracking number and customer-visible delivery note, and save the status. Statuses: Order placed → Delivery initiated → Shipped → Out for delivery → Delivered. The administrator advances one stage at a time or edits shipment details without advancing. A courier/service is required before shipping. Delivery stage timestamps are written by the server when each stage is saved; these record admin updates, not automated courier scans. After confirmation, order tracking updates do not deduct more points. Concurrent stale edits are rejected rather than overwriting newer changes.

This is manual shipment management; no external courier integration or messaging service is configured. The actual delivery address and phone are visible only to the order owner and authorized administrators. Checkout details are not stored in browser storage; only the retry request ID can be stored for the browser tab. The server does not log the address in audit records.

## Deploy
Back up the database and deploy the full archive in the existing Render/GitHub project. The additive migration adds delivery details, estimated date, shipment fields, status timestamps and version. Existing PENDING orders become Order placed, and prior FULFILLED orders remain marked as historical fulfillment rather than inventing a delivered date. Their existing point debits are not changed. Existing orders without an address or estimated date display “Not recorded.” The administrator should verify physical recipient details before shipping historical orders. No additional provider/API credentials are needed.

Confirm release 0.17.0 at /api/health. Place a test order using a disposable account or a test environment; verify one debit, stock reduction, delivery estimate, and the five order states. Never test redemption with an actual production user's points without authorization.

## Validation
The API/controller test suite (91 tests), frontend unit tests (14), deployment checks (3), authenticated checkout/shipment HTTP integration test, reward image HTTP tests, local 50-client WebSocket contract and Next.js production build passed. The React output test checks checkout, customer tracking, old orders and admin shipment fields; no browser-based visual test was completed because the local Chromium executable was unavailable. Production credentials, database migration and actual courier operations were not tested.
