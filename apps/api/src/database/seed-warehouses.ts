import 'reflect-metadata';
import * as fs from 'fs';
import * as path from 'path';
import { DataSource } from 'typeorm';
import * as entities from './entities';
import { Category, Product, ProductVariant, Subcategory, Warehouse, WarehouseInventory } from './entities';
import { MIGRATION_OPTIONS } from './db-options';
import { pendingMigrations } from '../modules/health/migration-status';

/**
 * Multi-warehouse seed (idempotent; safe to re-run):
 *  1. Upserts 3 fulfilment centres (Delhi 110001, Mumbai 400001, Bengaluru 560001).
 *  2. Gives products a realistic shipping profile per category (weight, L×B×H, fragile,
 *     COD, prep days), only where the product still has the untouched column defaults.
 *  3. Backfills warehouse_inventory from each variant's existing stock, split across the
 *     warehouses that support its category. Totals are unchanged; variants that already
 *     have warehouse rows are skipped.
 *
 * Run: npm run seed:warehouses --workspace=apps/api
 */

interface WarehouseSeed {
  code: string;
  name: string;
  addressLine: string;
  city: string;
  state: string;
  pincode: string;
  latitude: number;
  longitude: number;
  priority: number;
  /** Category slugs; empty = all categories. */
  categorySlugs: string[];
}

const WAREHOUSES: WarehouseSeed[] = [
  {
    code: 'DEL-01',
    name: 'Delhi Fulfilment Centre',
    addressLine: 'Plot 14, Connaught Place Inner Circle',
    city: 'New Delhi',
    state: 'Delhi',
    pincode: '110001',
    latitude: 28.6328,
    longitude: 77.2197,
    priority: 10,
    categorySlugs: [],
  },
  {
    code: 'BOM-01',
    name: 'Mumbai Fulfilment Centre',
    addressLine: 'Unit 3, Ballard Estate, Fort',
    city: 'Mumbai',
    state: 'Maharashtra',
    pincode: '400001',
    latitude: 18.9388,
    longitude: 72.8354,
    priority: 20,
    categorySlugs: [],
  },
  {
    // Smaller site: does not stock apparel (it ships from DEL / BOM).
    code: 'BLR-01',
    name: 'Bengaluru Fulfilment Centre',
    addressLine: 'Bay 7, MG Road Logistics Park',
    city: 'Bengaluru',
    state: 'Karnataka',
    pincode: '560001',
    latitude: 12.9766,
    longitude: 77.5993,
    priority: 30,
    categorySlugs: ['electronics', 'cosmetics', 'home-decor', 'books'],
  },
];

interface ShippingProfile {
  deadWeightGrams: number;
  lengthCm: number;
  breadthCm: number;
  heightCm: number;
  isFragile: boolean;
  codAllowed: boolean;
  minPrepDays: number;
}

const CATEGORY_PROFILES: Record<string, ShippingProfile> = {
  clothing: { deadWeightGrams: 350, lengthCm: 30, breadthCm: 25, heightCm: 4, isFragile: false, codAllowed: true, minPrepDays: 1 },
  electronics: { deadWeightGrams: 600, lengthCm: 20, breadthCm: 15, heightCm: 8, isFragile: true, codAllowed: true, minPrepDays: 2 },
  cosmetics: { deadWeightGrams: 250, lengthCm: 12, breadthCm: 8, heightCm: 8, isFragile: true, codAllowed: true, minPrepDays: 1 },
  'home-decor': { deadWeightGrams: 1800, lengthCm: 35, breadthCm: 30, heightCm: 25, isFragile: true, codAllowed: true, minPrepDays: 2 },
  books: { deadWeightGrams: 450, lengthCm: 24, breadthCm: 16, heightCm: 4, isFragile: false, codAllowed: true, minPrepDays: 1 },
};

const SUBCATEGORY_PROFILES: Record<string, Partial<ShippingProfile>> = {
  televisions: { deadWeightGrams: 14000, lengthCm: 110, breadthCm: 70, heightCm: 15, minPrepDays: 3 },
  'laptops-tablets': { deadWeightGrams: 2500, lengthCm: 40, breadthCm: 30, heightCm: 8 },
  mobiles: { deadWeightGrams: 450, lengthCm: 18, breadthCm: 10, heightCm: 7 },
};

/** COD is switched off for high-value items (fraud / RTO risk), as most D2C brands do. */
const COD_MAX_PRICE_CENTS = 5_000_000; // ₹50,000

/** Deterministic 32-bit FNV-1a hash so re-runs and reviews give the same split. */
function hash(value: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < value.length; i++) {
    h ^= value.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** Split `total` units across `n` warehouses: ~1 in 4 SKUs sits in one site only. */
function splitStock(total: number, n: number, seed: number): number[] {
  const shares = new Array(n).fill(0);
  if (n === 1 || seed % 4 === 0) {
    shares[seed % n] = total;
    return shares;
  }
  const weights = n === 2 ? [0.6, 0.4] : [0.5, 0.3, 0.2];
  let assigned = 0;
  for (let i = 0; i < n; i++) {
    const idx = (seed + i) % n;
    const qty = i === n - 1 ? total - assigned : Math.floor(total * weights[i]);
    shares[idx] = qty;
    assigned += qty;
  }
  return shares;
}

function loadEnv() {
  const envPath = path.resolve(process.cwd(), '.env');
  if (!fs.existsSync(envPath)) return;
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([^#=]+?)\s*=\s*(.*)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2];
  }
}

function buildDataSource() {
  const sslEnabled = process.env.DB_SSL === 'true';
  const certPath = process.env.DB_CERT;
  const ssl = sslEnabled
    ? certPath && fs.existsSync(path.resolve(certPath))
      ? { rejectUnauthorized: true, ca: fs.readFileSync(path.resolve(certPath), 'utf8') }
      : { rejectUnauthorized: false }
    : false;
  const common = {
    type: 'postgres' as const,
    ssl,
    entities: Object.values(entities).filter((e) => typeof e === 'function'),
    ...MIGRATION_OPTIONS, // schema comes from migrations, never synchronize
  };
  return new DataSource(
    process.env.DB_HOST
      ? {
          ...common,
          host: process.env.DB_HOST,
          port: Number(process.env.DB_PORT || 5432),
          username: process.env.DB_USER || 'postgres',
          password: process.env.DB_PASSWORD || '',
          database: process.env.DB_NAME || 'ecom_db',
        }
      : { ...common, url: process.env.DATABASE_URL || 'postgresql://ecom_user:ecom_password@localhost:5432/ecom_db' },
  );
}

async function run() {
  loadEnv();
  const dataSource = buildDataSource();
  await dataSource.initialize();
  const pending = await pendingMigrations(dataSource);
  if (pending.length) {
    throw new Error(`Run "npm run migration:run" first. Pending: ${pending.join(', ')}`);
  }
  console.log('Connected. Seeding warehouses, shipping profiles and warehouse stock...');

  await dataSource.transaction(async (manager) => {
    const categories = await manager.find(Category);
    const categoryIdBySlug = new Map(categories.map((c) => [c.slug, c.id]));
    const categorySlugById = new Map(categories.map((c) => [c.id, c.slug]));

    // 1. Warehouses (upsert by code)
    const warehouses: Warehouse[] = [];
    for (const seed of WAREHOUSES) {
      const supportedCategories = seed.categorySlugs
        .map((s) => categoryIdBySlug.get(s))
        .filter((id): id is string => Boolean(id));
      const existing = await manager.findOne(Warehouse, { where: { code: seed.code } });
      const values = {
        name: seed.name,
        code: seed.code,
        addressLine: seed.addressLine,
        city: seed.city,
        state: seed.state,
        pincode: seed.pincode,
        latitude: String(seed.latitude),
        longitude: String(seed.longitude),
        priority: seed.priority,
        isActive: true,
        supportedCategories,
      };
      warehouses.push(await manager.save(Warehouse, existing ? { ...existing, ...values } : manager.create(Warehouse, values)));
      console.log(`  ${existing ? 'updated' : 'created'} warehouse ${seed.code} (${seed.city} ${seed.pincode})`);
    }
    warehouses.sort((a, b) => a.code.localeCompare(b.code));

    // 2. Shipping profiles (only untouched products)
    const subcategories = await manager.find(Subcategory);
    const subSlugById = new Map(subcategories.map((s) => [s.id, s.slug]));
    const products = await manager.find(Product, { relations: ['variants'] });
    let profiled = 0;
    for (const p of products) {
      const untouched =
        p.deadWeightGrams === 500 && p.lengthCm === 20 && p.breadthCm === 15 && p.heightCm === 5;
      if (!untouched) continue;
      const base = CATEGORY_PROFILES[categorySlugById.get(p.categoryId) ?? ''];
      if (!base) continue;
      const profile = { ...base, ...(p.subcategoryId ? SUBCATEGORY_PROFILES[subSlugById.get(p.subcategoryId) ?? ''] : {}) };
      const maxPrice = Math.max(p.basePriceCents, ...(p.variants ?? []).map((v) => v.priceCents));
      profile.codAllowed = profile.codAllowed && maxPrice <= COD_MAX_PRICE_CENTS;
      await manager.update(Product, p.id, profile);
      profiled++;
    }
    console.log(`  shipping profile set on ${profiled} product(s)`);

    // 3. Backfill warehouse stock from variant totals
    const covered = new Set(
      (await manager.find(WarehouseInventory, { select: { variantId: true } })).map((r) => r.variantId),
    );
    const variants = await manager.find(ProductVariant, { relations: ['product'] });
    const perWarehouse = new Map<string, number>();
    let backfilled = 0;
    let skipped = 0;

    for (const v of variants) {
      if (covered.has(v.id)) {
        skipped++;
        continue;
      }
      if (v.stockQuantity <= 0) continue;
      const eligible = warehouses.filter(
        (w) => !w.supportedCategories.length || w.supportedCategories.includes(v.product.categoryId),
      );
      if (eligible.length === 0) continue;

      const seed = hash(v.id);
      const shares = splitStock(v.stockQuantity, eligible.length, seed);
      // Existing reservations (if any) go to the warehouse holding the most units.
      const reserveIdx = shares.indexOf(Math.max(...shares));
      for (let i = 0; i < eligible.length; i++) {
        if (shares[i] <= 0) continue;
        const reserved = i === reserveIdx ? Math.min(v.reservedQuantity, shares[i]) : 0;
        await manager.insert(WarehouseInventory, {
          warehouseId: eligible[i].id,
          variantId: v.id,
          productId: v.productId,
          stockQty: shares[i],
          reservedQty: reserved,
          shelfLocation: `${String.fromCharCode(65 + (seed % 8))}-${String((seed >> 3) % 20 + 1).padStart(2, '0')}-${String((seed >> 8) % 6 + 1).padStart(2, '0')}`,
        });
        perWarehouse.set(eligible[i].code, (perWarehouse.get(eligible[i].code) ?? 0) + shares[i]);
      }
      backfilled++;
    }

    console.log(`  backfilled ${backfilled} SKU(s) into warehouses (${skipped} already had warehouse stock)`);
    for (const [code, units] of [...perWarehouse.entries()].sort()) {
      console.log(`    ${code}: +${units} units`);
    }
  });

  await dataSource.destroy();
  console.log('Warehouse seed complete.');
}

run().catch((err) => {
  console.error('Warehouse seed failed:', err);
  process.exit(1);
});
