import { Check, Column, CreateDateColumn, Entity, PrimaryColumn, PrimaryGeneratedColumn, Unique, UpdateDateColumn } from 'typeorm';

export type ShippingZoneKey = 'LOCAL' | 'REGIONAL' | 'ZONAL' | 'NATIONAL' | 'SPECIAL';

/** Internal shipping rule for one zone (manual logistics mode). */
export interface ZoneRateRule {
  /** false = not delivered to this zone. */
  serviceable: boolean;
  /** Courier transit, in courier delivery days. */
  transitDaysMin: number;
  transitDaysMax: number;
  /** Price of the first 0.5 kg, in paise. */
  firstSlabCents: number;
  /** Price of every further 0.5 kg, in paise. */
  additionalSlabCents: number;
  codAvailable: boolean;
}

/**
 * FR-LOG-001 / FR-DEL-001: logistics configuration. Exactly one row (id = 1).
 * `version` goes up on every change, so cached serviceability answers from older rules are
 * not used again.
 */
@Entity('logistics_settings')
@Check('chk_logistics_settings_single_row', '"id" = 1')
@Check('chk_logistics_settings_buffer', '"delivery_buffer_days" BETWEEN 0 AND 30')
export class LogisticsSettings {
  @PrimaryColumn({ type: 'smallint', default: 1 })
  id: number;

  /** Provider used for serviceability, rates and estimates. MANUAL until a courier is connected. */
  @Column({ name: 'default_provider', type: 'varchar', length: 40, default: 'MANUAL' })
  defaultProvider: string;

  /** Used when the default provider fails, if allowed. */
  @Column({ name: 'fallback_provider', type: 'varchar', length: 40, nullable: true })
  fallbackProvider: string | null;

  @Column({ name: 'allow_fallback', type: 'boolean', default: true })
  allowFallback: boolean;

  /** Extra courier days added to the end of every estimate. */
  @Column({ name: 'delivery_buffer_days', type: 'smallint', default: 0 })
  deliveryBufferDays: number;

  /** ISO weekdays the courier collects from warehouses (1 = Monday). */
  @Column({ name: 'pickup_days', type: 'smallint', array: true, default: () => "'{1,2,3,4,5,6}'::smallint[]" })
  pickupDays: number[];

  /** ISO weekdays the courier delivers. */
  @Column({ name: 'courier_delivery_days', type: 'smallint', array: true, default: () => "'{1,2,3,4,5,6}'::smallint[]" })
  courierDeliveryDays: number[];

  /** Internal rate and transit rules per zone (manual mode). */
  @Column({ name: 'rate_card', type: 'jsonb' })
  rateCard: Record<ShippingZoneKey, ZoneRateRule>;

  /** Delivery PIN codes or prefixes not served (e.g. "1940" or "194101"). */
  @Column({ name: 'unserviceable_pincodes', type: 'text', array: true, default: () => "'{}'::text[]" })
  unserviceablePincodes: string[];

  /** Couriers staff can choose when entering an AWB by hand. */
  @Column({ name: 'manual_couriers', type: 'text', array: true, default: () => "'{}'::text[]" })
  manualCouriers: string[];

  @Column({ type: 'int', default: 1 })
  version: number;

  @Column({ name: 'updated_by_admin_id', type: 'uuid', nullable: true })
  updatedByAdminId: string | null;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}

/**
 * A courier integration account. Credentials are stored only encrypted (AES-256-GCM); the
 * masked copy is what admins see. Never sent to the storefront or WMS.
 */
@Entity('logistics_provider_accounts')
@Unique('uq_logistics_provider_accounts_code', ['providerCode'])
export class LogisticsProviderAccount {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'provider_code', type: 'varchar', length: 40 })
  providerCode: string;

  @Column({ name: 'is_enabled', type: 'boolean', default: false })
  isEnabled: boolean;

  /** iv.tag.ciphertext (base64), or null when no credentials are saved. */
  @Column({ name: 'credentials_encrypted', type: 'text', nullable: true })
  credentialsEncrypted: string | null;

  /** Field → masked value (e.g. "••••3f9a"), for display only. */
  @Column({ name: 'credentials_masked', type: 'jsonb', default: () => "'{}'::jsonb" })
  credentialsMasked: Record<string, string>;

  /** Warehouse id → the provider's pickup location name. */
  @Column({ name: 'pickup_locations', type: 'jsonb', default: () => "'{}'::jsonb" })
  pickupLocations: Record<string, string>;

  @Column({ name: 'last_tested_at', type: 'timestamptz', nullable: true })
  lastTestedAt: Date | null;

  @Column({ name: 'last_test_ok', type: 'boolean', nullable: true })
  lastTestOk: boolean | null;

  @Column({ name: 'last_test_message', type: 'varchar', length: 500, nullable: true })
  lastTestMessage: string | null;

  @Column({ name: 'updated_by_admin_id', type: 'uuid', nullable: true })
  updatedByAdminId: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}
