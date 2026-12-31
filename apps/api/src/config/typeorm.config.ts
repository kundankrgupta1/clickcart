import * as fs from 'fs';
import * as path from 'path';
import { ConfigService } from '@nestjs/config';
import { TypeOrmModuleOptions } from '@nestjs/typeorm';
import { LogLevel } from 'typeorm';
import * as entities from '../database/entities';
import { MIGRATION_OPTIONS } from '../database/db-options';

export const buildTypeOrmConfig = (config: ConfigService): TypeOrmModuleOptions => {
  const url = config.get<string>('DATABASE_URL');
  const host = config.get<string>('DB_HOST');
  const sslEnabled = config.get<string>('DB_SSL') === 'true';
  const certPath = config.get<string>('DB_CERT');

  let ssl: boolean | { rejectUnauthorized: boolean; ca?: string } = false;
  if (sslEnabled) {
    if (certPath && fs.existsSync(path.resolve(certPath))) {
      ssl = {
        rejectUnauthorized: true,
        ca: fs.readFileSync(path.resolve(certPath), 'utf8'),
      };
    } else {
      ssl = { rejectUnauthorized: false };
    }
  }

  const base = {
    type: 'postgres' as const,
    entities: Object.values(entities).filter((e) => typeof e === 'function'),
    // Schema changes go through migrations only (npm run migration:run); never synchronize.
    // DB_SYNC is no longer read. Pending migrations make /health/ready fail, and block start-up in production.
    ...MIGRATION_OPTIONS,
    migrationsRun: false,
    logging:
      config.get<string>('NODE_ENV') === 'development'
        ? (['error', 'warn'] as LogLevel[])
        : (['error'] as LogLevel[]),
    ssl,
  };

  if (host) {
    return {
      ...base,
      host,
      port: Number(config.get<string>('DB_PORT', '5432')),
      username: config.get<string>('DB_USER', 'postgres'),
      password: config.get<string>('DB_PASSWORD', ''),
      database: config.get<string>('DB_NAME', 'ecom_db'),
    };
  }

  return {
    ...base,
    url: url || 'postgresql://ecom_user:ecom_password@localhost:5432/ecom_db',
  };
};
