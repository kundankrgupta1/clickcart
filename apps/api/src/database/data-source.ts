import 'reflect-metadata';
import * as fs from 'fs';
import * as path from 'path';
import { DataSource } from 'typeorm';
import { buildDataSourceOptions } from './db-options';

/**
 * DataSource for the TypeORM CLI and one-off scripts (migration:run / show / revert / generate).
 * The Nest app builds its own connection in config/typeorm.config.ts from the same options.
 */

/** Loads apps/api/.env for CLI use (the Nest app uses ConfigModule instead). Existing env vars win. */
function loadEnvFile() {
  const file = path.resolve(__dirname, '../../.env');
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
  }
}

loadEnvFile();

export default new DataSource(buildDataSourceOptions());
