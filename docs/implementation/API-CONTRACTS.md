# API contracts

Conventions, unchanged from the existing API:
- Base path `/api/v1`.
- Responses are wrapped as `{ success, data, timestamp }`.
- Errors return `{ success: false, statusCode, message }`, where `message` is a string or a list.
- Customer routes use a customer JWT (`Authorization: Bearer`). Admin routes use an admin JWT plus `@CentralAdminOnly()`.
- OpenAPI is served by Swagger. Each new route has an `@ApiOperation`.

This file lists only routes added or changed since 2026-12-30. Everything else is unchanged.

## Phase 0 changes

### `POST /orders/:orderNumber/verify-payment` (changed: now requires a customer token)

| | |
|---|---|
| Auth | Customer JWT. The order must belong to the caller, or the response is **404** (not 403, so order numbers cannot be probed). |
| Body | `{ payload: { razorpayOrderId, razorpayPaymentId, razorpaySignature } }` from Razorpay Checkout. In sandbox mode only: `{ payload: { sandboxVerified: 'true', razorpayOrderId } }`. |
| 200 | The full customer order view; `paymentStatus` is `PAID`. Repeating the call after success returns 200 and changes nothing. |
| 400 | The signature is invalid or belongs to another order. **The order is not changed.** |
| 401 | No or invalid token. |
| 409 | The order was refunded; or the payment arrived after the order expired. In that case the payment is recorded as PAID, the order stays CANCELLED, and a "refund required" history entry is written. |

### `POST /orders/checkout` (behaviour change)

Returns **503** before reserving any stock when payments are unavailable: no Razorpay keys, and the sandbox is not enabled. `paymentIntent.mode` is `live` or `sandbox`. In `live` mode, `clientPayload` holds `keyId`, `razorpayOrderId`, `amount` (paise) and `currency` for Razorpay Checkout.

### `GET /orders/track/:orderNumber` (changed: public view reduced)

No auth. It returns `orderNumber`, `status`, `paymentProvider`, `paymentStatus`, `courierName`, `trackingNumber`, `estimatedDeliveryAt`, `createdAt`, `updatedAt` and `deliveryArea { city, stateProvince }`.

The lists:
- `items[]`: id, shipmentId, productId, productTitle, sku, variantAttributes, quantity.
- `statusHistory[]`: id, status, note, location, createdAt.
- `shipments[]`: number, status, courier, AWB, tracking URL, estimates, dispatchedAt, tracking events, warehouse city and state.

It does **not** return the customer's name, email or phone, the street address or postal code, any prices, the payment reference or the user id.

### `GET /orders/my/:orderNumber` (new)

Customer JWT. Returns the full order (address, amounts, items with prices) to its owner; **404** for anyone else.

### `PATCH /admin/orders/:id/status` (changed: transition rules)

Same body as before. Returns **400** with a readable `message` when the move is not allowed. The rules are in [BUSINESS-RULES.md](BUSINESS-RULES.md) (BR-ORD).

### `POST /customer/gift-cards/issue` (changed: disabled)

Always returns **403**: "Gift card purchase is not available yet…". `POST /customer/gift-cards/redeem` is unchanged.

### `GET /health` and `GET /health/ready` (new)

No auth.
- `/health`: 200 `{ status: 'ok' }`.
- `/health/ready`: 200 `{ status: 'ok', checks: { database: 'up' }, latencyMs }`, or 503 `{ status: 'unavailable', checks: { database: 'down' } }` when the database does not answer within 3 s.

## Phase 1 changes

### `GET /products` (changed)
- New `filters` parameter: JSON such as `{"size":["M","L"],"screenSize":{"min":40,"max":55}}`. Needs `category`. Values within one key are OR, keys are AND. Unknown or non-filterable keys give 400.
- Only products of enabled business verticals are returned. The same applies to `/products/suggestions`.

### `GET /products/filters?category=&subcategory=` (new)
Returns `[{ key, label, type, unit?, values?, range?: {min,max} }]`, with only the values present on active products. Returns 404 for an unknown category or one in a switched-off vertical.

### `GET /products/:slug` (changed)
Returns 404 for archived or draft products, and for products of switched-off verticals.

### `GET /categories`, `GET /categories/:slug` (changed)
Return only categories of enabled verticals. Each category has `vertical`.

### `POST /cart/items`, `POST /wishlist/toggle`, `POST /orders/checkout` (changed)
Refuse inactive SKUs, archived products and products of switched-off verticals. Hidden cart and wishlist items are kept and reappear when the vertical is switched on.

### `GET /admin/categories`, `PUT /admin/categories/:id/attributes`, `PUT /admin/categories/subcategories/:id/attributes` (new, central admin)
Body: `{ attributes: CategoryAttributeField[] }`. Returns 400 with a list of problems, including attributes or choices still used by products.

### `POST /admin/products/variant-combinations` (new, central admin)
Body: `{ categoryId, subcategoryId?, productId?, values: {axis: [values]}, skuPrefix? }`. Returns `{ combinations: [{ attributes, sku, exists }] }`. Creates nothing; at most 200 combinations.

### Admin product create and update (changed)
Variants accept `mrpCents`, `barcode` and `weightGrams`. Price must be above 0, and MRP must be at least the price. Duplicate SKU, barcode or combination gives 409. Creating a product, or moving one into a category of a switched-off vertical, gives 400.

### `GET /business/verticals` (new, public)
`[{ key, name, categoryId, categorySlug, categoryName }]` for enabled verticals, in menu order.

### `GET /admin/business-settings`, `PUT /admin/business-settings` (new, central admin)
PUT body: `{ enabledVerticals: string[] (at least 1), completeOnboarding?: boolean }`. Returns each vertical with `enabled`, its category and product counts, plus `onboardingCompletedAt`.

## Merchandising and storefront pages (Phase 2)

### `GET /storefront/pages/:slug?preview=` (new, public)
`{ page, sections, preview }`. Each section arrives already resolved (`products`, `tiles`, `collections`, `banners` or `campaigns`), and a section with nothing to show is left out. 404 when the page is a draft, outside its dates, has no visible sections, or belongs to a switched-off vertical. A valid preview token (30 minutes, from the admin) shows drafts and ignores dates; switched-off sections stay hidden.

### `GET /collections/:slug?preview=` (new, public)
`{ collection, products }`. 404 when not published, outside its dates or empty.

### Admin (new, central admin; 401 without a token)
- `GET/POST /admin/collections`, `GET/PUT/DELETE /admin/collections/:id`, `POST /admin/collections/preview` (products for an unsaved rule), `POST /admin/collections/:id/preview-link`. Delete gives 409 while a section uses the collection.
- `GET /admin/storefront/options` (brands, collections, campaigns, verticals for the pickers).
- `GET /admin/storefront/pages`, `POST /admin/storefront/pages` (campaigns only), `GET/PUT /admin/storefront/pages/:id`, `DELETE /admin/storefront/pages/:id` (campaigns only), `POST /admin/storefront/pages/:id/preview-link`.
- `POST /admin/storefront/pages/:id/sections`, `PUT /admin/storefront/pages/:id/sections/order`, `PUT/DELETE /admin/storefront/sections/:id`. A link must point at a category, subcategory, brand, collection, filtered listing, product, campaign or vertical that exists; anything else gives 400.

## Pricing, promotions and GST (Phase 3)

### `POST /orders/quote` (new, guest or customer)
Body: `{ items: [{ variantId, quantity }], couponCode?, postalCode?, stateProvince?, customerEmail? }`. Returns `{ items, coupon, offers, totals, delivery, notForSale }`. `coupon.status` is NONE, APPLIED or REJECTED (with a message). `totals` holds gross, automatic and coupon discounts, items net, shipping, shipping discount, shipping payable, the GST included, and the total. Prices come only from the database. Without a valid PIN code there is no shipping and no supplying warehouse.

### `POST /orders/checkout` (changed)
New optional fields: `couponCode` (a code that cannot be used fails the order with 400 and the reason) and `expectedTotalCents` (if the server total differs, 409 with the new total). Pricing runs again inside the order transaction, with limited promotions locked.

### `GET /promotions/product/:idOrSlug` (new, public)
Live automatic offers for a product, and each SKU's price with its best offer at quantity 1. Coupon codes are never listed. 404 for an inactive product or a switched-off vertical.

### `GET /tax/states` (new, public)
States and union territories with GST state codes.

### Admin (new, central admin; 401 without a token)
- Promotions: `GET/POST /admin/promotions`, `GET/PUT/DELETE /admin/promotions/:id`. Delete gives 409 once used; a used promotion cannot change its type, code or kind of benefit.
- GST registrations: `GET/POST /admin/tax/registrations`, `PUT /admin/tax/registrations/:id` (the GSTIN cannot change). `PUT /admin/warehouses/:id/gst-registration` `{ gstRegistrationId | null }`: the registration must be active and in the warehouse's state.
- HSN master: `GET/POST /admin/tax/hsn`, `PUT /admin/tax/hsn/:code`.
- Tax rules: `GET/POST /admin/tax/rules` (POST creates a DRAFT), `PUT /admin/tax/rules/:id` (drafts only), `POST /admin/tax/rules/:id/verify` `{ verifiedByName, notificationRef, confirmChecked: true }` (409 if it overlaps a verified rule with the same priority), `POST /admin/tax/rules/:id/end` `{ effectiveTo }` (earlier only), `POST /admin/tax/rules/:id/retire`, `GET /admin/tax/rules/:id/audit`. Rules are never deleted.
- `GET /admin/tax/coverage`: what still uses the provisional rate today.
- Product create and update accept `hsnCode` (must exist and be active; omitted on update keeps the current one). Variants accept `hsnCode` with `hsnOverrideReason`.

## Warehouse and inventory (Phase 4)

All stock-changing POSTs below accept an optional `Idempotency-Key` header (8–64 characters). A retry with the same key and body returns the first result and moves nothing; the same key with a different body returns 409.

Admin (central admins):
- `GET/POST/PATCH /api/v1/admin/warehouses…`: new fields `opensAt`, `closesAt`, `orderCutoff` (HH:MM), `workingDays` (1–7), `prepDays`, `dailyCapacity`, `logisticsProviders`; read-only `stateCode`; stats add damaged, quarantined and in-transit units. Changing the state of a warehouse linked to a GSTIN of another state returns 400. Delete is refused while damaged, quarantined or in-transit units or transfers exist.
- `GET/POST /api/v1/admin/warehouses/:id/holidays`, `DELETE …/holidays/:holidayId`.
- `GET /api/v1/admin/warehouses/:id/calendar?at=`: `processingStartDate`, `dispatchReadyDate` for an order placed then.
- `GET /api/v1/admin/stock-transfers?status=&warehouseId=`, `GET /api/v1/admin/stock-transfers/:id`.
- `POST /api/v1/admin/stock-transfers` {sourceWarehouseId, destinationWarehouseId, reason?, items[{variantId, quantity, unitValueCents?}]}.
- `POST …/:id/approve | reject | cancel` {note?}; approve reserves the units at the source; cancel of an approved transfer releases them.
- `POST …/:id/dispatch` {items?[{variantId, quantity}], documentType DELIVERY_CHALLAN|TAX_INVOICE, documentNumber, ewayBillNumber? (12 digits), carrierName?, carrierReference?, acknowledgeTaxNotDetermined?}.
- `POST …/:id/receive` {items[{variantId, receivedQty, damagedQty}], note?}; partial and repeated receipts allowed.
- `POST …/:id/close` {note}: units still in transit become short.
- `GET /api/v1/admin/inventory/reconciliation?warehouseId=`: read-only comparison of every stock row with its movements, and of variant totals with warehouse rows.

WMS (own warehouse only):
- `POST /api/v1/wms/inventory/damage | quarantine | write-off` {variantId, quantity, note?} (INVENTORY).
- `POST /api/v1/wms/inventory/inspect` {variantId, restockQty, damagedQty, note?} (INVENTORY).
- `POST /api/v1/wms/inventory/adjust` with reason DAMAGED and a negative delta now moves the units to damaged stock instead of removing them.
- Stock rows and movements include the new buckets and deltas.
- `GET /api/v1/wms/transfers`, `GET /api/v1/wms/transfers/:id` (INVENTORY, DISPATCHER): only transfers from or to this warehouse.
- `POST /api/v1/wms/transfers/:id/dispatch` (DISPATCHER, source only; 403 otherwise), `POST /api/v1/wms/transfers/:id/receive` (INVENTORY, destination only).

## GST slab and bulk import (2026-12-31)

### Admin product create and update (changed)
`gstRateBps`: null or one of 0, 500, 1200, 1800, 2800. It is required when the product is ACTIVE, otherwise 400 "Choose a GST slab…". `hsnCode` (product and SKU): 4, 6 or 8 digits; the HSN master is no longer consulted.

### Admin GST registrations (changed)
Create and update accept `constitution`, `stateJurisdiction` and `centralJurisdiction` (optional, up to 60, 255 and 255 characters). `GET /admin/tax/coverage` now returns `withoutGstSlab` and `withoutHsn` (in place of `inactiveHsn` and `withoutVerifiedRule`); products are listed with the reason `NO_GST_SLAB` or `NO_HSN`.

### Order line tax (changed)
`basis` may be `PRODUCT_SLAB`; `reason` may be `NO_GST_SLAB`; `taxRuleId` is null for new lines.

### Bulk import (new, central admin; 401 without a token)
- `GET /admin/products/import/template`: the column names and an example row.
- `POST /admin/products/import/validate`, body `{ rows: ImportRow[1..2000], warehouseId?, publishComplete? = true }`. Every cell is text. Saves nothing. Returns `rows[]` (`status` OK or ERROR, `errors[]`, `warnings[]`), `products[]` (`status` ACTIVE or DRAFT, `draftReasons[]`) and `summary`.
- `POST /admin/products/import/commit`: the same body. Checks again, then creates each product in its own transaction. Rows with errors are skipped, and a product whose save fails is reported on its rows. Returns the validate fields plus `created[]` (`productId`, `status`, `skus`, `units`). Re-sending the same rows creates nothing, because the SKUs already exist.
- These routes alone accept JSON bodies up to 5 MB; others keep 100 KB.

## Logistics (Phase 5, 2026-12-31)

All admin routes are central admin only and answer 401 without a token.

- `GET /api/v1/admin/logistics`: settings and providers. Providers carry code, mode, capabilities, enabled, masked credentials and last test. Secrets are never returned.
- `PUT /api/v1/admin/logistics/settings`: defaultProvider, fallbackProvider, allowFallback, deliveryBufferDays, pickupDays, courierDeliveryDays (0 = Sunday), rateCard, unserviceablePincodes, manualCouriers. 400 for an unknown or disabled provider. Raises the version.
- `PUT /api/v1/admin/logistics/providers/:code`: credentials for an API provider. 400 for MANUAL or without `LOGISTICS_CREDENTIALS_KEY`.
- `POST /api/v1/admin/logistics/providers/:code/test`: `{ ok, message }`.
- `PUT /api/v1/admin/shipments/:id/courier`: `{ courierName, awbNumber, trackingUrl? }`. AWB is 4–60 letters, digits or hyphens; the link must be https. 409 if the AWB is used by another parcel.
- `POST /api/v1/admin/shipments/:id/status`: `{ status: PICKED_UP | IN_TRANSIT | OUT_FOR_DELIVERY | DELIVERED | RTO, note?, location?, eventTime? }`. 400 without an AWB; 409 if nothing changed. Returns the parcel and order status.
- **Changed:** `PUT /admin/orders/:id/status` to SHIPPED or later gives 400 while an active parcel has no AWB.
- **Changed:** delivery estimates (delivery check, cart estimate) add dispatchDate, source, provider, ruleRef, calculatedAt and isEstimate. A new unavailable reason is NO_DELIVERY_DATE.
- **Changed:** customer order parcels add estimatedDeliveryStart, estimatedDispatchDate and deliveryDateIsEstimate (always true).

## Payments (Phase 6, 2026-12-31)

- **New:** `POST /api/v1/payments/razorpay/webhook`.
  - Takes the raw body (at most 256 KB). Headers: `X-Razorpay-Signature` (required), `X-Razorpay-Event-Id` (optional).
  - 200 returns `{ outcome, eventId, eventType, orderNumber, message }`. outcome is APPLIED, DUPLICATE, NO_ORDER, AMOUNT_MISMATCH, LATE_PAYMENT or IGNORED.
  - 400 for a bad signature or a body that is not a Razorpay event; 503 without `RAZORPAY_WEBHOOK_SECRET`; 5xx on processing errors, so Razorpay retries.
- **Changed:** `POST /api/v1/orders/checkout`.
  - Optional `Idempotency-Key` header.
  - The response gains `replayed`. `paymentIntent` can be null on a replay when the order is no longer waiting for payment.
  - 422: same key, different request. 400: malformed key. The new order's status is PAYMENT_PENDING.
- **Changed:** `POST /orders/:orderNumber/verify-payment`.
  - Confirms the order (PAYMENT_PENDING to ORDER_PLACED) and sends the confirmation email.
  - Does nothing if the webhook already confirmed the order.
  - 409 if the payment arrived after the order was cancelled.
- **Changed:** `PUT /admin/orders/:id/status`. From PAYMENT_PENDING only CANCELLED is accepted, and PAYMENT_PENDING can never be the target (400).
- **Changed:** admin orders carry gatewayPaymentId, paidAt, paymentConfirmedVia and paymentIssue.
- **New (central admin; 401 without a token):**
  - `GET /api/v1/admin/payments/reconciliation?days=1..90` returns the report with gateway info, counts and issues (kind, severity, order, message).
  - `GET /api/v1/admin/payments/events?limit=1..200` returns the latest payment signals.


## Business registration and admin sign-in (2027-01-01)

- **New, public** (`x-setup-token` header when `SETUP_TOKEN` is set; every step answers 409 once registered):
  - `GET /api/v1/setup/status` returns registered, businessName, setupTokenRequired, emailDelivery, verticals, constitutions.
  - `POST /api/v1/setup/email-otp` {email}: 429 within 60 s or after 5 an hour; 409 if an account has the email.
  - `POST /api/v1/setup/email-otp/verify` {email, code} returns verificationToken (30 minutes).
  - `GET /api/v1/setup/username-suggestion?name=`, `GET /api/v1/setup/username-check?username=`.
  - `POST /api/v1/setup/complete` {admin {name, email, phone, password}, emailVerificationToken, business {businessName, legalName?, username, constitution?, contactEmail?, contactPhone?, address {line1, line2?, city, state, pincode}, gstin?, website?}, enabledVerticals[]}: 201; 400 lists every problem; 409 on duplicates or if already registered.
- **New, public:**
  - `POST /api/v1/admin/auth/forgot-password` {email}: always 200 with the same body.
  - `POST /api/v1/admin/auth/verify-reset-otp` {email, code} returns resetToken (15 minutes).
  - `POST /api/v1/admin/auth/reset-password` {resetToken, newPassword}: 400 if used, expired or weak.
- **New, central admin:** `POST /admin/auth/me/email-otp` {newEmail}; `POST /admin/auth/me/email` {newEmail, code}; `GET/PUT /admin/business-profile`.
- **Changed:**
  - `POST /admin/auth/change-password` and `/wms/auth/change-password` return `accessToken`; tokens issued before it are refused (401).
  - `PATCH /admin/auth/me` and WMS staff create/update: mobile must be a 10-digit Indian mobile (400), unique (409).
  - `GET /admin/auth/me` adds emailVerifiedAt and passwordChangedAt.
  - Sign-in answers 429 after too many attempts.

## Invoices (Phase 7, 2027-01-01)

### Admin (central admin; 401 without a token)

- `GET /admin/invoices?from&to&q&b2b&irnStatus&warnings&page&limit` → `{ items, total, page, limit, totals }`.
- `GET /admin/invoices/:id` → the invoice with its lines.
- `GET /admin/orders/:orderId/invoices` → the order's invoices.
- `GET /admin/invoices/:id/pdf[?download=1]` → application/pdf.
- `GET /admin/invoices/:id/e-invoice` → `{ invoiceNumber, json, problems }`. B2B only.
- `PUT /admin/invoices/:id/irn` with `{ response }` (the pasted IRP JSON) or `{ irn, ackNo, ackDate, signedQrCode }`. 400 when invalid; 409 when the invoice already has an IRN or the IRN is on another invoice.
- `GET/PUT /admin/invoice-settings`: `{ invoicePrefix, invoiceJurisdiction, invoiceFooter, eInvoicingEnabled }`. Changing the prefix returns 409 once the year has an invoice.
- `PUT /admin/invoice-settings/signature` (multipart field `file`, PNG/JPEG, 300 KB max); `DELETE` and `GET` on the same path.

### Customer, signed in (own orders only; 404 otherwise)

- `GET /orders/my/:orderNumber/invoices`
- `GET /orders/my/:orderNumber/invoices/:id/pdf`

### WMS (Dispatcher, Packer, Manager; own warehouse only)

- `GET /wms/shipments/:id/invoice.pdf`

### Changed endpoints

- **Checkout** `POST /orders/checkout` accepts optional `buyerGstin` and `buyerBusinessName` (both or neither; 400 when the checksum fails or the name is missing).
- **Dispatch** (any path) returns 400 when the warehouse has no GST registration.
- **`GET /admin/warehouses`** adds `canDispatch` and `dispatchBlockReason`.
- **Storefront** product, cart, wishlist, collection and page responses report stock from dispatchable warehouses only.

## Returns, refunds, credit notes and COD (Phase 8, 2027-01-01)

### Customer, signed in (own orders only; 404 otherwise)

- `GET /orders/my/:orderNumber/returns` → `{ reasons, parcels[{ shipmentId, kind, status, deliveredAt, items[{ orderItemId, refund, replace, maxQuantity, windowEndsAt, blocked }] }], returns, refunds, paymentProvider }`.
- `POST /orders/my/:orderNumber/returns` `{ shipmentId, resolution: REFUND|REPLACE, reason, note?, items[{ orderItemId, quantity }] }`. 400 outside the window or policy, or over the quantity left.
- `POST /orders/my/:orderNumber/returns/:id/cancel` (before pickup only; 409 after).
- `GET /orders/my/:orderNumber/credit-notes/:id/pdf`.
- `GET/PUT /customer/bank-account` `{ holderName, accountNumber, confirmAccountNumber, ifsc }` → masked view. 400 when the name does not match the account name; 503 when `CUSTOMER_DATA_KEY` is not set.

### Admin (central admin; 401 without a token)

- Returns: `GET /admin/returns?status(comma list)&q&page`, `GET /admin/returns/:id`, `GET|POST /admin/orders/:orderId/returns` (POST adds `overrideNote`), `POST /admin/returns/:id/approve|reject|pickup|inspect|retry-replacement|refund-instead`.
- Refunds: `GET /admin/refunds?status&method&q&page`, `GET /admin/refunds/:id` (with bank details for an unpaid bank-transfer refund), `GET|POST /admin/orders/:orderId/refunds` (POST: refund a cancelled paid order; 409 if one exists), `POST /admin/refunds/:id/send|bank-transfer {reference}|confirm-razorpay {gatewayRefundId}|mark-failed {note}|cancel {note}`.
- Credit notes: `GET /admin/credit-notes`, `GET /admin/credit-notes/:id`, `GET /admin/orders/:orderId/credit-notes`, `GET /admin/credit-notes/:id/pdf`, `GET /admin/credit-notes/:id/e-invoice` (document type CRN with the preceding invoice), `PUT /admin/credit-notes/:id/irn`.
- COD: `POST /admin/orders/:id/cod-remittance` `{ amountCents, reference }` (delivered COD orders only, exact total, once).

### WMS (Inventory, Manager; own warehouse only)

- `GET /wms/returns?q` (approved or pickup booked), `GET /wms/returns/:id`, `POST /wms/returns/:id/inspect` (403 for another warehouse's return).

### Changed endpoints

- **Checkout** `paymentProvider: COD`: 400 listing the products that do not allow COD (or the PIN code); the order is placed at once and `paymentIntent` is null.
- **`POST /orders/quote`**: `delivery.codAvailable`.
- **Admin order status → CANCELLED** on a paid online order creates its refund.
- **Payments reconciliation** adds `COD_NOT_REMITTED` and `REFUND_PENDING`; COD orders are no longer "fulfilled without payment".
- **Razorpay webhooks** `refund.processed` and `refund.failed` update the matching refund.
- **Products**: `returnable`, `replaceable`; defaults 7 days and COD off.
