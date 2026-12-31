# Implementation roadmap

The order follows dependencies ([MODULE-DEPENDENCY-MAP.md](MODULE-DEPENDENCY-MAP.md)). It differs from the master brief (§35) in two places:

- **Migrations move to the start of Phase 1.** Every later phase changes the schema, and `synchronize` has already destroyed data once (gap analysis B1).
- **Business verticals (§5) wait for an owner decision (B3).** The owner had them removed on 2026-12-28. Catalogue work that does not depend on them goes first.

| Phase | Scope | Depends on | Owner input needed |
|---|---|---|---|
| **0. Safety** | C1–C6 and C10 from the gap analysis: payment verification, reservation expiry, order transitions, tracking privacy, gift cards, health. No schema change. | none | None (defaults documented). |
| 1. Foundations and catalogue | Baseline migration and migration runner; attribute definitions (types, filterable, variant-defining); SKU generator and duplicate check; per-SKU MRP and overrides. | 0 | B2 (price inclusive or exclusive) before pricing columns are added. |
| 2. Storefront and merchandising | Collections (manual and automatic), sections, campaigns with dates, conditional rendering. | 1 | B3. |
| 3. Pricing and tax foundations | Pricing service, promotions, GST registrations, HSN master, versioned rules, tax calculation with snapshots. | 1 | B2, B4 (verified tax data). |
| 4. Warehouse and inventory | Warehouse calendar, cutoff, GST link; damaged and in-transit stock; idempotent movements; transfers. | 1, 3 (transfer tax) | Transfer tax treatment, validated by a tax professional. |
| 5. Logistics and fulfilment | Provider interface plus manual mode; configurable serviceability; allocation strategies; calendar-aware estimates. | 4 | Choice of first courier provider. |
| 6. Checkout and orders | Checkout quote, idempotency keys, Razorpay webhooks, pricing and tax snapshots, PAYMENT_PENDING state. | 3, 5 | none |
| 7. Invoicing and dispatch | Invoices, numbering, PDF, WMS scan and labels. | 3, 6 | Invoice series format. |
| 8. Returns and refunds | Return lifecycle, inspection, restock, refunds, credit notes. | 6, 7 | Return policy rules. |
| 9. Readiness | Reports, reconciliation, rate limiting, request IDs, monitoring, performance and security review. | all | none |

## Phase 0 acceptance criteria

| # | Criterion | Requirement |
|---|---|---|
| A1 | `verify-payment` without a customer token returns 401. With another customer's token it returns 404, and the order is unchanged. | FR-PAY-002 |
| A2 | A payload whose `razorpayOrderId` differs from the order's `paymentReference` is rejected, and the payment status stays PENDING. | FR-PAY-001 |
| A3 | With live keys, `sandboxVerified: 'true'` is rejected. Without keys, the sandbox works only when `PAYMENTS_SANDBOX=true` and `NODE_ENV` is not `production`; otherwise checkout fails before any stock is reserved. | FR-PAY-003 |
| A4 | The storefront opens Razorpay Checkout when the payment intent is `live`, and shows "Test payment" when it is `sandbox`. | FR-PAY-004 |
| A5 | A PENDING order older than `ORDER_PAYMENT_TTL_MINUTES` (default 30) is cancelled by the expiry job, its stock is released, and a history entry is written. A PAID order is never touched. | FR-INV-010 |
| A6 | Admin moves are rejected when they go backwards, leave CANCELLED or DELIVERED, cancel after dispatch, or advance an unpaid order. Valid moves still cascade to the shipments as before. | FR-ORD-001, FR-ORD-002 |
| A7 | The public tracking response contains no email, phone, name or street address. `GET /orders/my/:orderNumber` returns the full order to its owner only. | FR-ORD-003 |
| A8 | `POST /customer/gift-cards/issue` returns 403 with an explanation. Redeeming existing cards still works. | FR-CUS-001 |
| A9 | `GET /api/v1/health` returns 200. `GET /api/v1/health/ready` returns 200 when the database answers and 503 when it does not. | NFR-OPS-001 |
| A10 | The existing 23 tests still pass, and new unit tests cover A2, A3, A5 and A6. | |
