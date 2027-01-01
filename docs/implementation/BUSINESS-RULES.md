# Business rules

Each rule names the code that enforces it. Add rules here when a phase introduces them.

## Payments

| Id | Rule | Enforced in |
|---|---|---|
| BR-PAY-01 | An order becomes PAID only when the gateway proves payment of **that** order: a valid HMAC-SHA256 over `order_id|payment_id`, compared in constant time, where `order_id` equals the order's `paymentReference`. | `payments/razorpay.gateway.ts` `verifyPayment` |
| BR-PAY-02 | The Razorpay order is created on the server with the server-computed total, so a valid signature also proves the amount and currency. | `orders.service.ts` `createOrder` → `createPaymentIntent` |
| BR-PAY-03 | A rejected verification changes nothing. A repeated successful one is a no-op. | `orders.service.ts` `verifyPayment` |
| BR-PAY-04 | Simulated payments need `PAYMENTS_SANDBOX=true`, no Razorpay keys and `NODE_ENV` other than `production`. Otherwise, without keys, checkout is refused before stock is reserved. | `razorpay.gateway.ts` constructor, `createOrder` |
| BR-PAY-05 | A payment that arrives after the order expired is recorded as PAID, the order stays CANCELLED, a "refund required" history entry is written, and the customer is told the money will be refunded. The refund itself is manual until Phase 8. | `verifyPayment` |

## Orders

| Id | Rule | Enforced in |
|---|---|---|
| BR-ORD-01 | Statuses are ordered ORDER_PLACED → PACKED → SHIPPED → OUT_FOR_DELIVERY → DELIVERED. Admin moves go forward only; steps may be skipped, and the shipment cascade fills them in. | `orders/order-transitions.ts` |
| BR-ORD-02 | DELIVERED and CANCELLED are final. | same |
| BR-ORD-03 | Cancelling is allowed only from ORDER_PLACED or PACKED, while stock is still reserved. After dispatch it is a return (Phase 8). | same |
| BR-ORD-04 | Moving forward requires `paymentStatus = PAID`. There is no COD payment method yet. | same |
| BR-ORD-05 | Setting the same status is allowed, to update the courier or tracking number. | same |
| BR-ORD-06 | An order still unpaid `ORDER_PAYMENT_TTL_MINUTES` (default 30) after checkout is cancelled, its reserved stock released, a history entry written and the customer emailed. Checked every minute. `0` turns it off. | `orders/unpaid-order-expiry.service.ts` |
| BR-ORD-07 | Order numbers are `ORD-YYYYMMDD-` plus 7 characters from a 32-letter alphabet (no 0, O, 1 or I), drawn from `crypto.randomInt`. | `orders.service.ts` `generateOrderNumber` |

## Privacy

| Id | Rule | Enforced in |
|---|---|---|
| BR-PRV-01 | Public tracking shows status, timeline, parcels, items without prices, and only the delivery city and state. | `orders.service.ts` `trackOrder` |
| BR-PRV-02 | The full order (address, contact, amounts) is shown only to its signed-in owner. | `findOrderForCustomer` |

## Customer wallet

| Id | Rule | Enforced in |
|---|---|---|
| BR-GFT-01 | Customers cannot create gift-card value. Only existing codes can be redeemed. Purchasing gift cards needs a paid flow first. | `customer.service.ts` `issueGiftCard` |

## Stock (existing, unchanged; recorded for reference)

| Id | Rule | Enforced in |
|---|---|---|
| BR-STK-01 | `WarehouseStockService` is the only writer of stock quantities. Every change runs in the caller's transaction, with guarded updates and a log row. | `fulfillment/warehouse-stock.service.ts` |
| BR-STK-02 | `stock_qty ≥ 0`, `reserved_qty ≥ 0`, `reserved_qty ≤ stock_qty`. | Database CHECKs on `warehouse_inventory` |
| BR-STK-03 | Variant `stock_quantity` and `reserved_quantity` are rollups across warehouses, moved by the same deltas in the same transaction. | `warehouse-stock.service.ts` |

## Pricing and GST (decision B2)

- BR-TAX-001: listed prices include GST. The customer pays the listed price minus any discount, plus shipping.
- BR-TAX-002: the discount is taken off first (split across lines by value). GST is then worked out backwards from what is paid: taxable = net × 10000 / (10000 + rate).
- BR-TAX-003: the rate is a provisional 18% until HSN codes are set (B4). Shipping is not in the GST breakdown.

## Catalogue

- BR-CAT-001: an attribute or choice that products use cannot be removed. Retire it (Active off) instead.
- BR-SKU-001: one SKU per option combination. SKU codes and barcodes are unique.
- BR-SKU-002: a SKU's own MRP must be at least its price. Without one, the product MRP is shown only when it is not below the SKU price.
- BR-SKU-003: a SKU with stock, stock history or orders is never deleted, only deactivated.

## Business verticals (FR-BIZ-001)

- BR-BIZ-001: at least one vertical stays enabled.
- BR-BIZ-002: switching a vertical off hides it everywhere for shoppers and blocks new products in it. It never changes products, SKUs, stock, carts, wishlists or orders.
- BR-BIZ-003: past orders stay visible to customers and admins whatever the vertical state.

## Merchandising and storefront pages (FR-MER-001, FR-STF-001/002)

- BR-MER-001: a section, banner, tile or collection with nothing eligible to show is not rendered. A page with no visible sections is not shown, and a vertical page falls back to the plain category listing.
- BR-MER-002: only active products of enabled verticals appear. A vertical page shows only its own vertical's products.
- BR-MER-003: Best sellers ranks by units in paid, not cancelled orders. A product with no real sales is not listed. No sales counts, trending claims or invented discounts are shown.
- BR-MER-004: a section is labelled "Sponsored" only when an admin marks it so, and then must name the sponsor. The label is always shown.
- BR-MER-005: campaigns and sections disappear outside their dates without anyone switching them off.
- BR-MER-006: a link that no longer resolves (deleted product, switched-off vertical) is dropped from the storefront rather than shown broken.

## Pricing (FR-PRC-001)

- BR-PRC-001: prices come only from the database: the SKU price, its MRP, and promotions. A price sent by the browser is never used.
- BR-PRC-002: the cart, the checkout review and the order use one calculation. If the total changes between review and payment, the order is refused and the new total shown.
- BR-PRC-003: every unit keeps at least ₹1 after discounts. Discount percentages round down.
- BR-PRC-004: each order line stores its MRP, offer, coupon share and tax snapshot, and they never change afterwards.

## Promotions (FR-PRM-001)

The owner confirmed these five rules unchanged on 2026-12-31.

- BR-PRM-001: each item gets at most one automatic offer: the largest discount, then the lower priority number, then the older offer.
- BR-PRM-002: one coupon per order. By default a coupon skips items that already have an automatic offer. A coupon marked "combinable" applies on the price after the offer.
- BR-PRM-003: the minimum order is checked on the item total after automatic offers. A maximum discount is shared across the items in proportion to their value.
- BR-PRM-004: free shipping is applied once, from an automatic offer or a coupon.
- BR-PRM-005: usage limits count orders that are not cancelled. Expired and cancelled orders free their use. Limited promotions are locked during checkout, so the last use cannot be taken twice.
- BR-PRM-006: a used promotion keeps its type, code and kind of benefit, and is paused rather than deleted.
- BR-PRM-007: the product page shows only offers the cart will apply, at the price the cart will charge. Coupon codes are never shown.

## GST (FR-TAX-001)

### Owner decision 2026-12-31: per-product GST slab (replaces BR-TAX-004 and BR-TAX-005)

This departs from brief §18 (HSN master with versioned, verified rules) on the owner's explicit instruction. The HSN, rule and rule-audit tables and their data are kept, but checkout no longer reads them.

- BR-TAX-011: each product has its own HSN/SAC code (free text, 4, 6 or 8 digits, printed on invoices) and a GST slab chosen by an admin: 0%, 5%, 12%, 18% or 28%. There are no category or price-band rules.
- BR-TAX-012: the line's GST is worked backwards from what is paid after discounts, at the product's slab: taxable = paid × 10000 / (10000 + rate). The basis is stored as PRODUCT_SLAB. A 0% slab is stored as NIL_RATED; it covers nil-rated and exempt goods, which the returns tell apart.
- BR-TAX-013: an ACTIVE product must have a slab. A DRAFT may be saved without one. A line for a product without a slab (only the 14 products left from before) uses the provisional 18%, stored as PROVISIONAL with the reason NO_GST_SLAB.
- BR-TAX-014: the slabs are the ones the owner asked for. They were not checked against the current GST rate notifications. The rates are reported to have been restructured in September 2025 (mainly 5% and 18%, plus 40%), so whether 12% and 28% still apply needs a tax professional.

Earlier rules, kept for history:

- BR-TAX-004: a line's rate comes only from a VERIFIED rule for its HSN code (the SKU override first, then the product's), in force on the order's Indian date and matching its price band. Lower priority wins. Two matches on the same priority are ambiguous, so no rule is used.
- BR-TAX-005: with no usable rule the line uses the provisional 18% and is stored as PROVISIONAL with the reason (NO_HSN, HSN_INACTIVE, NO_VERIFIED_RULE, AMBIGUOUS_RULES). Admin > GST & Tax lists what is still provisional.
- BR-TAX-006: only an active Regular or Casual-taxable registration is used to charge GST. Composition and SEZ registrations need a tax professional's set-up, so lines from them keep the total but leave the components unknown.
- BR-TAX-007: the place of supply for goods delivered to a customer is the delivery state. Same state as the supplying registration: CGST plus SGST, or UTGST in Chandigarh, Ladakh, Lakshadweep, Andaman and Nicobar, and Dadra and Nagar Haveli and Daman and Diu. Different state: IGST. An odd paisa goes to CGST.
- BR-TAX-008: inclusive prices: taxable = paid × 10000 / (10000 + rate + cess). Cess is taken from the tax, and the rest is GST. Exclusive pricing is supported by the engine but not used, because prices include GST (B2).
- BR-TAX-009: a verified rule is never edited, only ended earlier or retired. A rule must name the verifier and the official notification. Every change is in the rule's audit history.
- BR-TAX-010: shipping stays outside the GST breakdown until its treatment is confirmed by a tax professional.

### Rates entered on the owner's instruction (2026-12-31)

The brief asks for verified official data checked by a tax professional before rates are used. On 2026-12-31 the owner chose not to wait for a CA and supplied the schedule below. The rules are marked VERIFIED so they are used, and each one records the source truthfully: verifier "Business owner instruction (not reviewed by a tax professional)"; notification "Owner-supplied rate schedule of 2026-12-31; CBIC notification number not recorded". They take effect from 2026-12-31.

| HSN | Goods | Rate |
|---|---|---|
| 4901 | Books | Exempt |
| 6105, 6109, 6203, 6205, 6211 | Polos, T-shirts, jeans and trousers, shirts, kurtas | 5% up to ₹2,500 taxable value per piece; 18% above |
| 8517, 8471, 8528, 8518 | Phones, laptops and tablets, TVs, audio | 18% |
| 3303, 3304 | Perfumes; make-up and skin care | 18% |
| 3401 | Soap | 5% |
| 9403, 3924, 7323, 7615, 7013, 9617, 8509, 8516 | Furniture, plastic, steel, aluminium and glass household articles, vacuum flasks, mixers, kettles and similar appliances | 18% (owner's Home & Décor rate) |

- Registration: GSTIN 10KAKPK7555Q1ZX, Bihar (10), Regular, active; legal name Manish Kumar, trade name Khushbu Enterprises. The registered address was not supplied and shows a placeholder.
- No warehouse is linked: all three warehouses are outside Bihar (Bengaluru, Mumbai, Delhi), and a GSTIN covers only its own state. Until a Bihar warehouse is added or the other states are registered, lines get the rate above but the CGST, SGST and IGST split stays unknown (reason NO_GST_REGISTRATION).
- Open with the owner: sarees (usually fabric headings at a flat rate, not in the schedule) and the Cetaphil liquid face wash have no HSN; inclusive prices from ₹2,625.01 to ₹2,950 fall between the two clothing bands and stay provisional; some kitchen and table articles (7323, 7615, 7013, 9617) may have moved to 5% in the 2025 rate changes and should be checked.

## Warehouses and inventory (FR-WHS-001, FR-INV-001/002/003)

These are defaults chosen for Phase 4. The owner can change them.

- BR-WHS-001: warehouse hours, cut-off and holidays are in Indian time. An order placed before the cut-off on a working, non-holiday day starts processing that day; otherwise on the next working day. Ready for the courier after the preparation days, counted in working days. A warehouse with no working day in the next 60 days has no date.
- BR-WHS-002: a warehouse can only be linked to a GSTIN of its own state, and cannot be moved to another state while linked.
- BR-INV-001: buckets: sellable on hand (includes reserved), reserved, damaged, quarantined and in transit. Only available units (on hand − reserved) can be sold, marked damaged, quarantined or put on a transfer.
- BR-INV-002: every stock change goes through WarehouseStockService as one guarded update that keeps every bucket ≥ 0 and reserved ≤ on hand, with one movement row carrying the change of every bucket. Each stock row must equal the sum of its movements (checked by the reconciliation report, which never corrects anything itself).
- BR-INV-003: manual stock operations and transfer steps can carry an Idempotency-Key; a retried request is applied once. Order and shipment stock moves are protected by their locked status transitions.
- BR-INV-004: courier returns (RTO) go to quarantine, not straight back on sale. Inspection puts them back on sale or moves them to damaged. (Before Phase 4 they went straight back on sale.)
- BR-INV-005: a WMS adjustment "Damaged" with units removed keeps them as damaged stock; write-off removes damaged units.
- BR-TRF-001: transfer workflow: requested → approved (source units reserved) → in transit (dispatched with documents) → partly received → received, or closed with the remaining units recorded as short. Rejected and cancelled end it before dispatch. Units approved but not sent are released at dispatch.
- BR-TRF-002: only the source warehouse dispatches and only the destination receives. Head office requests, approves, cancels and closes. The requester may also approve (no separation of duties yet).
- BR-TRF-003: GST treatment is fixed at dispatch from the warehouses' registrations: same GSTIN, different GSTINs, or not determined (a warehouse has none). Between different GSTINs the document must be a tax invoice. When not determined, dispatch needs an explicit confirmation, and the confirming person's name is stored. The system records the document and e-way bill numbers issued elsewhere; it does not create invoices, challans or e-way bills, value the goods for tax, or calculate tax on transfers. This needs a tax professional's review (brief §24).
- BR-TRF-004: damaged units on receipt go to the destination's damaged stock; shortages are written off from in transit when the transfer is closed. Either marks the transfer as having a discrepancy.

## Logistics (FR-LOG-001) and delivery estimates (FR-DEL-001)

- **BR-LOG-001** Manual mode is the default. It never books a shipment and never makes up an AWB.
- **BR-LOG-002** An AWB is typed in by an admin or WMS user from the courier receipt (4–60 letters, digits or hyphens), or would come from a real provider booking. The source, the person and the time are recorded.
- **BR-LOG-003** An AWB is unique across parcels (409 if reused).
- **BR-LOG-004** A parcel cannot reach PICKED_UP or later, and an order cannot reach SHIPPED or later, while an active parcel has no AWB.
- **BR-LOG-005** Status updates only move forward; a repeat or backward update is not applied. RTO is allowed from any courier stage.
- **BR-LOG-006** A provider can be enabled only after a successful connection test. Credentials are encrypted at rest and only masked values are returned.
- **BR-LOG-007** If the default provider fails and fallback is allowed, the fallback answers and the estimate is labelled FALLBACK. Fallback answers are not cached.
- **BR-DEL-001** Dispatch date: the first warehouse working day after the cut-off, plus preparation days. Preparation is the larger of the warehouse's and the product's, never both added.
- **BR-DEL-002** Pickup: the first pickup day on or after dispatch that is also a warehouse working day and not a warehouse holiday.
- **BR-DEL-003** Delivery window: pickup + minimum transit, to pickup + maximum transit + buffer, counted in courier delivery days.
- **BR-DEL-004** Times are in the warehouse time zone (IST). Dates are shown and stored as estimates, never as commitments.
- **BR-DEL-005** If no date can be found within 90 days, the item is reported as NO_DELIVERY_DATE and cannot be ordered.

## Payments and checkout (FR-PAY-005/006/007, FR-ORD-004)

- **BR-PAY-010** A new order is PAYMENT_PENDING, with its stock reserved. Only a confirmed payment moves it to ORDER_PLACED. An admin can cancel it but cannot move it forward, and nothing else can set PAYMENT_PENDING.
- **BR-PAY-011** A payment is confirmed by a valid checkout signature for that order, or by a signed Razorpay payment.captured or order.paid event. That event must be for the order's Razorpay order id, with exactly the order total in INR.
- **BR-PAY-012** A capture for the wrong amount or currency never marks an order paid. The order is flagged AMOUNT_MISMATCH for a person to check.
- **BR-PAY-013** A payment that arrives after the order was cancelled leaves it cancelled. The order is flagged PAID_AFTER_CANCELLATION (refund due).
- **BR-PAY-014** Each webhook event is applied at most once, keyed by its event id. A second event for an order already paid changes nothing. A second, different payment on a paid order is reported as a possible refund.
- **BR-PAY-015** payment.failed sets payment FAILED only on an unpaid order. A later successful payment still confirms it until the order expires.
- **BR-PAY-016** refund.processed sets REFUNDED only once Razorpay has refunded the full order total. A partial refund is only noted.
- **BR-PAY-017** Unsigned or badly signed webhook calls are refused and not recorded.
- **BR-PAY-018** Reconciliation reports and never changes an order.
- **BR-ORD-010** Checkout with an `Idempotency-Key` (8 to 100 letters, digits or - _ : .) is processed at most once per customer and key. Repeating the same request returns the first order. A different request with the same key gets 422.
- **BR-ORD-011** Unpaid orders (PAYMENT_PENDING) are not sales. Revenue figures and sales reports leave them out.


## Business registration and admin sign-in (FR-BIZ-002, FR-AUTH-002/003) (2027-01-01)

- **BR-BIZ-010 One business per installation.** `business_settings.registered_at` set means the installation is registered. Registration (`/api/v1/setup/*`) is refused with 409 after that, on every step. A second business needs its own installation and database. No multi-tenancy.
- **BR-BIZ-011 Registration creates the first Super Admin** and the business profile in one transaction, under an advisory lock and a lock on the settings row, so two registrations can never both succeed.
- **BR-BIZ-012 Setup key.** When `SETUP_TOKEN` is set, every registration step needs it (header `x-setup-token`; 403 without it).
- **BR-BIZ-013 Business username.** 3-40 lower-case letters, digits and hyphens, not starting or ending with a hyphen, not reserved (admin, api, www, login, setup, wms and others). Suggested from the business name (`name`, then `name-2`, `name-3` ...). Unique.
- **BR-BIZ-014 GSTIN optional.** When given it must pass the checksum, be unique, and its state code must match the registered address state. PAN is taken from it. A matching GST registration is created when missing.
- **BR-AUTH-010 Unique identities.** Admin email and mobile (stored as +91XXXXXXXXXX) are unique across all admin and warehouse accounts; GSTIN and business username are unique. Duplicates get 409 with a plain message.
- **BR-AUTH-011 Email codes.** 6 digits, valid 10 minutes, stored only as an HMAC. One new code per minute and at most 5 an hour per address and purpose. A new code cancels the older one. Five wrong tries burn the code. A used code can never be used again. A code whose email could not be sent is deleted.
- **BR-AUTH-012 Forgot password (admin panel only).** Same answer whether or not the email has an account (the cool-down is not revealed either). Only active Super Admin / Admin accounts get a code. The code is exchanged for a 15-minute reset token, used once. Warehouse staff are reset by their manager or an admin, as before.
- **BR-AUTH-013 Sessions end on password change.** Changing or resetting a password sets `admins.password_changed_at`; every token issued before it is refused. Change-password returns a fresh token for the current tab. A "password changed" email is sent.
- **BR-AUTH-014 Rate limits** (per API process, in memory): sign-in 30 per IP and 10 per email in 15 minutes; forgot-password 10 per IP an hour; code checks 30 per IP in 15 minutes; registration steps 10 per IP an hour.
- **BR-AUTH-015 Email change** needs a code sent to the new address; the old address is told afterwards.

## Tax invoices (FR-INVC-001) (2027-01-01)

- BR-INVC-001: one tax invoice per parcel, issued when the parcel is dispatched, in the same transaction. No parcel leaves without an invoice, and an issued invoice is never edited. Corrections are made by credit note (Phase 8).
- BR-INVC-002: the number is `<prefix>/<FY>/<5 digits>` (for example KE/26-27/00001). It is consecutive with no gaps within a financial year, restarts on 1 April (IST), and has at most 16 characters (GST rule 46). The prefix cannot change once the year has an invoice. Credit notes use `<prefix>/CN/<FY>/<3 digits>`.
- BR-INVC-003 (owner decision, Option A): only a warehouse with an active Regular or Casual GST registration may dispatch. Stock in other warehouses is not offered for sale.
- BR-INVC-004: the place of supply is the delivery state. If it equals the supplier's state, the tax is CGST + SGST (UTGST in a UT); otherwise IGST.
- BR-INVC-005 (owner decision): a product without a GST slab does not block dispatch. It is invoiced at a provisional 18% with a warning, and the admin sets the slab on the product.
- BR-INVC-006 (owner decision, to confirm with a CA): shipping is part of a composite supply, taxed at the rate (and HSN) of the highest-value item in the parcel.
- BR-INVC-007: the invoice prints the trade name. The legal name is kept for the e-invoice. The signature image, if uploaded, is printed; otherwise "Computer-generated invoice; no signature required."
- BR-INVC-008: a B2B invoice needs the buyer's GSTIN (valid checksum) and registered name, given at checkout. They cannot be added afterwards.
- BR-INVC-009: with e-invoicing on, B2B invoices need an IRN. The IRN is obtained by the admin on the IRP portal and entered here. An IRN is 64 hex characters and is unique across invoices. An invoice with an IRN cannot get another one. B2C invoices never get one.

## Returns, refunds and Cash on Delivery (FR-RET-001, FR-PAY-008) (2027-01-01)

Owner decisions of 2027-01-01.

- BR-RET-001: each product has its own return window (default 7 days after delivery) and two switches, Returnable (refund) and Replaceable. The defaults are on. The window ends at the end of the IST day. All existing products were set to 7 days, returnable and replaceable; their old values are kept in `phase8_product_policy_before`.
- BR-RET-002: a customer asks per delivered parcel, choosing refund or replacement, a reason and the quantity. Units already in an open or completed return cannot be asked for again. A free replacement line can be replaced again but never refunded.
- BR-RET-003: an admin may raise a return for the customer. Outside the product policy or window it needs a written reason, which is kept.
- BR-RET-004: pickup is free and arranged manually by the admin with a courier. The pickup AWB is the courier's real AWB (6 to 40 letters, digits or -). ClickCart never generates one.
- BR-RET-005: nothing is refunded or replaced before the goods are checked at the warehouse. Every unit is counted as sellable (back in stock), damaged (accepted, damaged bucket) or rejected (not accepted, never enters stock). Accepted units pass through quarantine so the stock ledger shows them.
- BR-RET-006: a refund for a parcel with a tax invoice is issued with a credit note against that invoice (`KE/CN/<FY>/<nnn>`, gap-free). The credit note reverses the paid share of each returned unit with the invoice's tax split. Shipping is credited only for seller-fault reasons (damaged, defective, wrong item, not as described) once every goods unit of the parcel is back. A credit note in a later financial year carries a warning (CGST Act s.34(2) time limit). Parcels dispatched before invoices existed are refunded at the paid share without a credit note.
- BR-RET-007: a replacement is a new free parcel (`<order>-R<n>`) from a warehouse that can ship, with zero-price lines linked to the original line. It gets no new tax invoice (the original invoice covers the goods; a CA must confirm this). When no warehouse can ship it, the return waits as "replacement unavailable" until the admin retries or refunds instead.
- BR-RET-008: refunds are never sent automatically. An admin sends each one. Online payments are refunded through Razorpay to the original payment. If Razorpay gives no answer, the refund stays "sending" and cannot be sent again until the admin links the Razorpay refund id (checked with Razorpay) or marks it failed. This avoids paying twice.
- BR-RET-009: test (sandbox) payments are refunded as test records only, and are refused in production.
- BR-RET-010: the total of live refunds can never exceed the order total. Cancelling a paid online order creates its refund (once).
- BR-PAY-008 (COD): Cash on Delivery is offered only when every product in the cart allows it (off by default, set per product) and the courier zone collects cash. A COD order is placed at once, is never expired as unpaid, and may be fulfilled before payment. The admin records the courier's remittance (exact order total, with a reference) after delivery; the order then becomes paid.
- BR-PAY-009 (COD refunds): paid by bank transfer to the customer's own account. The holder name must match the ClickCart account name (case, word order and titles such as Mr/Mrs/Shri ignored). The account number is encrypted at rest (`CUSTOMER_DATA_KEY`) and shown masked to the customer. The admin pays from the bank and records the UTR. The account is not verified with the bank.
