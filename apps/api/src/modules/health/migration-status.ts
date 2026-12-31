import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DataSource } from 'typeorm';

/** Names of migrations that exist in code but are not recorded as applied in the database. */
export async function pendingMigrations(dataSource: DataSource): Promise<string[]> {
  const table = dataSource.options.migrationsTableName ?? 'migrations';
  const known = dataSource.migrations.map((m) => m.name ?? m.constructor.name);
  // No files found means the migrations path is wrong: report it instead of looking "applied".
  if (!known.length) return ['(no migration files found: check MIGRATION_OPTIONS.migrations)'];
  const exists = await dataSource.query(`SELECT to_regclass($1) AS t`, [`public.${table}`]);
  if (!exists[0]?.t) return known;
  const applied = new Set<string>((await dataSource.query(`SELECT name FROM "${table}"`)).map((r: { name: string }) => r.name));
  return known.filter((n) => !applied.has(n));
}

/**
 * NFR-DB-001: the app never changes the schema itself. At start-up it reports pending
 * migrations; in production it refuses to start until `npm run migration:run` has been run.
 */
@Injectable()
export class MigrationStatusCheck implements OnApplicationBootstrap {
  private readonly logger = new Logger('Migrations');

  constructor(
    private readonly dataSource: DataSource,
    private readonly config: ConfigService,
  ) {}

  async onApplicationBootstrap() {
    if (this.config.get<string>('DB_SYNC') === 'true') {
      this.logger.warn('DB_SYNC=true is ignored: the schema changes only through migrations.');
    }
    const pending = await pendingMigrations(this.dataSource);
    if (!pending.length) return;
    const message = `${pending.length} pending migration(s): ${pending.join(', ')}. Run "npm run migration:run" in apps/api.`;
    if (this.config.get<string>('NODE_ENV') === 'production') {
      throw new Error(`Refusing to start: ${message}`);
    }
    this.logger.error(message);
  }
}
