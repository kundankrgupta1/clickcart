# Global Multi-Category E-Commerce Platform — Architecture & Folder Structure

## 1. System Architecture & Design Patterns

- **Monorepo Layout**: npm workspaces separating `apps/web` (Next.js App Router) and `apps/api` (NestJS Express REST API).
- **Backend Patterns (NestJS)**:
  - **Modular Clean Layering**: Controller (HTTP + DTO validation) -> Service (business rules, transactions) -> TypeORM Repository (persistence).
  - **Strategy Pattern for Payments**: `PaymentGatewayRegistry` routes checkout intents and signature verification to `RazorpayGateway` or `StripeGateway` behind a unified `PaymentGateway` interface.
  - **Adapter Pattern for Media Storage**: `R2StorageService` uses AWS SDK v3 S3Client configured for Cloudflare R2 (`S3_ENDPOINT`), generating presigned PUT URLs and public CDN URLs, with a safe local-dev mock URL adapter when R2 credentials are unset.
  - **Transactional Inventory Reservation**: Order placement executes inside a PostgreSQL `DataSource.transaction()` with pessimistic locking (`pessimistic_write`) on `product_variants` so concurrent checkouts never oversell stock, appending immutable rows to `inventory_logs`.
  - **Automated Low-Stock Detection**: Variant queries compare `stock_quantity <= low_stock_threshold`, powering admin restock badges and the dedicated "Restock Needed" notification panel.
  - **RBAC Security**: Passport JWT authentication + `RolesGuard` enforcing `@Roles('ADMIN')` on all `/api/v1/admin/*` routes.

## 2. Folder Structure

```text
d:\ecom\
├── package.json                          # Workspace scripts (dev, build, test, seed)
├── docker-compose.yml                    # Local PostgreSQL 16 + pgAdmin (optional)
├── docs/
│   ├── database-schema.sql               # Complete PostgreSQL DDL
│   └── architecture.md                   # System architecture & structure
├── apps/
│   ├── api/                              # NestJS (Express) REST Backend
│   │   ├── package.json
│   │   ├── tsconfig.json
│   │   ├── .env.example
│   │   └── src/
│   │       ├── main.ts                   # Bootstrap, CORS, ValidationPipe, Swagger
│   │       ├── app.module.ts
│   │       ├── common/
│   │       │   ├── decorators/roles.decorator.ts
│   │       │   ├── filters/http-exception.filter.ts
│   │       │   ├── guards/jwt-auth.guard.ts
│   │       │   ├── guards/roles.guard.ts
│   │       │   └── interceptors/response.interceptor.ts
│   │       ├── config/typeorm.config.ts
│   │       ├── database/
│   │       │   ├── entities/             # 12 TypeORM PostgreSQL entities
│   │       │   └── seed.ts               # Seeds 8 categories, products, variants, orders
│   │       └── modules/
│   │           ├── auth/                 # JWT login/register, profile, RBAC
│   │           ├── categories/           # 8 categories + dynamic attributeSchema
│   │           ├── products/             # Storefront search/filter + Admin CRUD + bulk variants
│   │           ├── inventory/            # Low-stock alerts, restock, audit logs
│   │           ├── storage/              # Cloudflare R2 presigned upload service
│   │           ├── cart/                 # Persistent user/guest shopping cart
│   │           ├── payments/             # Razorpay & Stripe Strategy adapters
│   │           ├── orders/               # Transactional checkout + tracking timeline + emails
│   │           └── analytics/            # Admin KPIs, charts, CSV & PDF sales reports
│   └── web/                              # Next.js (App Router) Frontend
│       ├── package.json
│       ├── next.config.ts
│       ├── tailwind.config.ts
│       ├── .env.example
│       ├── public/products/              # High-craft local SVG product studio assets
│       └── src/
│           ├── app/
│           │   ├── layout.tsx            # Root shell, Currency + Cart + Auth providers
│           │   ├── page.tsx              # Storefront home (categories, featured, trust bar)
│           │   ├── products/
│           │   │   ├── page.tsx          # Search & sidebar-filtered catalog
│           │   │   └── [slug]/page.tsx   # Dynamic PDP (gallery zoom, specs, A+, Q&A, reviews)
│           │   ├── cart/page.tsx
│           │   ├── checkout/page.tsx     # Guest/User checkout + Razorpay/Stripe flow
│           │   ├── orders/[orderNumber]/page.tsx  # Live visual 5-step tracking timeline
│           │   ├── auth/login/page.tsx
│           │   └── admin/
│           │       ├── layout.tsx        # Admin sidebar & RBAC gate
│           │       ├── page.tsx          # KPI cards, charts, Low-Stock Restock Panel
│           │       ├── products/
│           │       │   ├── page.tsx      # Inventory table + low-stock badges
│           │       │   ├── new/page.tsx  # Dynamic category-adaptive creation wizard
│           │       │   └── [id]/edit/page.tsx
│           │       ├── orders/page.tsx   # Order fulfillment, tracking # & notifications
│           │       └── reports/page.tsx  # Date/category filters + CSV/PDF export
│           ├── components/
│           │   ├── ui/                   # Shadcn-style accessible primitives
│           │   ├── layout/               # Header (instant search, currency), Footer, CartDrawer
│           │   ├── storefront/           # ProductCard, GalleryZoom, VariantPicker, APlusSection
│           │   └── admin/                # DynamicProductForm, VariantMatrix, Charts, RestockPanel
│           ├── context/                  # CurrencyContext, CartContext, AuthContext
│           └── lib/                      # Typed API client, currency formatter, category schemas
```
