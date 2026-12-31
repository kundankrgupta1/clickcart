import 'reflect-metadata';
import * as fs from 'fs';
import * as path from 'path';
import { DataSource } from 'typeorm';
import * as bcrypt from 'bcryptjs';
import * as entities from './entities';
import { Admin, AdminRole } from './entities';
import { CORE_CATEGORIES } from '../modules/categories/category-schemas';
import { syncCoreCategories } from '../modules/categories/sync-core-categories';
import { MIGRATION_OPTIONS } from './db-options';
import { pendingMigrations } from '../modules/health/migration-status';

/**
 * Initializes required structural data in PostgreSQL:
 * 1. The 5 core product categories and their dynamic attribute schemas.
 * 2. An initial Admin account only if SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD are provided.
 * Contains zero dummy products, reviews, or orders.
 */
async function runSeed() {
  const envPath = path.resolve(process.cwd(), '.env');
  if (fs.existsSync(envPath)) {
    for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
      const m = line.match(/^\s*([^#=]+?)\s*=\s*(.*)\s*$/);
      if (m && !process.env[m[1]]) {
        process.env[m[1]] = m[2];
      }
    }
  }

  const sslEnabled = process.env.DB_SSL === 'true';
  const certPath = process.env.DB_CERT;
  const ssl = sslEnabled
    ? certPath && fs.existsSync(path.resolve(certPath))
      ? { rejectUnauthorized: true, ca: fs.readFileSync(path.resolve(certPath), 'utf8') }
      : { rejectUnauthorized: false }
    : false;

  const dataSource = new DataSource(
    process.env.DB_HOST
      ? {
          type: 'postgres',
          host: process.env.DB_HOST,
          port: Number(process.env.DB_PORT || 5432),
          username: process.env.DB_USER || 'postgres',
          password: process.env.DB_PASSWORD || '',
          database: process.env.DB_NAME || 'ecom_db',
          ssl,
          entities: Object.values(entities).filter((e) => typeof e === 'function'),
          ...MIGRATION_OPTIONS, // schema comes from migrations, never synchronize
        }
      : {
          type: 'postgres',
          url: process.env.DATABASE_URL || 'postgresql://ecom_user:ecom_password@localhost:5432/ecom_db',
          ssl,
          entities: Object.values(entities).filter((e) => typeof e === 'function'),
          ...MIGRATION_OPTIONS, // schema comes from migrations, never synchronize
        },
  );

  await dataSource.initialize();

  const pending = await pendingMigrations(dataSource);

  if (pending.length) {

    throw new Error(`Run "npm run migration:run" first. Pending: ${pending.join(', ')}`);

  }
  console.log('Connected to PostgreSQL for schema/category initialization...');

  const sync = await syncCoreCategories(dataSource.manager);
  console.log(`Synced ${CORE_CATEGORIES.length} core categories and their subcategories.`);
  if (sync.retiredCategorySlugs.length) {
    console.log(
      `Deactivated retired categories: ${sync.retiredCategorySlugs.join(', ')} (${sync.archivedProducts} products archived).`,
    );
  }

  const adminEmail = process.env.SEED_ADMIN_EMAIL?.trim().toLowerCase();
  const adminPassword = process.env.SEED_ADMIN_PASSWORD;
  if (adminEmail && adminPassword) {
    // Internal accounts live in `admins` (separate from storefront `users`).
    const adminRepo = dataSource.getRepository(Admin);
    const existing = await adminRepo.findOne({ where: { email: adminEmail } });
    if (!existing) {
      await adminRepo.save(
        adminRepo.create({
          email: adminEmail,
          passwordHash: await bcrypt.hash(adminPassword, 10),
          name: process.env.SEED_ADMIN_NAME || 'Store Administrator',
          role: AdminRole.SUPER_ADMIN,
          warehouseId: null,
        }),
      );
      console.log(`Created super admin: ${adminEmail}`);
    }
  }

  await dataSource.destroy();
  console.log('Initialization complete.');
}

runSeed().catch((err) => {
  console.error('Initialization failed:', err);
  process.exit(1);
});
