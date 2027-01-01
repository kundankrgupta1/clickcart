# Production readiness

**Verdict (2026-12-30): not ready for production.** The checklist below must be all "yes" before launch.

| Item | Ready? | Notes |
|---|---|---|
| Payments cannot be faked | Yes (Phase 0) | Razorpay live keys must be set; `PAYMENTS_SANDBOX` must be unset or false; `NODE_ENV=production`. |
| Payment webhook | **No** | Phase 6 |
| Stock released for abandoned checkouts | Yes (Phase 0) | `ORDER_PAYMENT_TTL_MINUTES` |
| Order status integrity | Yes (Phase 0) | |
| Customer data not exposed publicly | Yes (Phase 0) | |
| GST-correct tax and invoices | Partial (2027-01-01) | Invoices are issued per parcel at dispatch (Phase 7). Still needed: tax-professional sign-off (slabs, shipping rate, layout); slabs on the 14 products without one; GSTINs for DEL-01, BOM-01 and BLR-01 (until then only GOP-01 can sell); real support contacts in Business Settings. e-Invoicing is manual IRP upload only; credit notes are in Phase 8. |
| Returns, refunds, credit notes | Partial (2027-01-01) | Built (Phase 8). Still needed: a live Razorpay refund test, a production `CUSTOMER_DATA_KEY`, a CA review of credit notes and free replacements. COD bank accounts are not bank-verified. |
| Rate limiting on auth | Partial (2027-01-01) | Admin/WMS sign-in, password reset and registration are limited per IP and email, in memory per process. Storefront sign-in is not. A shared store (Redis) is needed with more than one API process. |
| Health checks | Yes (Phase 0) | Point the load balancer at `/api/v1/health/ready`. |
| Versioned migrations, no synchronize | Yes (2026-12-30) | Deploy step: back up, run `npm run migration:run`, then start the API (it refuses to start in production with pending migrations). |
| Backups and restore tested | Partial | JSON backups were taken by hand on 2026-12-25/26/28/30. No automated managed-database backup policy is documented. |
| Monitoring and error reporting | **No** | Phase 9 |

## Required production environment settings (names only)

`NODE_ENV=production`, `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` (and the webhook URL `/api/v1/payments/razorpay/webhook` registered in the Razorpay dashboard over HTTPS), `LOGISTICS_WEBHOOK_SECRET`, `LOGISTICS_CREDENTIALS_KEY` (32 bytes, base64 or hex; only needed once a courier API provider is added), `ORDER_PAYMENT_TTL_MINUTES` (optional, default 30), `RESEND_API_KEY` and `MAIL_FROM` (an address on a domain verified in Resend; without one, codes cannot be emailed and password reset does not work), `SETUP_TOKEN` (recommended until the business is registered), `CUSTOMER_DATA_KEY` (32 bytes, base64 or hex; encrypts refund bank account numbers; keep it backed up), plus the existing `DB_*`, JWT and storage settings from `apps/api/.env.example`.
