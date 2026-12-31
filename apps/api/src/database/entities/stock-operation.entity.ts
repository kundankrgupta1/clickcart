import { Column, CreateDateColumn, Entity, PrimaryColumn } from 'typeorm';

/**
 * Idempotency record for a manual stock operation (receipt, adjustment, damage, transfer step).
 * The client sends the same key when it retries; the first request's result is returned and
 * the stock is not moved again. A different request under a used key is refused.
 */
@Entity('stock_operations')
export class StockOperation {
  @PrimaryColumn({ name: 'idempotency_key', type: 'varchar', length: 120 })
  idempotencyKey: string;

  /** e.g. wms.receive, transfer.dispatch */
  @Column({ type: 'varchar', length: 60 })
  operation: string;

  /** sha256 of the operation, scope and request body. */
  @Column({ name: 'request_hash', type: 'char', length: 64 })
  requestHash: string;

  @Column({ type: 'jsonb', nullable: true })
  result: unknown;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
}
