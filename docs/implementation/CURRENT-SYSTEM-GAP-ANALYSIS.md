# Current system gap analysis

Assessed 2026-12-30 against the source code in this working tree (branch `feature/multi-vertical-storefront`, uncommitted changes on top of `f6bf99b`).

`docs/system-discovery/` and `AGENTS.md` do not exist in this tree. The system-discovery audit was removed on 2026-12-28 at the owner's request, together with the multi-vertical work built on 2026-12-25 and 2026-12-26. So this assessment comes from reading the code, and every finding below was checked in the source.

## 1. What exists today

| Area | Where | State |
|---|---|---|
| Customer auth (JWT) | `api/modules/auth` (`auth.*`) | Works. Customers live in `users`. |
| Staff auth | `api/modules/auth` (`admin-auth.*`, `admin-accounts.*`), table `admins` | Works. Roles: SUPER_ADMIN, ADMIN (central); MANAGER, INVENTORY, PICKER, PACKER, DISPATCHER (warehouse). A CHECK constraint ties warehouse roles to one warehouse. SUPER_ADMIN can reset other admins' passwords. |
| Categories | `api/modules/categories`, tables `categories`, `subcategories` | Two levels. Each category and subcategory carries an `attribute_schema` JSON list (key, type, label, options, required, variantAxis, group). The five core categories (Clothing, Electronics, Cosmetics, Home & Decor, Books) are kept in step by `syncCoreCategories`. |
| Products and variants | `api/modules/products`, tables `products`, `product_variants`, `product_images` | A product has many variants. Each variant has a unique `sku`, `attributes` (JSON), `price_cents`, an active flag, and rolled-up `stock_quantity` and `reserved_quantity`. Products have MRP (`compare_at_cents`), specifications, highlights, A+ content, and shipping dimensions and weight. |
| Warehouses and stock | `api/modules/fulfillment` (`warehouses.*`, `warehouse-stock.service.ts`), tables `warehouses`, `warehouse_inventory`, `inventory_logs` | Per-warehouse, per-variant `stock_qty` / `reserved_qty`, with CHECKs (non-negative, reserved ≤ stock). `WarehouseStockService` is the single writer: guarded updates, row locks, and variant rollups in the same transaction, with each movement logged. |
| Serviceability and delivery estimate | `fulfillment/serviceability.service.ts`, `delivery.service.ts`, `logistics/`, `pincode_serviceability_cache` | Internal, rule-based. Pincode validity, a zone estimate from the warehouse and destination pincode, chargeable weight and a rate card. Cached in Valkey when configured. |
| Warehouse allocation and split shipments | `shipment-planner.service.ts`, `warehouse-selector.service.ts` | Allocates each line to the nearest warehouse that has stock, allows split parcels, and prices each parcel. The candidate rows are locked at checkout. |
| Checkout and orders | `api/modules/orders`, tables `orders`, `order_items`, `order_shipments`, `order_status_history` | One transaction: plan, reserve stock, then write the order, its shipments and lines. Each line snapshots the unit price. A status cascade moves the shipments, and a carrier webhook (shared secret, compared in constant time) rolls the order status up from its parcels. |
| Payments | `api/modules/payments` | Gateway registry with Razorpay only. Server-created Razorpay order and HMAC signature check, **but see the critical issues below**. |
| WMS | `api/modules/wms`, `apps/wms` | Pick → pack → dispatch for the staff member's own warehouse only (`WmsAccessGuard`), plus stock inward and adjustments, and staff management for managers. Only PAID orders appear. |
| Storefront content | `api/modules/hero-banners`, table `hero_banners` | Hero banners linking to a category, a brand or a product list. |
| Customer account | `api/modules/customer` | Addresses, saved payment methods (display only), gift-card wallet, activity, buy-again. |
| Reviews, Q&A, wishlist, cart | `products`, `wishlist`, `cart` modules | Work. |
| Admin app | `apps/admin` | Products (create/edit), orders, warehouses, warehouse stock, banners, reports, admin accounts. |
| Storefront | `apps/web` | Home, category, product, cart, checkout, order tracking, account. |
| Schema management | `config/typeorm.config.ts` | TypeORM `synchronize` driven by `DB_SYNC` (default `true`). There are no migrations. `.env` currently sets `DB_SYNC=false`; the live schema matches the entities exactly (verified 2026-12-28). |
| Tests | `api` jest | 3 suites, 23 tests, all passing (products service, fulfilment planner and stock, payment registry). No integration or E2E tests. Web, admin and WMS have none. |

## 2. Critical issues (section 29 of the master requirements), revalidated

| # | Issue | Present? | Evidence |
|---|---|---|---|
| C1 | Simulated storefront payment verification | **Yes** | `web/src/app/checkout/page.tsx` always posts `{ sandboxVerified: 'true' }`. Without Razorpay keys, `razorpay.gateway.ts` accepts that, or any non-empty `razorpayPaymentId`. No real Razorpay Checkout is shown to the customer. |
| C2 | Public payment verification endpoint | **Yes** | `POST /api/v1/orders/:orderNumber/verify-payment` has no guard. Anyone can mark any order FAILED with a bad payload. The signature is not tied to the order's own Razorpay order id (`paymentReference`), so a valid signature from one order can mark another order PAID. The compare is not constant-time. |
| C3 | Unpaid orders keep stock reserved forever | **Yes** | No scheduler or expiry anywhere in the API. A PENDING order's reservation is held until an admin cancels it. |
| C4 | Unrestricted admin order status changes | **Yes** | `orders.service.ts updateStatus` assigns `dto.status` unconditionally: DELIVERED → ORDER_PLACED, CANCELLED → SHIPPED, or shipping an unpaid order are all accepted. |
| C5 | Public tracking exposes personal data | **Yes** | `GET /api/v1/orders/track/:orderNumber` (public) returns the customer name, email, full shipping address and phone. Order numbers are `ORD-YYYYMMDD-` plus 5 characters from `Math.random`. |
| C6 | Unauthorised gift-card issue | **Yes** | `POST /api/v1/customer/gift-cards/issue` lets any signed-in customer mint a card worth up to ₹50,000 into their own wallet, with no payment. Codes come from `Math.random`. |
| C7 | No returns or refunds | **Yes** | No return entities or endpoints. `PaymentStatus.REFUNDED` exists but nothing sets it. |
| C8 | Flat 18% GST | **Yes** | `orders.service.ts` adds `round(subtotal × 0.18)` on top of the price, and `web/.../checkout/page.tsx` repeats it client-side. There are no HSN codes, no rate per product and no CGST/SGST/IGST split. |
| C9 | No invoices | **Yes** | No invoice entities or numbering, and no PDF. |
| C10 | No health checks or monitoring | **Yes** | No health endpoint, no request IDs, no structured logging. No rate limiting on login either. |

Other issues found during the review:

- **Price semantics are not defined.** `base_price_cents` and `price_cents` hold paise. Checkout treats them as tax-exclusive and adds 18% on top, while the storefront shows them as the selling price. A decision is needed (section 4, B2).
- **Single payment provider path.** No Razorpay webhook, so a payment captured after the customer closed the tab is never recorded.
- **Synchronize-based schema.** With `DB_SYNC=true`, any entity edit rewrites the live schema on start. This already caused data loss on 2026-12-28. Migrations are needed before large schema work (section 4, B1).

## 3. Requirement mapping (master requirements → current code)

Legend: **Done** = works end to end, **Partial** = exists but misses stated requirements, **Missing** = no implementation.

| Requirement area (section) | Status | Notes |
|---|---|---|
| Business configuration, verticals (§5) | Missing | Removed on 2026-12-28 at the owner's request. Needs an owner decision before it is rebuilt (section 4, B3). |
| Catalogue, category attributes (§6) | Partial | `attribute_schema` per category and subcategory drives the admin product form. No filterable flag, no measurement type, no attribute-based storefront filters, no guided six-step workflow. |
| SKU management (§7) | Partial | Variants with unique SKU and price. No MRP, barcode or weight override per SKU, and no combination generator with preview and disable. |
| Collections (§8) | Missing | |
| Storefront pages, campaigns (§9) | Partial | Hero banners only (category, brand or product-list destination). No landing pages, sections, scheduling or campaigns. |
| Pricing (§10) | Partial | Backend-resolved prices, paise integers, order line snapshot. No scheduled or promotional prices, no MRP/price check, no inclusive/exclusive tax semantics. |
| Promotions (§11) | Missing | |
| Warehouses (§12) | Partial | Code, address, pincode, coordinates, priority, active, supported categories, staff binding. No GST registration link, operating hours, cutoff, working days or capacity. |
| Inventory (§13) | Partial (strong core) | Single writer, guarded, logged, with CHECKs. Missing: reservation expiry (C3), damaged/quarantine/in-transit buckets, idempotency keys on movements, a reconciliation job. |
| Pincode serviceability (§14) | Partial | Internal rules and zones. No verified postal master and no admin-configurable rules per origin and destination. |
| Fulfilment allocation (§15) | Partial | Nearest-with-stock plus split. One strategy only; no GST-registration eligibility; no reassignment workflow. |
| Logistics integration (§16) | Partial | Carrier webhook and manual tracking entry. No provider interface or adapters, and no credential storage. |
| Delivery estimation (§17) | Partial | Zone-based estimate range. No warehouse calendar, cutoff or holidays; estimate source not stored. |
| GST and tax (§18) | Missing | Flat 18% (C8). Needs verified HSN and rate data from a tax professional. |
| Cart and checkout (§19) | Partial | Server-priced, transactional. No checkout quote, no idempotency key, and the payment call happens after commit with no compensation. |
| Orders (§20) | Partial | Order and shipment statuses are separate, with history. No transition rules (C4); no payment-pending state distinct from placed. |
| Payments (§21) | Partial, unsafe | C1, C2; no webhook, refunds or reconciliation. |
| Invoicing (§22) | Missing | C9. |
| WMS operations (§23) | Partial (strong core) | Pick, pack, dispatch, scoped. No SKU scan check, labels, invoices or returns receipt. |
| Stock transfers (§24) | Missing | |
| Returns, refunds, credit notes (§25) | Missing | C7. |
| Onboarding (§26) | Missing | |
| Admin UX (§27) | Partial | Flat navigation; no grouping. |
| Security (§28) | Partial | Good role guards and warehouse scoping; C2, C5, C6, C10 open. |
| Reliability (§32) | Missing | No health checks, jobs, request IDs or outbox. |
| Testing (§33) | Partial | 23 unit tests; none of the 35 mandatory scenarios beyond planner basics. |

## 4. Blockers and decisions needed from the owner

| Id | Decision | Why it matters | Default if no answer |
|---|---|---|---|
| B1 | **Decided 2026-12-30: yes, done.** Move from `synchronize` to TypeORM migrations before any schema change. | `synchronize` drops columns that an entity no longer declares. It destroyed data once already. | Phase 1 starts with a baseline migration generated from the current schema; `DB_SYNC` stays `false`. |
| B2 | Are catalogue prices GST-inclusive (usual for Indian B2C) or exclusive? | Today checkout adds 18% on top of the shown price, so the customer pays more than the listed price. | Do not change it until decided. It is recorded as an open risk. |
| B3 | **Decided 2026-12-30:** the old work stays out; a fresh build is wanted (scope to confirm). Rebuild business verticals (§5)? | The owner had the previous vertical, taxonomy and CMS work removed on 2026-12-28. | Not started until the owner confirms. |
| B4 | GST rates and HSN codes | Section 18 forbids AI-assumed rates. | Tax engine built with an empty rule table; flat 18% stays until verified data is loaded. |
| B5 | Payment pending window | How long stock stays reserved for an unpaid order. | 30 minutes (`ORDER_PAYMENT_TTL_MINUTES`). |

## 5. Critical risks

1. **Free orders and free money (C1, C2, C6).** In production today, a customer can get an order marked PAID or mint gift-card value without paying. These are fixed first (Phase 0).
2. **Stock lock-up (C3).** Abandoned checkouts reserve stock forever, so items show out of stock while unsold.
3. **Tax non-compliance (C8, C9).** No legally valid invoice can be produced today. This blocks a production launch regardless of the other work.
4. **Schema drift (B1).** Accidental data loss on restart while `DB_SYNC=true`.
5. **No refunds path (C7).** Captured payments for cancelled orders must be refunded by hand in the Razorpay dashboard.
