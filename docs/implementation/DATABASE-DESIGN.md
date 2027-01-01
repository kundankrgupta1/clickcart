# Database design

## Current schema

PostgreSQL 17, 25 tables, defined by the TypeORM entities in `apps/api/src/database/entities/`. The live schema matches the entities exactly; a TypeORM schema dry run on 2026-12-28 found no differences.

Money is stored as integer paise in `*_cents` columns (₹1 = 100). The name `cents` is historical; the meaning is INR paise.

Key relationships:

```text
categories 1─* subcategories
categories 1─* products ─* product_variants (sku unique) ─* warehouse_inventory *─1 warehouses
products   1─* product_images, product_reviews, product_questions
orders     1─* order_items, order_shipments (one per warehouse parcel), order_status_history
order_shipments 1─* order_items
inventory_logs: every stock movement (variant, warehouse, delta, reason, actor admin)
admins: staff; warehouse roles carry warehouse_id (CHECK)
users 1─* user_addresses, user_payment_methods, user_gift_cards (redeemed), wishlist_items, carts
```

## Schema management (since 2026-12-30, NFR-DB-001)

The schema changes **only** through versioned TypeORM migrations in `apps/api/src/database/migrations/`. `synchronize` is off everywhere: the app, the three seed scripts and `migrate-split-accounts.ts`. `DB_SYNC` is no longer read. Shared settings live in `src/database/db-options.ts`, and `src/database/data-source.ts` is the CLI entry. Applied migrations are recorded in the `typeorm_migrations` table.

| Command (in `apps/api`) | Does |
|---|---|
| `npm run migration:show` | Lists applied `[X]` and pending `[ ]` migrations |
| `npm run migration:run` | Applies pending migrations, each in its own transaction |
| `npm run migration:revert` | Undoes the latest migration with its `down()` |
| `npm run migration:generate -- src/database/migrations/<Name>` | Drafts a migration from entity changes. **Read it before running:** remove any DROP you did not intend. |

Safety:
- The app never runs migrations itself.
- `/api/v1/health/ready` returns 503 while any migration is pending.
- In production (`NODE_ENV=production`) the API refuses to start until migrations are applied.
- Seed scripts stop with a clear message when migrations are pending.

Rules for new migrations: additive first (add a column, backfill, then switch code). Every `down()` either undoes the change or refuses, with a comment saying why. Back up the database before running migrations in production.

**Fresh database:** `npm run migration:run` creates the full schema (baseline), then `npm run seed`.

## Changes by phase

| Phase | Change | Purpose |
|---|---|---|
| 0 | **None.** Payment expiry uses the existing `orders.created_at`, `status` and `payment_status`. | |
| 1 | `1798000000000-Baseline`: creates the 25-table schema on an empty database. On an existing one it only records itself; on a partial one it refuses. `down()` refuses, because it would drop everything. | Starting point for all later migrations. Verified 2026-12-30: running it in a scratch schema gives exactly the live schema (292 columns, 79 constraints, all indexes, 10 enum types), in a transaction that was rolled back. |
| 1 | `1798630485376-DropLeftoverSearchIndexes`: drops `idx_products_title_trgm` and `idx_products_brand_trgm`. `down()` recreates them. | Leftovers of the removed 25/26-12 search work; no entity declares them. Applied 2026-12-30; revert and re-apply both tested. |
| 1 | `1798631748853-GstInclusiveOrderSnapshot`: adds `order_items.discount_cents`, `tax_cents`, `tax_rate_bps`, plus `orders.discount_cents` and `orders.prices_include_tax` (default false, so old orders keep their old meaning). | Decision B2: listed prices include GST. Each order stores the GST worked out backwards from what was paid. |
| 1 | `1798632071814-VariantMrpBarcodeWeight`: adds `product_variants.mrp_cents`, `barcode` and `weight_grams` (all optional). Unique indexes: barcode (partial) and (product_id, attributes). Checks: price > 0, MRP ≥ price, weight > 0. | FR-SKU-002/003: per-SKU MRP, barcode and weight; one SKU per option combination. Existing rows were checked against every rule first. |
| 1 | `1798633126806-BusinessVerticals`: adds `categories.vertical` (unique when set) and `business_settings` (one row, id = 1, at least one vertical enabled). Backfill: clothing→fashion, electronics, cosmetics→beauty, home-decor, books. Toys, Shoes and Bags stay NULL. All five verticals start enabled, so the storefront is unchanged. | FR-BIZ-001: the existing root categories are the verticals. No new taxonomy. |
| 2 | `1798635024343-CollectionsAndStorefront`: new tables `collections`, `collection_products`, `storefront_pages`, `storefront_sections`, and enum types `collection_mode`, `publish_status`, `storefront_page_kind`, `storefront_section_layout`. No existing table changes. Seeds four published automatic collections (New arrivals, Best sellers, Top rated, Under ₹999), a draft home page, and a published page for each of the five verticals with their sections. `down()` drops only the new tables and types. | FR-MER-001, FR-STF-001/002. Sections store a small validated config (no HTML or CSS). A sponsored section must name its sponsor (check constraint). Applied 2026-12-30 after a backup. |

| 3 | `1798698645779-PricingTaxPromotions`: new tables `gst_registrations`, `hsn_codes`, `tax_rules`, `tax_rule_audit`, `promotions`, `promotion_redemptions`. New columns: `products.hsn_code`; `product_variants.hsn_code` and `hsn_override_reason`; `warehouses.gst_registration_id`; on `orders`: `coupon_code`, `shipping_discount_cents`, `promotion_snapshot`; on `order_items`: MRP, promotion, coupon share, and the tax snapshot (basis and reason, HSN, rule id, classification, supplier GSTIN and state, place of supply, taxable value, CGST, SGST, UTGST, IGST, cess). Checks: GSTIN matches its state code and PAN; HSN format; rate ranges; non-taxable rules have no rate; a verified rule names its verifier and notification; a SKU HSN override has a reason; promotion shape. Seeds nothing: no tax rates, no HSN codes. Old order rows keep NULLs. All the hand-written keys and checks are also declared on the entities, so `migration:generate` does not propose dropping them. | FR-PRC-001, FR-PRM-001, FR-TAX-001. Applied 2026-12-31 after a backup. |

`migration:generate` also proposes about 11 jsonb `SET DEFAULT` lines and a drop and recreate of `uq_product_variants_combination` (column-order only). Both are noise: remove them from every generated file.

### Phase 4: warehouse and inventory (2026-12-31)

Migrations `1798702878432-WarehouseInventoryTransfers` (additive) and `1798702878433-StockLedgerBackfill` (controlled backfill, own transaction).

- `warehouses`: `state_code` (GST code from the state name), `opens_at`, `closes_at`, `order_cutoff` (time, Indian time), `working_days` smallint[] (1 = Monday … 7 = Sunday; default Mon–Sat), `prep_days`, `daily_capacity` (informational), `logistics_providers` text[].
- `warehouse_holidays`: one row per closed date per warehouse (unique).
- `warehouse_inventory`: `damaged_qty`, `quarantined_qty`, `in_transit_qty` (all ≥ 0, `chk_warehouse_inventory_buckets`). `stock_qty` keeps its meaning (sellable on hand, reserved included), so available = stock − reserved is unchanged and `product_variants` totals still equal the sum of `stock_qty`/`reserved_qty`. Physical on site = stock + damaged + quarantined. In-transit is held at the destination.
- `inventory_logs`: `reserved_delta`, `damaged_delta`, `quarantined_delta`, `in_transit_delta`, `reference_type`, `reference_id`. `delta` is still the change of `stock_qty`. New change types: OPENING_BALANCE, MARKED_DAMAGED, QUARANTINED, QUARANTINE_RELEASED, WRITTEN_OFF, RETURN_RECEIVED, TRANSFER_RESERVED, TRANSFER_RELEASED, TRANSFER_OUT, TRANSFER_IN, TRANSFER_DISCREPANCY.
- `stock_operations`: idempotency key (scoped), operation, sha256 of the request, stored result.
- `stock_transfers`, `stock_transfer_items`, `stock_transfer_events`: workflow, per-SKU requested / dispatched / received / damaged / short counts (checked so they never exceed what was sent), GST treatment and document numbers fixed at dispatch, full history.
- Backfill: state codes for the 3 warehouses (27, 29, 07); reserved deltas on the 2 existing order movements; one OPENING_BALANCE movement for each of the 656 stock rows (7,609 units in, net of the one shipped unit), so every row now equals the sum of its movements. The 326 older movements without a warehouse are left as they are and are outside the check.

### Owner GST model and bulk import (2026-12-31)

Migration `1798709530698-ProductGstSlab` (additive, with a controlled backfill):

- `products.gst_rate_bps` smallint, null or one of 0, 500, 1200, 1800, 2800 (`chk_products_gst_slab`). `chk_products_hsn_format`: `hsn_code` is 4, 6 or 8 digits.
- The foreign keys `fk_products_hsn` and `fk_product_variants_hsn` are dropped, so HSN/SAC is free text. `down()` puts them back. `hsn_codes`, `tax_rules` and `tax_rule_audit` and their rows are kept.
- `gst_registrations`: `constitution`, `state_jurisdiction`, `central_jurisdiction` (nullable, as on the certificate).
- Backfill: a product gets the slab of the VERIFIED rule for its HSN code when every SKU's price falls in that one rule's band. Result: 146 active products set (20 at 0%, 25 at 5%, 101 at 18%), 14 not set (11 without an HSN code, 3 in a price-band gap).

Data change, not a migration (backup `clickcart-2026-12-31T-before-gop01`): registration 10KAKPK7555Q1ZX completed from the certificate; warehouse GOP-01 (Gopalganj Main Warehouse, 841427, state code 10, all categories, priority 40) created and linked to it.

Bulk import writes nothing new to the schema. Stock arrives as RESTOCK ledger rows with `reference_type = 'product_import'`.

### Phase 5: logistics (2026-12-31)

Migration `1798713058185-LogisticsPhase5`, applied, additive only:

- `logistics_settings` (one row): default and fallback provider, pickup and courier days, buffer (0–30), rate card (jsonb), unserviceable PIN prefixes, courier list, version. Seeded with the previous built-in rate card.
- `logistics_provider_accounts`: provider code (unique), enabled, encrypted credentials, masked credentials, pickup locations, last test result.
- `order_shipments`: estimated_dispatch_date, estimated_delivery_start, estimate_source (check INTERNAL_RULES / PROVIDER / FALLBACK), estimate_provider, estimate_calculated_at, estimate_rule_ref, logistics_mode (default MANUAL), logistics_provider, awb_source (check MANUAL_ENTRY / PROVIDER), awb_entered_by_admin_id, awb_entered_at.
- `pincode_serviceability_cache.rule_ref`.
- Backfill: the one existing parcel with an AWB (ORD-20261217-KDVZ2-S1) is marked MANUAL_ENTRY.

### Phase 6: payments (2026-12-31)

Migration `1798716639352-PaymentsPhase6` (applied after the backup `clickcart-2026-12-31T-before-phase6`):

- **Status enums.** `orders_status_enum` and `order_status_history_status_enum` gain PAYMENT_PENDING; every existing value is kept. The orders status default is now PAYMENT_PENDING.
- **`orders`.** New columns:
  - gateway_payment_id, paid_at;
  - payment_confirmed_via (check: CLIENT_CALLBACK / WEBHOOK);
  - payment_issue (check: PAID_AFTER_CANCELLATION / AMOUNT_MISMATCH).
- **`payment_events`.** Columns: provider, source, gateway_event_id, event_type, order_id, gateway order and payment ids, amount, currency, outcome, message, payload_sha256, received_at. A unique index on (provider, gateway_event_id) makes each webhook apply once.
- **`checkout_requests`.** Columns: scope, idempotency_key, request_sha256, order_id. Unique on (scope, idempotency_key).
- **Backfill.** Unpaid ORDER_PLACED orders become PAYMENT_PENDING; there were none (the only order is delivered and paid). paid_at is not guessed for old orders.
- **Down.** Turns PAYMENT_PENDING back into ORDER_PLACED before shrinking the enums.


### Business registration and sign-in (2027-01-01)

Migration `1798787686933-BusinessOnboarding` (applied after the backup `clickcart-2027-01-01T-before-onboarding`). Additive only:

- **`business_settings`** gains business_name, legal_name, username (unique when set, format check), constitution, contact_email, contact_phone, registered_address (jsonb: line1, line2, city, state, stateCode, pincode, country), gstin (unique when set), pan, website, registered_at, registered_by_admin_id.
- **`admins`** gains email_verified_at and password_changed_at; mobile unique when set (`uq_admins_phone`).
- **New `auth_otps`**: purpose (ONBOARDING_EMAIL, PASSWORD_RESET, EMAIL_CHANGE), email, admin_id, code_hash, expires_at, attempts, verified_at, consumed_at, request_ip, created_at; index on (purpose, email, created_at).
- **Backfills:**
  1. Admin mobiles rewritten to +91XXXXXXXXXX where they were valid Indian mobiles (before the unique index).
  2. The installation is marked registered because a Super Admin already exists.
  3. The business profile is filled from the one GST registration (Khushbu Enterprises, GSTIN 10KAKPK7555Q1ZX, Gopalganj, Bihar).
- **Down** drops everything added; mobiles stay in the +91 form.

### Phase 7: invoices (2027-01-01)

Migration `1798797255176-InvoicesPhase7` (applied after the backup `clickcart-2027-01-01T-before-phase7`). Additive only:

- **New `invoices`.**
  - Identity and links: invoice_number (unique, ≤16), financial_year, invoice_date, status, order_id, shipment_id (unique), warehouse_id, gst_registration_id.
  - Snapshots (jsonb): seller, bill_to, ship_to; is_b2b, place_of_supply_code, intra_state, reverse_charge.
  - Amounts: taxable, cgst, sgst, utgst, igst, cess and total cents; warnings.
  - Order and courier: order_number, order_date, courier_name, awb_number.
  - e-Invoice: irn_status, irn (unique), irn_ack_no, irn_ack_date, irn_signed_qr, irn_entered_by_admin_id, irn_entered_at.
  - issued_by_admin_id, created_at.
- **New `invoice_lines`**: line_no, kind (GOODS/SHIPPING), order_item_id, description, sku, hsn_code, quantity, unit price, discount, taxable, rate_bps, rate_basis (PRODUCT_SLAB/PROVISIONAL/COMPOSITE), tax components, total. Unique (invoice_id, line_no).
- **New `document_series`**: (series, financial_year) → last_number, the gap-free counter.
- **`business_settings`** gains invoice_prefix (default INV; backfilled KE), invoice_jurisdiction (backfilled from the registered city: Gopalganj), invoice_footer, e_invoicing_enabled (false), invoice_signature (bytea, not selected by default), its MIME type and update time.
- **`orders`** gains buyer_gstin and buyer_business_name.
- **Down** drops everything added.

### Phase 8: returns, refunds, credit notes, COD (2027-01-01)

Migration `1798807732265-ReturnsPhase8` (applied after the backup `clickcart-2027-01-01T-before-phase8`). Additive, with two controlled backfills:

- **New `return_requests`** (return_number, order, parcel, warehouse, user, status, resolution, reason, notes, who asked, policy override note, decision, rejection reason, pickup courier/AWB/tracking, inspection, replacement parcel, refund) and **`return_request_items`** (quantity, restocked, damaged, rejected, refund; check: the counts never exceed the quantity).
- **New `refunds`** (refund_number, order, return, reason, method RAZORPAY/BANK_TRANSFER/SANDBOX, status, amount > 0, gateway payment and refund ids (unique), bank account, bank reference (unique), credit note, failure reason, admins, times).
- **New `credit_notes`** and **`credit_note_lines`**, shaped like invoices, with the invoice they reverse (FK, restrict) and the e-invoice fields. Numbered from `document_series` (series CREDIT_NOTE).
- **New `customer_bank_accounts`** (one per user; holder name, encrypted account number, last 4, IFSC).
- **`products`**: returnable, replaceable (default true); default return_policy_days 7 and cod_allowed false. **Backfill 1:** the old values of all 240 products are copied to `phase8_product_policy_before`, then every product is set to 7 days, returnable, replaceable, COD off.
- **`order_shipments`**: delivered_at, kind (ORDER/REPLACEMENT), return_request_id. **Backfill 2:** delivered_at from the last DELIVERED tracking event (else updated_at).
- **`order_items`**: replacement_of_item_id. **`orders`**: refunded_cents, cod_collected_cents, cod_remittance_ref; payment provider COD; payment_confirmed_via allows COD_REMITTANCE.
- **Down** refuses while COD orders exist, restores the product values from the backup table, and drops everything added.
