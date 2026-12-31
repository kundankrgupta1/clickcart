# Requirements traceability

Requirement → code → database → API → frontend → test → status. IDs are from [MASTER-REQUIREMENTS.md](MASTER-REQUIREMENTS.md).

| ID | Code | DB | API | Frontend | Test | Status |
|---|---|---|---|---|---|---|
| FR-PAY-001 | `payments/razorpay.gateway.ts` `verifyPayment` | none | `POST /orders/:n/verify-payment` | `web/app/checkout/page.tsx` | registry spec (live) | **Done** (unit); browser flow with real keys not yet run |
| FR-PAY-002 | `orders.service.ts` `verifyPayment`, `orders.controller.ts` guard | none | same | `web/lib/api-client.ts` sends token | payment-safety spec; live 401 | **Done** |
| FR-PAY-003 | gateway constructor, `createOrder` early check | none | `POST /orders/checkout` 503 | Pay button shows "(test payment)" | registry spec (modes) | **Done** |
| FR-PAY-004 | `web/lib/razorpay.ts`, checkout page | none | | Razorpay Checkout with retry on dismiss | none (needs test keys) | **Built, externally unverified** |
| FR-INV-010 | `orders/unpaid-order-expiry.service.ts` | uses existing columns | none | Order page shows cancellation in the timeline | payment-safety spec (fakes) | **Done** (unit); not run against PostgreSQL |
| FR-ORD-001 | `orders/order-transitions.ts`, `updateStatus` | none | `PATCH /admin/orders/:id/status` 400 | `admin/app/orders/page.tsx` shows the reason and keeps the real status | transitions spec; live check | **Done** |
| FR-ORD-002 | same | none | same | same | transitions spec | **Done** |
| FR-ORD-003 | `trackOrder`, `findOrderForCustomer` | none | `GET /orders/track/:n`, `GET /orders/my/:n` | `web/components/storefront/OrderTrackingClient.tsx` | live check | **Done** |
| FR-ORD-004 | `generateOrderNumber` | none | | | type check | **Done** |
| FR-CUS-001 | `customer.service.ts` `issueGiftCard` | none | `POST /customer/gift-cards/issue` 403 | profile gift-card tab shows "coming soon" | live 401 only | **Done** |
| NFR-OPS-001 | `modules/health/*` | none | `GET /health`, `GET /health/ready` | | live check | **Done** |
| NFR-DB-001 | `database/db-options.ts`, `data-source.ts`, `migrations/*`, `health/migration-status.ts` | `typeorm_migrations`; baseline; index clean-up | `/health/ready` reports migrations | | migration-status spec; baseline verified against the live schema; revert tested | **Done** |
| FR-PAY-005 (B2) | `taxation/gst-inclusive.ts`, `createOrder` | GstInclusiveOrderSnapshot | checkout totals | cart, checkout, order page: "Prices include GST" | gst-inclusive spec | **Done**; 18% rate provisional until HSN data (B4) |
| FR-CAT-001 | `catalogue-rules.ts`, `categories.service.ts` `updateAttributes` and in-use guard | `attribute_schema` (existing) | `GET/PUT /admin/categories…` | `admin/app/attributes/page.tsx` | catalogue-rules spec | **Done** (unit, live SQL); UI not browser-tested |
| FR-CAT-002 | `checkSpecifications` in create and update | none | admin product create/update 400 | product editor (multi-select, units) | catalogue-rules spec | **Done** |
| FR-CAT-003 | `catalogue-filters.ts` | none | `GET /products/filters`, `filters` parameter | `web/app/products/page.tsx` sidebar | catalogue-rules spec; live | **Done**; sidebar not browser-tested |
| FR-SKU-001 | `generateCombinations`, `previewCombinations` | none | `POST /admin/products/variant-combinations` | `admin/components/VariantGenerator.tsx` | catalogue-rules spec | **Done** (unit); UI not browser-tested |
| FR-SKU-002 | `checkVariants`, unique indexes | VariantMrpBarcodeWeight | 400 or 409 on duplicates | variant table | catalogue-rules spec | **Done** |
| FR-SKU-003 | `effectiveMrpCents` | `mrp_cents` | variant fields | editor MRP column; product page | catalogue-rules spec | **Done** |
| FR-BIZ-001 | `modules/business/*`; checks in products, categories, cart, wishlist, banners, customer, orders | BusinessVerticals | `GET /business/verticals`, `GET/PUT /admin/business-settings` | admin Business Settings and onboarding; web header and footer from the API | business-settings spec; live switch-off test | **Done**; admin UI not browser-tested |
| FR-MER-001 | `modules/merchandising/collections.service.ts`, `product-pool.ts` | CollectionsAndStorefront | `/collections/:slug`, `/admin/collections…` | admin Collections; web `/collections/[slug]` | merchandising spec; live | **Done**; UI not browser-tested |
| FR-STF-001 | `storefront.service.ts`, `merchandising.controller.ts` | CollectionsAndStorefront | `/storefront/pages/:slug`, `/admin/storefront…` | admin Storefront Pages; web home, vertical pages, `components/storefront/*` | merchandising spec; live | **Done**; UI not browser-tested |
| FR-STF-002 | campaign pages, section dates | same | same | web `/campaigns/[slug]` | merchandising spec; live 404 | **Done**; UI not browser-tested |
| FR-PRC-001 | `promotions/pricing.service.ts`; `orders.service.ts` quote and createOrder | PricingTaxPromotions (order snapshots) | `POST /orders/quote`; checkout `expectedTotalCents` | web cart, checkout (CartQuote.tsx) | promotion-engine spec; integration run | **Done**, except scheduled price changes (use dated automatic offers); order writing and UI not run |
| FR-PRM-001 | `promotions/promotion-engine.ts`, `promotions.service.ts` | promotions, promotion_redemptions | `/admin/promotions…`, `/promotions/product/:id` | admin Promotions; web product offers, coupon field | promotion-engine spec; integration run | **Done**; UI not browser-tested |
| FR-TAX-001 | `taxation/gst-engine.ts`, `gst-states.ts`, `tax.service.ts`, `tax-admin.service.ts` | gst_registrations, hsn_codes, tax_rules, tax_rule_audit; snapshot columns | `/admin/tax/…`, `/tax/states` | admin GST & Tax; product editor HSN; web checkout state list | gst-engine spec; integration run | **Engine done.** Owner-supplied rates loaded 2026-12-31 (not reviewed by a tax professional); 149 products mapped. No warehouse in Bihar, so the CGST/SGST/IGST split is not determined yet. No e-invoice, IRN, e-way bill or GSTIN look-up. |
| FR-WHS-001 | `fulfillment/warehouse-calendar.ts`, `warehouses.service.ts` | warehouses calendar columns, warehouse_holidays | `/admin/warehouses/:id/holidays`, `/calendar` | admin Warehouses (form, Calendar panel) | warehouse-calendar spec | **Done** for data and preview; not yet used in delivery estimates (Phase 5); capacity is informational. GST link exists, but no warehouse is in Bihar. |
| FR-INV-001 | `warehouse-stock.service.ts` buckets; `wms-inventory.service.ts` | warehouse_inventory buckets, inventory_logs deltas | `/wms/inventory/damage`, `quarantine`, `inspect`, `write-off` | WMS Inventory "Condition" | Phase 4 integration run | **Done**; UI not browser-tested |
| FR-INV-002 | `stock-operations.service.ts`; ledger and `inventory-reconciliation.service.ts` | stock_operations; OPENING_BALANCE backfill | Idempotency-Key header; `/admin/inventory/reconciliation` | admin Stock transfers "Check stock ledger" | transfer-rules spec; integration run | **Done**; concurrent duplicate requests not load-tested |
| FR-INV-003 | `stock-transfers/` | stock_transfers, items, events | `/admin/stock-transfers…`, `/wms/transfers…` | admin Stock transfers; WMS Transfers | transfer-rules spec; integration run | **Done** for workflow and stock. Tax documents are recorded, not generated; transfer tax treatment needs a tax professional. |
| All other IDs | | | | | | Not started (see roadmap) |
