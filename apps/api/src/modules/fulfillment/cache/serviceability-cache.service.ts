import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import Redis from 'ioredis';
import { MoreThan, Repository } from 'typeorm';
import { PincodeServiceabilityCache } from '../../../database/entities';
import { SERVICEABILITY_TTL_SECONDS } from '../fulfillment.constants';
import {
  ServiceabilityQuery,
  ServiceabilityResult,
} from '../logistics/logistics-provider.interface';

/** Max time a Redis call may take before we fall through to the DB cache. */
const REDIS_TIMEOUT_MS = 400;

/**
 * Two-tier serviceability cache.
 *   L1: Redis / Valkey  (key `serviceability:{pickup}:{delivery}:{slabKg}`, EX 24h)
 *   L2: `pincode_serviceability_cache` table (rows older than 24h count as a miss)
 *
 * Redis is optional: if REDIS_URI is unset or the server is unreachable, every call
 * transparently uses the DB tier. Redis errors never fail a request.
 */
@Injectable()
export class ServiceabilityCacheService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(ServiceabilityCacheService.name);
  private redis: Redis | null = null;
  private lastRedisErrorLoggedAt = 0;

  constructor(
    private readonly config: ConfigService,
    @InjectRepository(PincodeServiceabilityCache)
    private readonly cacheRepo: Repository<PincodeServiceabilityCache>,
  ) {}

  async onModuleInit() {
    const uri = this.config.get<string>('REDIS_URI');
    if (!uri) {
      this.logger.log('REDIS_URI not set: serviceability cache uses the database only.');
      return;
    }
    this.redis = new Redis(uri, {
      lazyConnect: true,
      connectTimeout: 3000,
      maxRetriesPerRequest: 1,
      enableOfflineQueue: false,
      retryStrategy: (times) => Math.min(times * 2000, 30000),
    });
    this.redis.on('error', (err) => this.logRedisError(err));
    try {
      await this.redis.connect();
      this.logger.log('Connected to Redis for serviceability caching.');
    } catch (err) {
      this.logRedisError(err);
    }
  }

  async onModuleDestroy() {
    if (this.redis) {
      this.redis.disconnect();
    }
  }

  static buildKey(q: ServiceabilityQuery): string {
    return `serviceability:${q.pickupPincode}:${q.deliveryPincode}:${q.weightSlabKg}`;
  }

  async get(q: ServiceabilityQuery): Promise<ServiceabilityResult | null> {
    const fromRedis = await this.redisGet(q);
    if (fromRedis) return fromRedis;

    const cutoff = new Date(Date.now() - SERVICEABILITY_TTL_SECONDS * 1000);
    const row = await this.cacheRepo.findOne({
      where: {
        pickupPincode: q.pickupPincode,
        deliveryPincode: q.deliveryPincode,
        weightSlabKg: q.weightSlabKg.toFixed(2),
        lastSyncedAt: MoreThan(cutoff),
      },
    });
    if (!row) return null;

    const result = this.fromRow(row);
    // Warm L1 for the remainder of the row's lifetime.
    const remaining = Math.floor(
      (row.lastSyncedAt.getTime() + SERVICEABILITY_TTL_SECONDS * 1000 - Date.now()) / 1000,
    );
    if (remaining > 0) {
      await this.redisSet(q, result, remaining);
    }
    return result;
  }

  async set(q: ServiceabilityQuery, result: ServiceabilityResult): Promise<void> {
    await this.redisSet(q, result, SERVICEABILITY_TTL_SECONDS);
    await this.cacheRepo.upsert(
      {
        pickupPincode: q.pickupPincode,
        deliveryPincode: q.deliveryPincode,
        weightSlabKg: q.weightSlabKg.toFixed(2),
        courierName: result.quote?.courierName ?? null,
        estimatedDays: result.quote?.transitDaysMin ?? null,
        estimatedDaysMax: result.quote?.transitDaysMax ?? null,
        codAvailable: result.quote?.codAvailable ?? false,
        shippingRateCents: result.quote?.rateCents ?? 0,
        ruleRef: result.quote?.ruleRef ?? null,
        isServiceable: result.isServiceable,
        provider: result.provider,
        lastSyncedAt: new Date(),
      },
      ['pickupPincode', 'deliveryPincode', 'weightSlabKg'],
    );
  }

  private fromRow(row: PincodeServiceabilityCache): ServiceabilityResult {
    return {
      isServiceable: row.isServiceable,
      provider: row.provider,
      quote:
        row.isServiceable && row.courierName
          ? {
              courierName: row.courierName,
              transitDaysMin: row.estimatedDays ?? 0,
              transitDaysMax: row.estimatedDaysMax ?? row.estimatedDays ?? 0,
              codAvailable: row.codAvailable,
              rateCents: row.shippingRateCents,
              ...(row.ruleRef ? { ruleRef: row.ruleRef } : {}),
            }
          : null,
    };
  }

  private isRedisReady(): boolean {
    return Boolean(this.redis && this.redis.status === 'ready');
  }

  private async redisGet(q: ServiceabilityQuery): Promise<ServiceabilityResult | null> {
    if (!this.isRedisReady()) return null;
    try {
      const raw = await this.withTimeout(this.redis!.get(ServiceabilityCacheService.buildKey(q)));
      return raw ? (JSON.parse(raw) as ServiceabilityResult) : null;
    } catch (err) {
      this.logRedisError(err);
      return null;
    }
  }

  private async redisSet(q: ServiceabilityQuery, result: ServiceabilityResult, ttlSeconds: number) {
    if (!this.isRedisReady()) return;
    try {
      await this.withTimeout(
        this.redis!.set(ServiceabilityCacheService.buildKey(q), JSON.stringify(result), 'EX', ttlSeconds),
      );
    } catch (err) {
      this.logRedisError(err);
    }
  }

  private withTimeout<T>(promise: Promise<T>): Promise<T | null> {
    return Promise.race([
      promise,
      new Promise<null>((resolve) => setTimeout(() => resolve(null), REDIS_TIMEOUT_MS)),
    ]);
  }

  /** Redis errors are expected during outages; log at most once a minute. */
  private logRedisError(err: unknown) {
    const now = Date.now();
    if (now - this.lastRedisErrorLoggedAt > 60_000) {
      this.lastRedisErrorLoggedAt = now;
      this.logger.warn(
        `Redis unavailable, using DB serviceability cache: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }
}
