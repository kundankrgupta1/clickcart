import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import { createHash } from 'crypto';
import { DataSource, EntityManager } from 'typeorm';

const KEY_PATTERN = /^[A-Za-z0-9._:-]{8,64}$/;

/** Stable JSON: object keys sorted, so the same request always hashes the same. */
export function stableJson(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(stableJson).join(',')}]`;
  if (v && typeof v === 'object') {
    return `{${Object.keys(v as object)
      .sort()
      .filter((k) => (v as Record<string, unknown>)[k] !== undefined)
      .map((k) => `${JSON.stringify(k)}:${stableJson((v as Record<string, unknown>)[k])}`)
      .join(',')}}`;
  }
  return JSON.stringify(v ?? null);
}

/**
 * Idempotent stock operations (FR-INV-002). A client sends an Idempotency-Key header; the first
 * request with a key runs and its result is stored in the same transaction as the stock moves.
 * A retry with the same key and the same request gets that result back without moving stock
 * again; the same key with a different request is refused. Concurrent duplicates wait on the
 * key's row and then see the stored result.
 */
@Injectable()
export class StockOperationsService {
  constructor(private readonly dataSource: DataSource) {}

  async run<T>(
    key: string | undefined,
    operation: string,
    scope: string,
    request: unknown,
    fn: (manager: EntityManager) => Promise<T>,
  ): Promise<T> {
    if (!key) return this.dataSource.transaction(fn);
    if (!KEY_PATTERN.test(key)) {
      throw new BadRequestException('Idempotency-Key must be 8-64 characters: letters, digits, . _ : -');
    }
    const storedKey = `${scope}:${key}`.slice(0, 120);
    const hash = createHash('sha256').update(`${operation}\n${scope}\n${stableJson(request)}`).digest('hex');

    return this.dataSource.transaction(async (manager) => {
      const inserted: Array<{ idempotency_key: string }> = await manager.query(
        `INSERT INTO stock_operations (idempotency_key, operation, request_hash) VALUES ($1, $2, $3)
         ON CONFLICT (idempotency_key) DO NOTHING RETURNING idempotency_key`,
        [storedKey, operation, hash],
      );
      if (!inserted.length) {
        const [prev]: Array<{ request_hash: string; result: T }> = await manager.query(
          `SELECT request_hash, result FROM stock_operations WHERE idempotency_key = $1`,
          [storedKey],
        );
        if (!prev || prev.request_hash !== hash) {
          throw new ConflictException('This Idempotency-Key was already used for a different request');
        }
        return prev.result;
      }
      const result = await fn(manager);
      await manager.query(`UPDATE stock_operations SET result = $2 WHERE idempotency_key = $1`, [
        storedKey,
        JSON.stringify(result ?? null),
      ]);
      return result;
    });
  }
}
