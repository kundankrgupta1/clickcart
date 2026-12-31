import * as fs from 'fs';
import * as path from 'path';
import { DataSourceOptions } from 'typeorm';
import * as entities from './entities';

/**
 * Schema management (NFR-DB-001). The schema changes ONLY through versioned migrations in
 * ./migrations. TypeORM `synchronize` is never used: it drops columns an entity no longer
 * declares, and destroyed data once (2026-12-28).
 *
 *   npm run migration:show      list applied / pending migrations
 *   npm run migration:run       apply pending migrations
 *   npm run migration:revert    undo the latest migration (each migration documents its down step)
 *   npm run migration:generate -- src/database/migrations/<Name>   draft one from entity changes; REVIEW before running
 */

// Compiled app loads dist/**/migrations/*.js; ts-node (CLI, seeds) loads the .ts sources. Never .d.ts.
const MIGRATION_EXT = __filename.endsWith('.ts') ? 'ts' : 'js';

export const MIGRATION_OPTIONS = {
  synchronize: false as const,
  migrations: [path.join(__dirname, 'migrations', `*.${MIGRATION_EXT}`)],
  migrationsTableName: 'typeorm_migrations',
  migrationsTransactionMode: 'each' as const,
};

function sslOption(env: NodeJS.ProcessEnv): false | { rejectUnauthorized: boolean; ca?: string } {
  if (env.DB_SSL !== 'true') return false;
  const certPath = env.DB_CERT;
  return certPath && fs.existsSync(path.resolve(certPath))
    ? { rejectUnauthorized: true, ca: fs.readFileSync(path.resolve(certPath), 'utf8') }
    : { rejectUnauthorized: false };
}

/** Connection options from DB_* (or DATABASE_URL), with migrations and without synchronize. */
export function buildDataSourceOptions(env: NodeJS.ProcessEnv = process.env): DataSourceOptions {
  const common = {
    type: 'postgres' as const,
    ssl: sslOption(env),
    entities: Object.values(entities).filter((e) => typeof e === 'function'),
    ...MIGRATION_OPTIONS,
  };
  return env.DB_HOST
    ? {
        ...common,
        host: env.DB_HOST,
        port: Number(env.DB_PORT || 5432),
        username: env.DB_USER || 'postgres',
        password: env.DB_PASSWORD || '',
        database: env.DB_NAME || 'ecom_db',
      }
    : { ...common, url: env.DATABASE_URL || 'postgresql://ecom_user:ecom_password@localhost:5432/ecom_db' };
}
