# Module dependency map

Arrows point from a module to what it depends on. Planned modules are marked *(planned)*.

```text
orders ──► fulfillment (planner, stock, shipment lifecycle)
   │  └──► payments (gateway registry)
   └──► auth (guards)

health ──► (DataSource only)

wms ──► fulfillment (stock, shipment lifecycle)
    └──► auth

cart ──► products (variant lookup)
products ──► categories (attribute schema)
fulfillment ──► (warehouses, inventory tables only)
analytics ──► reads orders, products, inventory
customer ──► orders (buy-again), products

pricing *(planned)*   ──► products
promotions *(planned)* ──► pricing, categories
taxation *(planned)*  ──► products (HSN), warehouses (GST registration)
checkout quote *(planned, in orders)* ──► pricing, promotions, taxation, fulfillment
invoicing *(planned)* ──► orders, taxation snapshots
returns *(planned)*   ──► orders, fulfillment (stock), payments (refunds), invoicing (credit notes)
```

There are no cycles today, and the planned modules keep it that way: `taxation`, `pricing` and `promotions` never import `orders`. Checkout calls them; they do not call back.

Build order follows from this: pricing, then taxation, then the checkout quote, then invoicing, then returns. See [IMPLEMENTATION-ROADMAP.md](IMPLEMENTATION-ROADMAP.md).
