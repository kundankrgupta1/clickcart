import { Entity, PrimaryGeneratedColumn, Column, Unique } from 'typeorm';

/**
 * Durable (L2) cache of logistics-provider serviceability answers, keyed like the Redis
 * cache: (pickup_pincode, delivery_pincode, weight_slab_kg). Rows older than the TTL
 * (24h) are treated as a miss and refreshed from the provider.
 */
@Entity('pincode_serviceability_cache')
@Unique('uq_serviceability_route_slab', ['pickupPincode', 'deliveryPincode', 'weightSlabKg'])
export class PincodeServiceabilityCache {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'pickup_pincode', type: 'char', length: 6 })
  pickupPincode: string;

  @Column({ name: 'delivery_pincode', type: 'char', length: 6 })
  deliveryPincode: string;

  @Column({ name: 'weight_slab_kg', type: 'numeric', precision: 6, scale: 2 })
  weightSlabKg: string;

  @Column({ name: 'courier_name', type: 'varchar', length: 100, nullable: true })
  courierName: string | null;

  /** Courier transit days, lower bound. */
  @Column({ name: 'estimated_days', type: 'int', nullable: true })
  estimatedDays: number | null;

  /** Courier transit days, upper bound (used to build a "3-5 days" range). */
  @Column({ name: 'estimated_days_max', type: 'int', nullable: true })
  estimatedDaysMax: number | null;

  @Column({ name: 'cod_available', type: 'boolean', default: false })
  codAvailable: boolean;

  @Column({ name: 'shipping_rate_cents', type: 'int', default: 0 })
  shippingRateCents: number;

  @Column({ name: 'is_serviceable', type: 'boolean', default: false })
  isServiceable: boolean;

  /** The rule or quote behind the answer, e.g. "rate-card:v1:REGIONAL". */
  @Column({ name: 'rule_ref', type: 'varchar', length: 80, nullable: true })
  ruleRef: string | null;

  /** Which provider produced the answer: "MANUAL@v{rules version}", or a courier's code. */
  @Column({ name: 'provider', type: 'varchar', length: 40 })
  provider: string;

  @Column({ name: 'last_synced_at', type: 'timestamptz' })
  lastSyncedAt: Date;
}
