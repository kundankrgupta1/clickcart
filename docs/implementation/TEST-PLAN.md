# Test plan

Levels:
- **Unit:** jest, in-memory fakes, no database.
- **Integration:** real PostgreSQL. None exist yet; they need a disposable test database (see the note at the end).
- **E2E:** storefront, admin and WMS against a running API. None exist yet.
- **Live check:** a manual or scripted call against the running dev API that writes no data.

Run the unit tests with `cd apps/api && npx jest`. On low-memory machines, set `NODE_OPTIONS=--max-old-space-size=1536`.

## Current results (2026-12-30)

14 suites, **138 tests, all passing** (23 before Phase 0, 46 after migrations, 80 after Phase 1, 92 after Phase 2, 126 after Phase 3).

| Suite | Tests | Covers |
|---|---|---|
| `products/products.service.spec.ts` | existing | product service |
| `fulfillment/fulfillment.spec.ts` | existing | shipment planner, stock service |
| `payments/payment-gateway.registry.spec.ts` | 8 | Gateway modes: unavailable without keys; never sandbox in production; sandbox only with an explicit confirmation for the same order. Live mode: valid signature; a signature from another order rejected; bad or short signature and missing fields rejected; sandbox flag rejected. |
| `orders/order-transitions.spec.ts` | 6 | Forward and skip moves; same status; backward rejected; final statuses; cancel before dispatch only; unpaid orders cannot be fulfilled. |
| `health/migration-status.spec.ts` | 4 | Pending list; all applied; no migrations table yet; wrong path reported instead of looking applied. |
| `taxation/gst-inclusive.spec.ts` | 10 | Inclusive GST back-calculation; discount allocated before tax (largest remainder); totals add up to what is paid; zero and rounding cases. |
| `products/catalogue-rules.spec.ts` | 18 | Attribute definitions (keys, duplicates, choices, units, variant options); filterable defaults; specification values; variants (duplicate SKU, combination in any key order, bad values, prices, MRP, barcodes); effective MRP; combination generator (cartesian product, existing marked, unique SKUs, 200 limit); filter parser; listing attributes. |
| `business/business-settings.spec.ts` | 6 | Vertical mapping; all on by default; a switched-off vertical hides products (404) and blocks catalogue management; save order, who and when; first onboarding time kept; empty or unknown choice refused with nothing saved. |
| `merchandising/merchandising.spec.ts` | 12 | Live only when published and inside its dates; web addresses from names; a preview link opens only its own page and only for 30 minutes; tampered or missing tokens refused; automatic rules keep known conditions and refuse impossible price ranges; each layout keeps only its own settings and asks for what it needs; banner destinations checked; banners with a missing or empty destination dropped, and the section with them; sponsored sections carry the sponsor name; no product section without products, no brand spotlight without a brand. |
| `taxation/gst-engine.spec.ts` | 20 | GSTIN shape and check character (independent check); state names and aliases; UTGST only where there is no legislature; inclusive back-calculation; exclusive; odd paisa; cess; nil-rated, exempt and non-GST; price band on both bases and at the boundary; verified and dated rules only; priority and ties; conflicts; rule field checks; a full line (CGST and SGST, IGST, provisional reasons, unknown components); Indian dates. |
| `promotions/promotion-engine.spec.ts` | 14 | One automatic offer per item; priority ties; draft, paused, future, expired and used-up offers ignored; fixed per unit; shared maximum; ₹1 floor; scope by product, category, subcategory and brand; coupon in any letter case; no stacking unless combinable; reasons a coupon is refused; excess moved to other items; capped percentage; free shipping once; rounded-down percentages; settings checks. |
| `orders/payment-safety.spec.ts` | 6 | verifyPayment: other customer gets 404 and nothing changes; failed check passes the order reference and leaves PENDING; PAID once, repeat is a no-op. Expiry: an old unpaid order is cancelled, stock released, history written; recent and paid orders untouched; TTL 0 turns it off. |

Live checks run on 2026-12-30 against the dev API (no data written):

| Check | Result |
|---|---|
| `POST /orders/ORD-X/verify-payment` without token | 401 |
| `GET /orders/my/ORD-X` without token | 401 |
| `POST /customer/gift-cards/issue` without token | 401 (the 403 path is unit-level only: no test customer was created) |
| Public tracking of a real order | No email, phone or street address in the response |
| Admin: DELIVERED → ORDER_PLACED | 400; order still DELIVERED |
| `/health`, `/health/ready` | 200, database up |

Live checks on 2026-12-30 for Phase 1 and verticals:

| Check | Result |
|---|---|
| `GET /products/filters?category=clothing` | Size, colour, fit and other list attributes, with only the values in use |
| `GET /products?category=clothing&filters={"fit":["Slim"]}`, `{"size":["M"]}`, size plus colour | Lists narrow as expected |
| `filters={"fabric":[...]}` (free-text attribute) | 400 "not a filter for this listing" |
| `filters=bad` | 400 |
| `POST /admin/products/variant-combinations`, `GET /admin/categories`, `GET /admin/business-settings` without token | 401 |
| In-use check of the attribute editor (read-only SQL) | 40 clothing products use size, 20 use M |
| Books switched off directly in `business_settings` for about 1 minute, then restored | Categories, verticals, listing (140 of 160), category page, product page, filters (404), suggestions and add-to-cart (404) all hide Books |
| Database diff against the pre-verticals backup | Only the new `business_settings` row and the migration record |

**Not yet verified:**
- Admin screens in a browser: Category Attributes, Generate variants, Business Settings, onboarding. These are type-checked only, because signing in to admin needs the owner.
- The storefront filter sidebar in a browser.
- Razorpay Checkout in the browser with real test keys. That needs Razorpay test-mode keys; the code path is type-checked only.
- The expiry job releasing real stock in PostgreSQL. Unit-tested with fakes only.

## Mandatory scenarios (master §33): coverage

| # | Scenario | Status |
|---|---|---|
| 10 | Warehouse-specific stock | Unit (existing fulfilment spec) |
| 12 | Expired reservation release | Unit (fakes) |
| 13, 14, 15 | Nearest warehouse without stock, alternative warehouse, split fulfilment | Unit (existing fulfilment spec) |
| 27 | Invalid payment verification | Unit |
| 29 | Unauthorised warehouse access | Not tested. The guard exists. |
| 30 | Invalid order status transition | Unit and live check |
| 1–9, 11, 16–26, 28, 31–35 | | Not started; built with their phases |

## Needed before integration tests

A disposable PostgreSQL database for tests (for example, the `docker-compose.yml` Postgres service with a `clickcart_test` database) and a test data-source that runs migrations, never `synchronize`, against it. This arrives with migrations in Phase 1.

## Phase 2 live checks (2026-12-30, dev API, no data written)

| Check | Result |
|---|---|
| `/storefront/pages/fashion` | 200: tiles (5), New arrivals (12), Top rated (12), Under ₹999 (1). No Best sellers: no fashion sales yet. Only clothing products. |
| `/storefront/pages/electronics` | 200, with a Best sellers grid from the one real paid order |
| Draft home page, unknown page, missing campaign | 404 |
| Forged preview token on the draft home page | 404 |
| `/collections/new-arrivals`; unknown collection | 200; 404 |
| Admin collections, pages and options without a token | 401 |
| Admin and storefront screens | Type-checked only. Not browser-tested. |

## Phase 3 checks (2026-12-31)

**Database integration run** (the scratchpad script `p3/pricing-integration.ts`, kept outside the repo). It runs inside one transaction that is always rolled back. It uses the real warehouse BOM-01 and a real SKU, plus test rows for a registration, HSN code, verified rule, automatic offer and coupon. 14 of 14 checks passed:
- the automatic offer and a combinable coupon applied, and the net price is right;
- the verified 12% rule was used;
- the same state gave CGST plus SGST, and another state gave IGST only;
- an unknown state kept the total but left the components unknown;
- taxable value plus tax equals the net price;
- the GSTIN was recorded;
- a used-up coupon was refused, and a paused offer was ignored;
- no HSN code gave the provisional rate with reason NO_HSN;
- after the run, nothing was left in the database.

**Live checks** against the dev API:

| Check | Result |
|---|---|
| `POST /orders/quote`, unknown coupon | 200, coupon REJECTED "This coupon code is not valid." |
| `POST /orders/quote` with PIN 110001 | 200. GST of ₹30,493.22 included in ₹1,99,900 (provisional 18%), deliverable. |
| `GET /promotions/product/:slug` | 200 with no offers. Unknown product: 404. |
| `GET /tax/states`, readiness | 200, 200 |
| Admin tax, rules and promotions without a token | 401 |
| `migration:generate` after the migration | Only the known noise |

**Not tested:**
- Placing a real order with a coupon. That needs a signed-in customer and a payment. The same pricing code is covered by the integration run, but the order-writing part (snapshot columns, redemption rows, 409 on a changed total) has not been run.
- The admin and storefront screens. They are type-checked only, not browser-tested.

## Phase 4 checks (2026-12-31)

- Unit: `warehouse-calendar.spec.ts` (6: Indian date across UTC midnight, cut-off, weekends, holidays, preparation days, validation) and `transfer-rules.spec.ts` (6: workflow, GST treatment, document rules, outstanding units, request hashing).
- Integration (`scratchpad/p4/phase4-integration.ts`, real database, one transaction rolled back, each service transaction a savepoint): **30 of 30 passed**. Covers create with idempotency (same key same body → same transfer; different body → 409), approve reserving once on retry, dispatch refused without the tax confirmation, cross-warehouse permission (403), partial dispatch releasing the rest, receipt with damaged units and a retried receipt applied once, over-receipt refused, close with shortage, event history, cancel releasing the reservation, over-reservation refused, damage / quarantine / inspection / write-off / courier return buckets, order reserve / ship / release on the rewritten primitives, and the reconciliation report balancing. Nothing was left behind.
- After the migrations: all 656 stock rows reconcile with the ledger; variant totals equal warehouse rows.
- Not tested: the live HTTP endpoints (the dev API did not restart after the change; see status), concurrent duplicate requests, and every screen (admin Warehouses, Stock transfers, WMS Inventory Condition, WMS Transfers) in a browser.

## GST slab and bulk import checks (2026-12-31)

All run on this machine; none needs a browser.

- Jest, whole API, one worker at a time: 15 suites, 155 tests, all pass. New: 6 slab tests in gst-engine.spec; 11 import-rules tests; a products.service test (ACTIVE needs a slab, DRAFT does not).
- Import integration (real database, one transaction rolled back): 13/13. It covers: validate saves nothing; a bad category and an existing SKU are skipped without blocking good rows; a complete row becomes ACTIVE and an incomplete one DRAFT; 12 units are received into GOP-01 with a product_import ledger row; a second import of the same rows creates nothing; GOP-01 → Bihar gives CGST 90 + SGST 90 on ₹1,180 and → Uttar Pradesh gives IGST 180; after a 10% discount ₹1,062 gives taxable 900 and tax 162; the stock ledger still reconciles.
- Phase 3 pricing integration, updated to the slab model: all pass (the slab is used, CGST/SGST or IGST, NO_GST_SLAB is provisional and flagged on the quote).
- Phase 4 integration: 30/30.
- Live read-only quotes through TaxService for GOP-01: Bihar CGST + SGST, Karnataka IGST, no slab gives PROVISIONAL / NO_GST_SLAB, DEL-01 gives NO_GST_REGISTRATION.
- Browser parsers in Node (real SheetJS 0.20.3 and pdf.js 4.10.38): 13/13. Covers an invoice PDF with headings and an Amount column, a price list without headings, a text-free PDF (refused), a sheet with the header on row 2 and a blank row, a sheet starting at row 3, and a CSV with a quoted comma.
- Dev servers: `/products/import` compiles (HTTP 200); the live API answers 401 on the import routes, so they are registered.
- **Not run:** the import page, editor and GST & Tax tabs in a browser; validate and commit over HTTP with an admin token; a real supplier invoice.

## Phase 5 checks (2026-12-31)

- Jest, whole API, one worker at a time: 16 suites, 169 tests, all pass. New: delivery-estimator spec (9: cut-off, holiday, larger preparation, pickup days, Sunday skip, buffer, same day, no date). The fulfilment spec has 40 tests, covering manual mode, fallback, settings checks and credential encryption.
- Phase 5 integration (real database, one transaction rolled back): 20/20. Patna 800001 is served from GOP-01 and gets an INTERNAL_RULES / MANUAL estimate with rate card v1 and dates that match the GOP-01 calendar. Also covered:
  - a holiday moves dispatch later;
  - a settings change raises the version and the old cache entry is not reused;
  - the buffer moves only the end of the window;
  - an unserviceable PIN is refused;
  - an unknown provider is refused (400);
  - saving a MANUAL account is refused;
  - an in-transit update without an AWB gives 400, and so does order SHIPPED without one;
  - a duplicate AWB gives 409;
  - a manual AWB records who typed it and when, and writes a timeline note;
  - a repeat status update is not applied;
  - the order rolls up to SHIPPED.
- Re-run after Phase 5: Phase 3 pricing integration (all pass), Phase 4 integration (30/30), import integration (13/13).
- Type checks: API, admin, web and WMS are all clean.
- Dev servers: `/logistics` and `/orders` (admin) and `/cart` (web) return HTTP 200. `/api/v1/admin/logistics` returns 401 without a token.
- **Not run:** the Logistics page and the courier panel in a browser; an order placed end to end through checkout from GOP-01 (it has no stock).

## Phase 6 checks (2026-12-31)

- **Jest.** Whole API, one worker at a time: 17 suites, 189 tests, all pass. New tests:
  - payment-webhook spec (18): signature, parsing without personal data, canonical hashing, captured/duplicate/order.paid/amount/late/failed/ignored/unknown order/refunds/bad signature/no secret, the body hash used as the event id, and the Razorpay comparison;
  - payment-safety spec: confirmation and a single email, payment after cancellation, expiry of PAYMENT_PENDING and older orders;
  - order-transitions spec: PAYMENT_PENDING rules.
- **Phase 6 integration: 32/32.** It runs against the real database, with real checkout through OrdersService, pricing and the GOP-01 route. Part 1 runs in one transaction that is rolled back. It checks:
  - checkout gives PAYMENT_PENDING, reserves stock and sends no email;
  - an admin cannot pack the order;
  - a signed webhook confirms it, and a redelivery is a duplicate;
  - the event row holds no payload;
  - the browser callback after the webhook does nothing;
  - the Idempotency-Key replays (same order, same payment, no second reservation), gives 422 for a different request and 400 for a malformed key;
  - a wrong amount is flagged;
  - expiry releases stock, and a payment after that gives LATE_PAYMENT;
  - an unknown order gives NO_ORDER, and a bad signature gives 400 with nothing recorded;
  - reconciliation reports the refund due and the unmatched event, says Razorpay was not checked, and changes nothing.

  Part 2 races two real connections on one key. The second request waits; it runs as new if the first rolls back and gets nothing if the first commits. Its test row is deleted afterwards.
- **Re-run after Phase 6.** Phase 5 (20/20), Phase 4 (30/30), Phase 3 pricing (all pass), import (13/13).
- **Type checks.** API, admin, web and WMS are all clean.
- **Dev servers.**
  - The webhook route answers (503: no secret set yet).
  - The admin payments routes answer 401 without a token, as does checkout.
  - `/payments` and `/orders` (admin) and `/checkout` (web) return HTTP 200.
- **Not run:**
  - a signed webhook over HTTP (needs `RAZORPAY_WEBHOOK_SECRET` and an API restart; then use `npm run webhook:test`);
  - a real Razorpay delivery or the live payments lookup;
  - the new screens in a browser.


## Business registration and sign-in (2027-01-01)

- **Unit.** verification spec (mobiles, passwords, usernames, business details, rate limiter, OTP issue/verify/expiry/attempts/cool-down/proofs) and onboarding spec (closed when registered, setup key, all problems at once). Full API suite: 211/211.
- **Integration** (`scratchpad/p8/onboarding-integration.ts`, one rolled-back transaction, emails stubbed): 49/49. Covers full registration, duplicate email and mobile, second registration refused, used verification refused, forgot/verify/reset, old sessions ended, reused reset token refused, warehouse accounts get no code, change password, profile mobile, email change. Confirms nothing was left behind.
- **HTTP** on the dev servers: setup status shows registered; email-otp 409; forgot-password generic 200; reset with a bad token 400; `/login`, `/onboarding`, `/profile`, `/business-settings` return 200.
- **Type checks.** API, admin and WMS clean.
- **Not run:** a real Resend delivery; the screens in a browser.

## Phase 7 invoices (2027-01-01)

- **Unit.** invoice-rules spec, 20 tests:
  - financial year and numbering, including the 16-character limit;
  - slab, provisional and composite shipping rates;
  - CGST/SGST versus IGST; amount in words; footer;
  - e-invoice JSON and its problems; IRP response parsing.

  Full API suite: 231/231.
- **Integration** (`scratchpad/p7/phase7-integration.ts`, one rolled-back transaction): 45/45. It covers:
  - only GOP-01 dispatchable; storefront and cart refuse non-GST stock;
  - checkout GSTIN checks;
  - a B2C Bihar invoice (KE series, CGST+SGST, total = paid, footer);
  - idempotent issue; no gap after a failed transaction;
  - a B2B Delhi invoice (IGST, IRN pending); e-invoice JSON; IRN recorded;
  - IRN refused on a B2C invoice, a second IRN, and a duplicate IRN;
  - provisional rate with a warning; DEL-01 dispatch blocked with the stock still reserved;
  - customer and WMS scoping; signature checks; PDFs render; prefix lock; list filters;
  - nothing left after rollback.
- **HTTP** on the dev servers:
  - new API routes return 401 without a token;
  - admin `/invoices`, `/business-settings`, `/orders` and `/warehouses` and web `/checkout` return 200;
  - storefront products report 0 stock (GOP-01 has none).
- **Type checks.** API, admin, web and WMS clean, apart from stale `.next` type files for removed admin pages.
- **Not run:**
  - the screens in a browser;
  - an upload to the real IRP;
  - printing on paper;
  - a review by a tax professional.

## Phase 8 returns, refunds, COD (2027-01-01)

- **Unit.** return-rules spec, 18 tests (window, eligibility, transitions, name match, IFSC and account checks, credit-note maths, rounding). Full API suite: 249/249.
- **Integration** (`scratchpad/p9/phase8-integration.ts`, one rolled-back transaction): 68/68. It covers:
  - backfilled product policy; COD refused for a non-COD product; quote reports COD;
  - COD order placed at once, confirmation email, not expired, dispatched and delivered unpaid, reconciliation flag, short remittance refused, remittance recorded once;
  - no return before delivery; customer scoping; not-returnable refused; quantity held by open returns;
  - approve, fake-looking AWB refused, pickup, no customer cancel after pickup, other warehouse refused, every unit counted;
  - stock: sellable and damaged buckets, quarantine clear;
  - credit note in the KE/CN series, amounts, tax split, no shipping for a partial return, PDF, customer scoping;
  - sandbox refund processed, order refunded total, return completed; sandbox refused in production;
  - replacement parcel (-R1, free, reserved, linked), no credit note, dispatched without an invoice, replacement line replace-only;
  - 7-day window, admin override with reason, all units rejected;
  - COD return: bank-transfer refund waits for bank details, full seller-fault refund includes shipping, name match, account and IFSC checks, encryption at rest, admin sees the account, UTR recorded, order REFUNDED;
  - cancellation refund, no duplicate, reconciliation lists it, none for unpaid orders, withdrawal;
  - customer cancel and admin reject; lists and WMS scoping; nothing left after rollback.
- **HTTP** on the dev servers: new API routes return 401 without a token; admin `/returns`, `/invoices`, `/orders`, `/products/new` and web `/checkout`, order and product pages return 200; the product page shows the new policy text.
- **Type checks.** API, admin, web and WMS clean, apart from stale `.next` type files for removed admin pages.
- **Not run:** the screens in a browser; a live Razorpay refund; a real courier pickup; a CA review.
