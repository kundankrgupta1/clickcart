import 'reflect-metadata';
import * as fs from 'fs';
import * as path from 'path';
import { DataSource } from 'typeorm';
import * as entities from './entities';
import { Admin } from './entities';
import { CENTRAL_ROLES, hashNewPassword } from '../modules/auth/admin-accounts.service';

/**
 * Account recovery for a locked-out central admin (for example the only SUPER_ADMIN),
 * run by someone with server and database access:
 *
 *   NEW_ADMIN_PASSWORD='...' npm run admin:reset-password -- --email admin@example.com
 *
 * The password is read from the environment, not the command line, so it is not left in
 * shell history or the process list. Applies the normal password rule and changes only the
 * password hash of that one SUPER_ADMIN / ADMIN row. Never synchronizes the schema.
 */
async function main() {
  const envPath = path.resolve(process.cwd(), '.env');
  if (fs.existsSync(envPath)) {
    for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
      const m = line.match(/^\s*([^#=]+?)\s*=\s*(.*)\s*$/);
      if (m && !process.env[m[1]]) process.env[m[1]] = m[2];
    }
  }
  const i = process.argv.indexOf('--email');
  const email = i > -1 ? process.argv[i + 1]?.trim().toLowerCase() : '';
  const password = process.env.NEW_ADMIN_PASSWORD ?? '';
  if (!email) throw new Error('Usage: NEW_ADMIN_PASSWORD=... npm run admin:reset-password -- --email <admin email>');
  if (!password) throw new Error('Set NEW_ADMIN_PASSWORD to the new password');
  const passwordHash = await hashNewPassword(password).catch((e) => {
    throw new Error(e?.response?.message ?? e?.message);
  });

  const certPath = process.env.DB_CERT;
  const ssl =
    process.env.DB_SSL === 'true'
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
  const dataSource = new DataSource(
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

  await dataSource.initialize();
  try {
    await dataSource.transaction(async (m) => {
      const target = await m
        .getRepository(Admin)
        .createQueryBuilder('a')
        .where('LOWER(a.email) = :email', { email })
        .andWhere('a.role IN (:...roles)', { roles: CENTRAL_ROLES })
        .setLock('pessimistic_write')
        .getOne();
      if (!target) throw new Error(`No SUPER_ADMIN or ADMIN account with email ${email}`);
      await m.update(Admin, target.id, { passwordHash, passwordChangedAt: new Date() });
      console.log(`Password reset for ${target.name} <${target.email}> (${target.role}).${target.isActive ? '' : ' Note: this account is inactive.'}`);
    });
  } finally {
    await dataSource.destroy();
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
