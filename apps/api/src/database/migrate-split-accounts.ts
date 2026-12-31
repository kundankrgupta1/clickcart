import 'reflect-metadata';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { DataSource, QueryRunner } from 'typeorm';
import * as entities from './entities';

/**
 * One-off migration to the 2-table account model:
 *   users  — storefront customers only (role column removed)
 *   admins — SUPER_ADMIN / ADMIN and warehouse team (MANAGER, INVENTORY, PICKER, PACKER, DISPATCHER)
 *
 *   npm run migrate:accounts -- --plan      show what would change, touch nothing
 *   npm run migrate:accounts -- --apply     migrate data (one transaction), then sync the schema
 *
 * Data steps (single transaction, safe to re-run: it is skipped once users.role is gone):
 *  1. back up legacy ADMIN / WAREHOUSE users and warehouse_staff rows to a JSON file in the OS temp dir
 *  2. create `admins` with the exact DDL TypeORM generates for the Admin entity
 *  3. copy users.role = ADMIN        → admins (SUPER_ADMIN), SAME id so audit references stay valid
 *     copy warehouse_staff + users   → admins (their warehouse role + warehouse_id), SAME id
 *  4. rename audit columns *_user_id → *_admin_id; clear any that do not point at an admin
 *  5. remove staff-only accounts from users (those with no orders); admins who also shop keep
 *     their customer account in users
 *  6. drop warehouse_staff and users.role
 *  7. clear dangling customer references so storefront foreign keys to users can be created
 * Then TypeORM schema sync adds the remaining foreign keys / indexes.
 */

const STAFF_ACTOR_COLUMNS: Array<[table: string, from: string, to: string]> = [
  ['inventory_logs', 'actor_user_id', 'actor_admin_id'],
  ['order_shipments', 'picked_by_user_id', 'picked_by_admin_id'],
  ['order_shipments', 'packed_by_user_id', 'packed_by_admin_id'],
  ['order_shipments', 'dispatched_by_user_id', 'dispatched_by_admin_id'],
];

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
    synchronize: false,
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

const columnExists = async (qr: QueryRunner, table: string, column: string) =>
  (
    await qr.query(`SELECT 1 FROM information_schema.columns WHERE table_name = $1 AND column_name = $2`, [table, column])
  ).length > 0;

const tableExists = async (qr: QueryRunner, table: string) =>
  (await qr.query(`SELECT to_regclass($1) AS t`, [`public.${table}`]))[0].t !== null;

/** The schema-sync statements TypeORM would run right now. */
async function syncPlan(ds: DataSource) {
  const sql = await ds.driver.createSchemaBuilder().log();
  return sql.upQueries.map((q) => q.query);
}

/** Exact CREATE statements TypeORM generates for the admins table (type, table, indexes). */
function adminsDdl(plan: string[]) {
  return plan.filter(
    (q) =>
      /^CREATE TYPE "public"\."admins_role_enum"/.test(q) ||
      /^CREATE TABLE "admins"/.test(q) ||
      /^CREATE (UNIQUE )?INDEX "(uq_admins_email|idx_admins_warehouse)"/.test(q),
  );
}

async function migrateData(ds: DataSource, apply: boolean) {
  const qr = ds.createQueryRunner();
  await qr.connect();
  try {
    if (!(await columnExists(qr, 'users', 'role'))) {
      console.log('Data: already migrated (users.role is gone) — skipping data steps.');
      return;
    }

    const legacyAdmins = await qr.query(`SELECT * FROM users WHERE role = 'ADMIN'`);
    const hasStaffTable = await tableExists(qr, 'warehouse_staff');
    const legacyStaff = hasStaffTable
      ? await qr.query(
          `SELECT ws.*, u.email, u.full_name, u.phone, u.password_hash, u.is_active AS user_active,
                  u.created_at AS user_created_at,
                  (SELECT COUNT(*)::int FROM orders o WHERE o.user_id = u.id) AS order_count
             FROM warehouse_staff ws JOIN users u ON u.id = ws.user_id`,
        )
      : [];
    const strayWarehouseUsers = await qr.query(
      `SELECT id, email FROM users WHERE role = 'WAREHOUSE' ${
        hasStaffTable ? 'AND id NOT IN (SELECT user_id FROM warehouse_staff)' : ''
      }`,
    );

    console.log(`Data: ${legacyAdmins.length} admin user(s) → admins (SUPER_ADMIN)`);
    console.log(`Data: ${legacyStaff.length} warehouse staff → admins (warehouse roles)`);
    if (strayWarehouseUsers.length) {
      console.log(`Data: ${strayWarehouseUsers.length} WAREHOUSE user(s) without a warehouse — kept as customers`);
    }
    if (!apply) return;

    const backupFile = path.join(os.tmpdir(), `clickcart-accounts-backup-${Date.now()}.json`);
    fs.writeFileSync(backupFile, JSON.stringify({ legacyAdmins, legacyStaff, strayWarehouseUsers }, null, 2), {
      mode: 0o600,
    });
    console.log(`Backup (contains password hashes — delete when no longer needed): ${backupFile}`);

    const ddl = adminsDdl(await syncPlan(ds));
    if (!(await tableExists(qr, 'admins')) && !ddl.some((q) => q.startsWith('CREATE TABLE "admins"'))) {
      throw new Error('Could not obtain CREATE TABLE "admins" from TypeORM');
    }

    await qr.startTransaction();

    // 2. admins table (exact entity DDL; FKs and the CHECK are added by schema sync later).
    if (!(await tableExists(qr, 'admins'))) {
      for (const q of ddl) await qr.query(q);
    }

    // 3a. central admins: same id → audit rows they wrote keep pointing at them.
    for (const u of legacyAdmins) {
      await qr.query(
        `INSERT INTO admins (id, name, email, password_hash, phone, role, warehouse_id, is_active, created_at, updated_at)
         VALUES ($1, $2, lower($3), $4, $5, 'SUPER_ADMIN', NULL, $6, $7, now())
         ON CONFLICT (id) DO NOTHING`,
        [u.id, u.full_name, u.email, u.password_hash, u.phone, u.is_active, u.created_at],
      );
    }
    // 3b. warehouse team.
    for (const s of legacyStaff) {
      await qr.query(
        `INSERT INTO admins (id, name, email, password_hash, phone, role, warehouse_id, is_active, created_at, updated_at)
         VALUES ($1, $2, lower($3), $4, $5, $6, $7, $8, $9, now())
         ON CONFLICT (id) DO NOTHING`,
        [s.user_id, s.full_name, s.email, s.password_hash, s.phone, s.role, s.warehouse_id, s.is_active && s.user_active, s.created_at],
      );
    }
    for (const s of legacyStaff) {
      if (s.created_by_user_id) {
        await qr.query(
          `UPDATE admins SET created_by_admin_id = $2 WHERE id = $1 AND EXISTS (SELECT 1 FROM admins WHERE id = $2)`,
          [s.user_id, s.created_by_user_id],
        );
      }
    }

    // 4. audit columns now reference admins.
    for (const [table, from, to] of STAFF_ACTOR_COLUMNS) {
      if (await columnExists(qr, table, from)) {
        await qr.query(`ALTER TABLE "${table}" RENAME COLUMN "${from}" TO "${to}"`);
      }
      if (await columnExists(qr, table, to)) {
        const res = await qr.query(
          `UPDATE "${table}" SET "${to}" = NULL
            WHERE "${to}" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM admins a WHERE a.id = "${table}"."${to}")`,
        );
        const cleared = Array.isArray(res) ? res[1] : 0;
        if (cleared) console.log(`Data: cleared ${cleared} non-admin actor reference(s) in ${table}.${to}`);
      }
    }

    // 5. staff-only accounts leave users (anyone with orders keeps a customer account).
    const staffOnly = legacyStaff.filter((s: { order_count: number }) => s.order_count === 0).map((s: { user_id: string }) => s.user_id);
    if (hasStaffTable) await qr.query(`DROP TABLE warehouse_staff`);
    if (staffOnly.length) {
      await qr.query(`DELETE FROM users WHERE id = ANY($1::uuid[])`, [staffOnly]);
      console.log(`Data: removed ${staffOnly.length} staff-only account(s) from users`);
    }

    // 6. users no longer carries roles.
    await qr.query(`ALTER TABLE users DROP COLUMN role`);
    await qr.query(`DROP TYPE IF EXISTS "public"."warehouse_staff_role_enum"`);
    await qr.query(`DROP TYPE IF EXISTS "public"."users_role_enum"`);

    // 7. dangling customer references would block the new foreign keys to users.
    for (const [table, action] of [
      ['orders', 'null'],
      ['product_reviews', 'null'],
      ['carts', 'delete'],
      ['wishlist_items', 'delete'],
    ] as const) {
      const where = `user_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM users u WHERE u.id = "${table}".user_id)`;
      const res = await qr.query(
        action === 'null' ? `UPDATE "${table}" SET user_id = NULL WHERE ${where}` : `DELETE FROM "${table}" WHERE ${where}`,
      );
      const n = Array.isArray(res) ? res[1] : 0;
      if (n) console.log(`Data: ${action === 'null' ? 'detached' : 'deleted'} ${n} orphan row(s) in ${table}`);
    }

    await qr.commitTransaction();
    console.log('Data: committed.');
  } catch (err) {
    if (qr.isTransactionActive) await qr.rollbackTransaction();
    throw err;
  } finally {
    await qr.release();
  }
}

async function main() {
  const apply = process.argv.includes('--apply');
  if (!apply && !process.argv.includes('--plan')) {
    console.log('Usage: npm run migrate:accounts -- --plan | --apply');
    process.exit(1);
  }
  loadEnv();
  const ds = buildDataSource();
  await ds.initialize();
  try {
    await migrateData(ds, apply);

    const plan = await syncPlan(ds);
    console.log(`\nSchema sync (${plan.length} statement${plan.length === 1 ? '' : 's'})${apply ? '' : ' — PLAN ONLY'}:`);
    for (const q of plan) console.log(`  ${q}`);

    if (plan.length) {
      // Schema changes go through versioned migrations only (src/database/migrations); this
      // script no longer synchronizes. Write a migration for the plan above instead.
      console.log('Schema differs from the entities. Create a migration for it (npm run migration:generate); nothing was synced.');
    }
  } finally {
    await ds.destroy();
  }
}

main().catch((err) => {
  console.error('Migration failed:', err);
  process.exit(1);
});
