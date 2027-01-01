# Implementation status

Last updated: 2026-12-30. All changes are uncommitted in the working tree.

| Phase | Status |
|---|---|
| 0. Safety | **Done**, apart from the items marked unverified in [TEST-PLAN.md](TEST-PLAN.md) |
| 1. Foundations | **Done:** migrations (NFR-DB-001), GST-inclusive pricing (B2), category attributes, filters, SKU generator, per-SKU MRP, barcode and weight, and business verticals (FR-BIZ-001). Admin screens are not yet browser-tested. |
| 2. Landing pages and merchandising | **Done:** collections (manual and automatic), storefront pages for home, each vertical and campaigns, built from 10 predefined section layouts, with preview links and publishing. Type-checked and live-checked, not browser-tested. |
| 3. Pricing and tax foundations | **Done:** central pricing quote, promotions and coupons, GST registrations, HSN master, verified and versioned tax rules with audit, CGST/SGST/UTGST/IGST and cess, and order snapshots. **No tax rates are loaded:** they must come from official notifications, verified by a tax professional (B4). Until then lines use the provisional 18% and are marked as such. Not browser-tested. |
| 4–9 | Not started |

Owner decisions (2026-12-30): **B1** yes, versioned migrations. **B2** listed prices are GST-inclusive: the customer pays the listed price, discounts come off first, and GST is worked out backwards (18% provisional until HSN data, B4; shipping is not in the breakdown). **B3** business verticals are mandatory, built as a lightweight module on the existing root categories.

## Migrations: what changed

- `apps/api/src/database/db-options.ts` (**new**): shared connection and migration settings, `synchronize: false`.
- `apps/api/src/database/data-source.ts` (**new**): DataSource for the TypeORM CLI.
- `apps/api/src/database/migrations/` (**new**): `1798000000000-Baseline.ts`, `1798630485376-DropLeftoverSearchIndexes.ts`.
- `apps/api/src/config/typeorm.config.ts`: uses the migration settings; `DB_SYNC` ignored.
- `apps/api/src/modules/health/migration-status.ts` (**new**): pending check for readiness, start-up and seeds, plus its spec.
- `seed.ts`, `seed-real-products.ts`, `seed-warehouses.ts`: no `synchronize`; they stop if migrations are pending.
- `migrate-split-accounts.ts`: no longer syncs; it prints the plan and asks for a migration.
- `apps/api/package.json`: `migration:show`, `migration:run`, `migration:revert`, `migration:generate`, `migration:create`.
- Database: `typeorm_migrations` table added; two leftover indexes dropped. Backup taken first: `clickcart-db-backups/atelier_ecom-2026-12-30T11-35-20-before-first-migrations`.

## Phase 0: what changed

**API (`apps/api/src`)**
- `modules/payments/payment-gateway.interface.ts`: gateway `mode` (`live`, `sandbox`, `unavailable`); `verifyPayment` takes the expected reference.
- `modules/payments/razorpay.gateway.ts`: sandbox only with `PAYMENTS_SANDBOX=true` outside production; verification bound to the order, constant-time.
- `modules/orders/orders.service.ts`: refuse checkout when payments are unavailable; owner-only, idempotent verification with a row lock; public tracking without personal data; `findOrderForCustomer`; admin transition rules; crypto order numbers.
- `modules/orders/orders.controller.ts`: verification needs a customer token; new `GET /orders/my/:orderNumber`.
- `modules/orders/order-transitions.ts`: **new**, the transition rules.
- `modules/orders/unpaid-order-expiry.service.ts`: **new**, the expiry job. Registered in `orders.module.ts`.
- `modules/customer/customer.service.ts`: gift-card self-issue disabled.
- `modules/health/*`: **new**. Registered in `app.module.ts`.
- Tests: `payments/payment-gateway.registry.spec.ts` (rewritten), `orders/order-transitions.spec.ts` and `orders/payment-safety.spec.ts` (new).
- `.env.example`: `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `PAYMENTS_SANDBOX`, `ORDER_PAYMENT_TTL_MINUTES`.

**Storefront (`apps/web/src`)**
- `lib/razorpay.ts`: **new**. Loads and opens Razorpay Checkout.
- `app/checkout/page.tsx`: real payment when live; test payment when sandbox; "Pay" again after dismissing without placing a second order.
- `components/storefront/OrderTrackingClient.tsx`: full details for the signed-in owner, delivery area only for others.
- `components/profile/ProfilePaymentsAndGiftsTab.tsx`: the free gift-card form is replaced by a "coming soon" note.
- `lib/api-client.ts`, `lib/types.ts`: `fetchMyOrder`, `PublicOrderTracking`, token on `verifyOrderPayment`; `issueCustomerGiftCard` removed.

**Admin (`apps/admin/src`)**
- `app/orders/page.tsx`: a refused status change shows the API's reason and keeps the real status. It used to pretend the change had worked.

**Database:** no changes.

## Known limits after Phase 0

- Flat 18% GST is still added on top of prices (C8). Waiting on decisions B2 and B4.
- No invoices, returns or refunds (C7, C9).
- No Razorpay webhook. Payments are recorded only through the browser callback.
- No rate limiting on login (SEC-01).
- Orders that expire and are then paid need a manual refund in the Razorpay dashboard. They are flagged in order history and in the API log.

## Phase 1: what changed

- **GST-inclusive checkout** (`modules/taxation`): no tax added on top. Each line stores its discount, GST and rate. Old orders keep `prices_include_tax = false` and show "GST was added".
- **Attributes** (`products/catalogue-rules.ts`): new kind "measurement" (number plus unit). New flags: `filterable` and `active` (retire without losing values). Saving refuses to remove an attribute or a choice that products still use.
- **Filters** (`products/catalogue-filters.ts`): on product attributes and on variant options. Every key and value is a query parameter, and only filterable attributes of the listing are accepted.
- **SKUs**: generator preview, which creates nothing. Per-SKU MRP, barcode and weight. One SKU per combination. A saved SKU is never deleted from the editor: untick Active. If it has stock history or orders, the API deactivates it instead of deleting it.
- **Business verticals** (`modules/business`): `BusinessSettingsService` is the single check, cached for 30 s and cleared on save. Switching a vertical off hides its categories, products, filters, banners, cart and wishlist items, buy-again and recently-viewed entries. It blocks checkout and new products. Nothing is deleted, and turning it back on restores everything. Existing products in a switched-off vertical can still be edited or archived, but not moved into a switched-off vertical.
- **Fixed on the way:** the public product page now refuses archived products. Adding to the cart checks the product status. A subcategory with an empty attribute list uses its category's list everywhere.

## Known limits after Phase 1

- Admin and storefront screens are type-checked, not browser-tested.
- The admin products list shows products of switched-off verticals without a marker.

## Phase 2: what changed

- **Collections** (`modules/merchandising`): manual (picked and ordered) or automatic (category, subcategory, brand, price range, new within N days, discounted only, attributes, sort). Optional verticals, image and display dates. Draft or published.
- **Storefront pages**: home, one page per vertical, and campaigns. Each page is an ordered list of sections in one of 10 layouts: hero slider, full banner, promo cards, category tiles, collection cards, product grid, product carousel, brand spotlight, campaign showcase. Admins pick content; there is no free HTML, CSS or JSON.
- **Rendering** happens in the API: every section arrives resolved, and anything empty, expired, off or pointing at something missing is left out.
- **Preview**: signed 30-minute links show drafts and future dates in the real storefront, with a preview bar.
- **Storefront**: `/fashion`, `/electronics`, `/beauty`, `/home-decor`, `/books`, `/campaigns/[slug]`, `/collections/[slug]`. The header and footer link to the vertical pages. The homepage uses the configured home page once it is published, and the original homepage until then.

## Known limits after Phase 2

- The seeded home page is a draft, so the original homepage still shows until someone publishes it.
- No personalisation (kept separate, per §9).
- Admin and storefront screens are type-checked, not browser-tested.
- Hero slider banners are still managed on their own screen; a hero slider section can use them.

## Phase 3: what changed

- **Pricing** (`modules/promotions/pricing.service.ts`): one server calculation for the cart, the checkout review and the order. Checkout sends the total it showed; if the server total differs, the order is refused (409) and the new total shown.
- **Promotions:** automatic offers and coupons; percentage, fixed or free shipping; scoped to everything, categories (including subcategories), brands or products; dates, minimum order, maximum discount, total and per-customer limits; deterministic stacking (BR-PRM-001 to 007). Admin > Promotions.
- **GST:** registrations per state, with a GSTIN check-character test; warehouses linked to the registration of their state; HSN master; rules by HSN with price bands, dates, cess, priority, notification and verifier. Only verified rules are used. Admin > GST & Tax, which has a Readiness tab listing what is still provisional.
- **Snapshots:** each order line stores MRP, offer, coupon share, HSN, rule, supplier GSTIN and state, place of supply, taxable value and every tax component. Each order stores its coupon, shipping waived and the promotions applied.
- **Storefront:** the cart and checkout show offers, a coupon field and server totals. Checkout picks the state from the GST list. The product page shows live offers at the price the cart charges. Order details show the coupon and any shipping waived. Card discount percentages now round down.

## Known limits after Phase 3

- Update 2026-12-31: on the owner's instruction (no tax professional review) the Bihar registration, 21 HSN codes and 25 rules were entered and 149 products mapped. See BUSINESS-RULES "Rates entered on the owner's instruction". Still open: no warehouse in Bihar, so the CGST, SGST and IGST split is unknown; 11 active products have no HSN (10 sarees, 1 face wash); clothing priced ₹2,625.01–₹2,950 falls between bands.
- Scheduled price changes are not separate: use a dated automatic offer.
- SKU HSN overrides work in the API, but the product editor has only the product-level field.
- Shipping stays outside the GST breakdown.
- No GSTIN look-up, e-invoicing, IRN or e-way bill integration. Nothing claims to have one.
- Placing an order with a coupon has not been run end to end. The admin and storefront screens are not browser-tested.

## Phase 4: what changed (2026-12-31)

- **Warehouse calendar:** hours, working days, order cut-off, preparation days, holidays, capacity (informational) and logistics provider codes; a preview of when an order placed now starts and is ready. State code kept for GST; a linked warehouse cannot change state.
- **Stock buckets:** damaged, quarantined and in transit alongside on hand and reserved. Courier returns go to quarantine for inspection. WMS "Condition" action: mark damaged, hold for inspection, inspect, write off.
- **One stock service, one ledger:** every change is a guarded update with one movement carrying every bucket's change. An opening balance was backfilled so each stock row now equals its movements; admin can run a read-only reconciliation.
- **Idempotency:** manual stock operations and transfer steps accept an Idempotency-Key and are applied once.
- **Transfers:** request, approve (stock held), dispatch with document numbers, partial receipts with damaged units, close with shortage; admin pages and WMS dispatch / receive.

## Known limits after Phase 4

- Transfer tax: the system classifies the GST position and records the documents, but does not create invoices, challans or e-way bills, value goods, or charge tax on transfers. A tax professional must confirm the treatment (brief §24). No warehouse has a GST registration linked yet, so every transfer is "not determined" and needs the confirmation.
- The calendar is not yet used for delivery estimates or allocation (Phase 5). Daily capacity is not enforced.
- No separation of duties on approval. No stock-take (full count) workflow beyond per-SKU cycle counts.
- The dev API (`npm run start:dev`) stopped responding after the Phase 4 files were added and did not rebuild; it needs a restart. Live endpoints and screens are therefore not checked yet.

## Owner GST model and bulk import (2026-12-31, commit 27105a5)

- GST: per-product HSN/SAC (text) and GST slab (0, 5, 12, 18, 28%), worked backwards after discounts. Category and price-band rules are no longer used. The GST & Tax page shows Readiness and Registrations only; the HSN and Rules tabs are hidden and their data kept.
- Registration 10KAKPK7555Q1ZX completed from the certificate. New warehouse GOP-01 (Gopalganj) is linked to it.
- Bulk import: Excel, CSV and PDF, with a review table, per-row errors and drafts for incomplete products. Stock goes into a chosen warehouse.
- Fixed on the way: editing a GST registration in admin sent fields the API rejects, so every edit failed.

### Known limits

- GOP-01 has no stock yet, so no order is routed to it. DEL-01, BOM-01 and BLR-01 have no GST registration, so their lines keep the total but not the components.
- 14 active products have no slab and use the provisional 18%: 10 sarees and the Cetaphil face wash (no HSN code), plus Levi's 511, Raymond Ethnix trousers and the Soch kurta (price-band gap).
- The slabs follow the owner's list and were not checked against the current notifications (see BR-TAX-014).
- PDF import reads the text layer only. Scanned invoices need OCR, which is not built. Supplier invoice prices are usually cost before GST, and the page says so.
- Imported products have no photos and default shipping sizes (500 g, 20 × 15 × 5 cm).

## Phase 5: logistics and delivery estimates (2026-12-31, commit fc43f1b)

- Courier interface (`fulfillment/logistics/logistics-provider.interface.ts`): serviceability, rates, estimate, create, cancel and track a shipment, test connection, and a list of what each provider can do.
- Manual mode is the only provider (`MANUAL`). It answers serviceability, rates and estimates from the admin rate card. It never books a shipment or makes up an AWB: create returns "manual action required".
- Admin **Logistics & Couriers** page: default and fallback provider, pickup days, courier delivery days, buffer days, rate card per zone, unserviceable PIN prefixes, courier list. Each save raises the rules version, and cached answers from an older version are not reused.
- Admin **Orders**: each parcel has a courier panel. Pick the courier, type the AWB from the courier receipt, add a tracking link, then record picked up, in transit, out for delivery, delivered or RTO. The order status follows the parcels.
- A parcel cannot be shown as with the courier (order SHIPPED or later, or parcel PICKED_UP or later) without a real AWB. This applies to admin, WMS dispatch and the webhook. Every AWB records who typed it and when (`awb_source = MANUAL_ENTRY`).
- Delivery estimates (`fulfillment/delivery-estimator.ts`) use the warehouse calendar: order time in IST, cut-off, working days, warehouse holidays, the larger of warehouse and product preparation, pickup days, courier transit on courier days, and the buffer. Each parcel stores dispatch date, delivery window, source, provider, rule reference and when it was worked out.
- Storefront: product page, cart, checkout and order tracking (which is also the order confirmation page) say "Estimated" and show the dispatch date and the delivery window.
- Provider accounts: credentials are encrypted (AES-256-GCM) with `LOGISTICS_CREDENTIALS_KEY` and only a masked value is ever returned. Storefront and WMS never see them.

### Known limits

- No courier API is built. Booking, labels, pickup requests and tracking come from the courier's own portal and are typed in.
- `LOGISTICS_CREDENTIALS_KEY` is not set, so no provider credentials can be saved yet. There is no API provider to save them for anyway.
- Only warehouse holidays are counted. National and courier holidays are not, unless they are added as warehouse holidays.
- Transit days come from the admin rate card (zone by PIN prefix), not from the courier.
- GOP-01 has no stock, so no order is routed from it until stock is moved in.
- The webhook is the existing shared-secret one, with forward-only events. No new retry queue.
- Admin order status "Shipped" now needs an AWB on every parcel.
- The Logistics page and the courier panel compile and load, but were not used in a browser.

## Phase 6: checkout and payments (2026-12-31, committed 30a507a)

- **PAYMENT_PENDING order status.** Checkout now creates the order as PAYMENT_PENDING with its stock reserved. It becomes ORDER_PLACED only when the payment is confirmed. An admin can cancel a waiting order but cannot move it forward. Sales figures and reports leave these orders out. The confirmation email is sent when the payment is confirmed, not at checkout.
- **Razorpay webhook** (`POST /api/v1/payments/razorpay/webhook`). The signature is checked over the exact body. Each event is applied once, keyed by `X-Razorpay-Event-Id` (or by a hash of the body if that header is missing).
  - payment.captured and order.paid confirm the order.
  - payment.failed marks the attempt failed.
  - refund.processed records the refund, and marks the order REFUNDED once it is refunded in full.
  - A wrong amount or currency flags the order and does not mark it paid.
  - Money arriving after the order expired leaves it cancelled and flags it "refund due".
  - Processing errors answer 5xx, so Razorpay retries.
- **One confirmation path.** The browser callback and the webhook use the same code and lock the same order row, so whichever arrives second changes nothing.
- **Checkout idempotency.** `Idempotency-Key` on `POST /orders/checkout`, per customer. The same key with the same request returns the first order and its payment; with a different request it gets 422. The storefront sends a key with each checkout attempt.
- **Payment events log** (`payment_events`). Every webhook and checkout confirmation is recorded, with what it did. It keeps only ids, amount, currency and a hash of the body; no customer contact or card details.
- **Payment reconciliation.** Admin > Payments & Reconciliation (`GET /admin/payments/reconciliation`) lists:
  - refunds due, wrong amounts and unmatched webhooks;
  - orders moving forward without payment;
  - unpaid orders the expiry job missed.

  With live keys it also compares each order with Razorpay's payments for it. It only reports and never changes an order.
- **Local test sender.** `npm run webhook:test -- --order <number>` sends a signed sample event to the local API.

### Known limits

- **Signed events have not been tried over HTTP.** `RAZORPAY_WEBHOOK_SECRET` is not set in this environment, so the route currently answers 503. The full signed flow was tested inside the API code against the real database. After adding the secret, restart the API.
- **No live Razorpay keys.** The comparison with Razorpay (`orders.fetchPayments`) is written against the Razorpay SDK 2.9.8 types but has not been called. There is also no public HTTPS address, so Razorpay cannot reach the webhook yet.
- **Refunds cannot be issued from Admin.** "Refund due" is a flag to act on in the Razorpay dashboard; issuing refunds comes in Phase 8. A partial refund is only noted on the order.
- **Idempotency keys never expire.** A customer's key cannot be reused. The storefront makes a new one for each attempt.
- **No rate limit on the webhook route.** It accepts at most 256 KB, and unsigned requests are refused without being recorded.
- **Screens not tried in a browser.** The Payments page, the Orders badges and the storefront payment-pending messages compile and load, but nobody has used them.


## Business registration, sign-in and password reset (2027-01-01, committed 96f6316)

- **Login page redesigned** (split layout, responsive). "Get started / Register your business" shows only while no business is registered.
- **Forgot password** on the login page: email, 6-digit code, new password. Admin panel only.
- **`/onboarding`**, 4 steps with progress: administrator (email verified by code, mobile, password), business details (username suggested and checked live, optional GSTIN checked against the state), categories (the existing verticals), review with Edit links. Redirects to sign-in.
- **Single tenant.** Registration closes for good once done (409 from the API, closed page in the UI). This installation was backfilled as registered, so onboarding is already closed here.
- **Profile.** Email change by code; mobile stored as +91; password change keeps the current tab signed in and ends other sessions. Same for WMS password change.
- **Business Settings** gains a business details form (`GET/PUT /admin/business-profile`).
- **Email** through Resend (`RESEND_API_KEY`, `MAIL_FROM`). Without a key, outside production, codes are written to the API log.

### Known limits

- **Resend test sender.** With `MAIL_FROM=onboarding@resend.dev`, Resend delivers only to the Resend account owner's address. A verified sending domain is needed for anyone else. No real email was sent during the tests.
- **WhatsApp OTP** is not built.
- **Rate limits are in memory**, per API process; they reset on restart and are not shared between processes.
- **WMS has no self-service forgot password.**
- **Screens not tried in a browser.** They compile and return HTTP 200.

## Phase 7: GST tax invoices (2027-01-01, committed d1223e3)

- **One tax invoice per parcel, issued at dispatch** inside the same transaction as the stock commit. This covers every dispatch path: admin order status, WMS dispatch and courier events. Issuing is idempotent per parcel. Parcels dispatched before Phase 7 have no invoice.
- **Numbering.** `KE/26-27/00001`, gap-free per financial year (counter row locked in the dispatch transaction), restarting every 1 April (IST). The prefix is locked once an invoice exists in the year. The credit-note series `KE/CN/26-27/001` is defined for Phase 8.
- **Seller.** The trade name "Khushbu Enterprises" is printed (the legal name is kept in the snapshot and used in the e-invoice JSON). The GSTIN and address come from the dispatching warehouse's registration. The email, phone and website come from Business details.
- **Tax.** The place of supply is the delivery state: CGST + SGST/UTGST inside Bihar, IGST elsewhere. The rate is the product's slab at invoicing, else the order line's slab, else a provisional 18% with a warning (the owner's decision: a missing slab does not block dispatch). Shipping is a composite supply at the rate and HSN of the parcel's highest-value item (CGST Act s.8(a); to be confirmed by a CA). The invoice total equals what the customer paid.
- **Option A.** Only warehouses with an active GST registration can dispatch (today only GOP-01). Dispatch from DEL-01, BOM-01 and BLR-01 is refused with a message, and their stock is not offered: storefront stock, the in-stock filter, the cart check and checkout reservation count dispatchable warehouses only. **The storefront shows everything out of stock until stock is transferred to GOP-01.**
- **B2B.** Optional "I need a GST invoice for my business" at checkout (GSTIN checksum checked, registered name required). The invoice's bill-to carries both.
- **e-Invoicing (manual).** A Business Settings switch. When it is on, B2B invoices are marked "IRN pending". Admin > Invoices downloads INV-01 v1.1 JSON with a list of problems. The admin uploads it on the IRP portal and pastes the response back. IRN, acknowledgement and signed QR are validated and stored, and the PDF prints the IRN and QR.
- **PDF** (A4, pdfkit). Layout: header; Bill to / Ship to; HSN-wise lines with CGST/SGST or IGST columns; amount in words; IRN block; the uploaded signature or "Computer-generated invoice; no signature required."; footer with "Subject to Gopalganj jurisdiction." and "E. & O.E.".
- **Screens.**
  - Admin: **Invoices (GST)** (filters, totals, view/download, e-invoice JSON, enter IRN); Business Settings **Invoice settings** (prefix, jurisdiction, footer, e-invoicing, signature upload/preview/remove); invoice link per parcel on Orders; "Cannot dispatch" on Warehouses.
  - Web: B2B fields at checkout; invoice download per package on the order page.
  - WMS: "Print tax invoice" after dispatch.

### Known limits

- **No IRP or GSP connection.** e-Invoicing is JSON download and manual IRN entry only. The JSON has not been validated against the live IRP. IRN cancellation (24 hours, on the portal) is not recorded here.
- **Contacts on the invoice** currently are the administrator's own email and mobile, backfilled at registration. Set business support contacts in Business Settings.
- **Corrections need credit notes** (Phase 8). This includes invoices issued at the provisional 18%.
- **Buyer GSTIN state vs delivery state.** Only a delivery address is collected. When the GSTIN's state differs, the e-invoice JSON reports it as a problem.
- **The signature is not snapshotted.** A reprint uses the current image.
- **Not reviewed by a tax professional** (shipping rate, provisional rate, layout, e-invoice mapping). **Screens not tried in a browser.**

## Phase 8: returns, refunds, credit notes, Cash on Delivery (2027-01-01, not committed)

- **Policy per product.** Return window (default 7 days after delivery), Returnable and Replaceable switches, and Allow Cash on Delivery (default off) in the product editor. All 240 products were set to 7 days, returnable, replaceable, COD off (old values kept).
- **Customer.** On the order page, per delivered package: return for refund or replacement, reason, quantity, note; status of each request with the pickup AWB; refunds with their credit note; cancel before pickup. The product page states the policy.
- **Admin.** New **Returns & Refunds** page: approve or reject, record the courier pickup, check the goods (sellable, damaged, rejected), retry a replacement or refund instead; refunds tab to send Razorpay refunds, resolve an unanswered one, pay COD refunds by bank transfer (bank details shown, UTR recorded) or withdraw. On Orders: raise a return for the customer (with a reason outside the policy), record COD cash, refund a cancelled paid order, free-replacement parcels labelled. Invoices page gains a **Credit notes** tab (PDF, e-invoice JSON type CRN, IRN).
- **WMS.** New **Returns** page: receive and check returns for this warehouse.
- **Cash on Delivery.** Offered at checkout only when every product allows it and the courier zone collects cash. COD orders are placed at once, never expire as unpaid, can be picked, packed and dispatched, and become paid when the admin records the courier's remittance. COD refunds go to the customer's bank account (name must match the account name; number encrypted).
- **Refunds.** Always sent by an admin. Razorpay refunds use the Razorpay refund API (live keys only) and webhooks update them. An unanswered call stays "sending" so it is never paid twice. Cancelling a paid online order creates its refund.
- **Credit notes.** Issued at inspection against the parcel's invoice, gap-free `KE/CN/26-27/001`, same PDF layout titled Credit Note, e-invoice JSON as CRN.

### Known limits

- **Razorpay refunds not tried against live Razorpay** (no live keys here). Only the sandbox path was run.
- **Bank accounts are not verified** with the bank (no penny-drop). The admin checks before paying.
- **`CUSTOMER_DATA_KEY`** must be set (a dev key was added to `apps/api/.env`); production needs its own secret key, and losing it makes saved accounts unreadable.
- **No emails** for return or refund status (the order history shows them).
- **Pickups are manual**; no courier reverse-pickup API.
- **Tax treatment to confirm with a CA:** replacement parcels without a new invoice, the shipping credit rule, credit notes across financial years.
- **Screens not tried in a browser.**
