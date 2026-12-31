# Module boundaries

Clickcart is a modular monolith (NestJS). The logical modules in section 4 of the master requirements are mapped onto existing NestJS modules first. A new module is created only where a responsibility needs its own boundary.

| Logical module (master §4) | NestJS module today | Owns (tables) | Plan |
|---|---|---|---|
| auth, users and permissions | `auth`, `wms` (staff) | `users`, `admins` | Keep. |
| categories, attributes | `categories` | `categories`, `subcategories` | Keep. Attributes stay in `attribute_schema` until filtering needs indexed values (Phase 1). |
| catalogue, products, sku | `products` | `products`, `product_variants`, `product_images`, `product_reviews`, `product_questions` | Keep. SKU rules (generation, duplicate prevention) go in a `sku` service file inside `products`. |
| warehouses, inventory | `fulfillment` (`warehouses.*`, `warehouse-stock.service.ts`), `inventory` (read-only alerts and logs) | `warehouses`, `warehouse_inventory`, `inventory_logs` | `WarehouseStockService` stays the **only** writer of stock quantities. Stock transfers (Phase 4) go in this module too. |
| serviceability, delivery-estimation, fulfilment, logistics | `fulfillment` | `order_shipments` (shared with orders), `pincode_serviceability_cache` | Keep together for now. Split out `logistics` when the first real provider adapter lands (Phase 5). |
| cart | `cart` | `carts`, `cart_items` | Keep. |
| checkout, orders | `orders` | `orders`, `order_items`, `order_status_history` | Order state rules: `orders/order-transitions.ts` (Phase 0). Checkout quote (Phase 6). |
| payments | `payments` | none yet | The gateway registry stays. Webhooks and refunds (Phase 6 and 8). |
| storefront, merchandising | `hero-banners` | `hero_banners` | Grows into `storefront` only after owner decision B3. |
| pricing, promotions, taxation, invoicing | none | none | New modules in Phase 3 and 7. Each is a real boundary: separate rules, separate tables. |
| returns, refunds | none | none | New module in Phase 8. |
| customers | `customer`, `wishlist` | `user_*`, `wishlist_items` | Keep. |
| reporting | `analytics` | none (reads) | Keep. |
| health and operations | `health` (Phase 0) | none | New, small. |
| storage | `storage` | none (R2) | Keep. |

## Rules

- A controller does HTTP only: guards, DTO validation, and a call to one service method.
- Another module's tables are reached through its exported service, never through its repository. Today `orders` uses `ShipmentPlannerService`, `WarehouseStockService` and `ShipmentLifecycleService` from `fulfillment` this way.
- A stock change goes through `WarehouseStockService` inside the caller's transaction.
- No external call (payment gateway, courier, email) runs while a database transaction is open.
