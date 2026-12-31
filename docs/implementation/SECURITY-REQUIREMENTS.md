# Security requirements

## In place (verified in code)

- **Customer auth:** JWT, with customer and admin token types kept separate (`accountType`).
- **Staff auth:** the `admins` table, with central roles (SUPER_ADMIN, ADMIN) and warehouse roles (MANAGER, INVENTORY, PICKER, PACKER, DISPATCHER). A database CHECK requires a warehouse for warehouse roles.
- **WMS scoping:** every WMS query takes the warehouse id from `WmsAccessGuard` (`req.wms`), never from the request.
- **Carrier webhook:** shared-secret header, compared in constant time; refused (503) when the secret is not configured.
- **Payment verification (Phase 0):** owner-only, bound to the order's gateway reference, constant-time compare, no state change on failure.
- **Public tracking (Phase 0):** no personal data.
- **Gift cards (Phase 0):** customers can no longer mint value.

## Open (tracked, not yet done)

| Id | Gap | Planned |
|---|---|---|
| SEC-01 | No rate limiting on `/auth/*` login, OTP and password routes. Brute force is possible. | Phase 9 (NFR-SEC-001). Consider moving earlier. |
| SEC-02 | No Razorpay webhook, so a payment captured after the tab closes is never recorded. | Phase 6 (FR-PAY-010) |
| SEC-03 | No audit log for admin actions beyond order status history and inventory logs. | Phase 9 |
| SEC-04 | No request IDs or structured logs. | Phase 9 (NFR-OPS-002) |
| SEC-05 | Logistics provider credentials will need encryption at rest. | Phase 5 (FR-LOG-001) |
| SEC-06 | Upload checks on images (type and size) should be reviewed in `storage`. | Phase 9 |

## Rules for all new work

- Never trust prices, totals, tax or payment results from a client.
- A resource is reached only after checking ownership (customer) or scope (warehouse). Answer 404 for resources the caller may not see.
- Secrets come from environment variables only. Never log them or return them, and never put them in frontend bundles (`NEXT_PUBLIC_*` is public).
- Webhooks are verified (signature or secret) and idempotent.
