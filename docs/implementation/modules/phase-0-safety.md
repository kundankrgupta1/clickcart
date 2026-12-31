# Module spec: Phase 0 safety fixes

Spans `payments`, `orders`, `customer`, `health`, plus storefront checkout and tracking, plus admin orders.

## Problem

The 2026-12-30 review found these critical issues in the code: payments could be faked (C1, C2), unpaid orders held stock forever (C3), order statuses could be set to anything (C4), public tracking exposed personal data (C5), customers could mint gift-card value (C6), and there were no health checks (C10). Details are in [../CURRENT-SYSTEM-GAP-ANALYSIS.md](../CURRENT-SYSTEM-GAP-ANALYSIS.md).

## Decisions

| Decision | Why |
|---|---|
| No schema change. | The existing order columns are enough, and the project has no migrations yet. |
| The expiry job is an in-process `setInterval`, not a queue. | No new dependency or infrastructure. The row lock and re-check make it safe with several instances. A durable queue is not needed for an idempotent sweep. |
| A forged or failed verification does not set FAILED. | Otherwise anyone who can reach the endpoint could fail other customers' payments. Real failures stay PENDING and expire. |
| 404, not 403, for other customers' orders. | Order numbers cannot be confirmed by probing. |
| A late payment keeps the order cancelled. | The stock was already released and may have been sold. A refund is safer than reviving the order. |
| Gift-card self-issue is disabled, not deleted from the UI flow. | Customers see why. Redeeming keeps working. |
| Local `.env` gets `PAYMENTS_SANDBOX=true`. | Keeps local test checkout working without Razorpay keys. It is ignored in production. |

## Acceptance criteria

A1–A10 in [../IMPLEMENTATION-ROADMAP.md](../IMPLEMENTATION-ROADMAP.md). Results:

| | Result |
|---|---|
| A1, A2 | Pass (unit and live) |
| A3 | Pass (unit) |
| A4 | Built and type-checked. **Not run** with real Razorpay test keys. |
| A5 | Pass (unit with fakes). **Not run** against PostgreSQL. |
| A6 | Pass (unit and live) |
| A7 | Pass (live) |
| A8 | Pass (code). Live check reached only the 401 path. |
| A9 | Pass (live, 200 path) |
| A10 | Pass: 42 of 42 tests |
