import { Controller, Get, HttpCode, ServiceUnavailableException } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { DataSource } from 'typeorm';
import { pendingMigrations } from './migration-status';

const DB_TIMEOUT_MS = 3000;

/**
 * NFR-OPS-001. Liveness: the process answers. Readiness: the database answers within 3 s
 * and every migration is applied (NFR-DB-001).
 * Both are public and return no configuration, versions or error details.
 */
@ApiTags('Health')
@Controller('api/v1/health')
export class HealthController {
  constructor(private readonly dataSource: DataSource) {}

  @Get()
  @HttpCode(200)
  @ApiOperation({ summary: 'Liveness: the API process is running' })
  live() {
    return { status: 'ok' };
  }

  @Get('ready')
  @ApiOperation({ summary: 'Readiness: database reachable and migrations applied (503 otherwise)' })
  async ready() {
    const started = Date.now();
    let pending: string[];
    try {
      pending = (await Promise.race([
        pendingMigrations(this.dataSource),
        new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), DB_TIMEOUT_MS).unref()),
      ])) as string[];
    } catch {
      throw new ServiceUnavailableException({ status: 'unavailable', checks: { database: 'down' } });
    }
    if (pending.length) {
      throw new ServiceUnavailableException({ status: 'unavailable', checks: { database: 'up', migrations: 'pending' } });
    }
    return { status: 'ok', checks: { database: 'up', migrations: 'applied' }, latencyMs: Date.now() - started };
  }
}
