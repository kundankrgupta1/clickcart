# Clickcart Commerce — Global Multi-Category E-Commerce Platform

Production-ready monorepo with **three strictly separated applications**:
1. **`apps/web` (`http://localhost:3000`)** — Standalone Customer Storefront (Next.js App Router, TypeScript, Tailwind CSS). Zero admin UI or seller routes exposed to shoppers.
2. **`apps/admin` (`http://localhost:3001`)** — Dedicated Seller & Admin Operations Console (Next.js App Router, protected by `ADMIN` role authentication).
3. **`apps/api` (`http://localhost:4000`)** — NestJS (Express, TypeORM, PostgreSQL) REST API with Swagger docs (`/api/docs`).

## Architecture & Schema Docs
- **PostgreSQL Schema:** [docs/database-schema.sql](docs/database-schema.sql)
- **System Architecture & Folder Tree:** [docs/architecture.md](docs/architecture.md)

## Quick Start

### 1. Configure Environment Variables
Copy the example env files (never commit `.env` or `certs/*.pem`):
```powershell
Copy-Item apps\api\.env.example apps\api\.env
Copy-Item apps\web\.env.example apps\web\.env.local
Copy-Item apps\admin\.env.example apps\admin\.env.local
```

### 2. Install, Seed & Run
```powershell
npm install
npm run seed
npm run dev:api
npm run dev:web
npm run dev:admin
```

### Seeded Accounts
- **Admin Console (`http://localhost:3001`):** `admin@Clickcartcommerce.com` / `Admin@12345`
- **Customer Storefront (`http://localhost:3000`):** `alex@example.com` / `Customer@12345`
- **Sample Live Order Tracker:** `http://localhost:3000/orders/ORD-20261210-DEMO1`
