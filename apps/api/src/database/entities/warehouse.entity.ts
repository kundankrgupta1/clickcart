import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  OneToMany,
  ManyToOne,
  JoinColumn,
} from 'typeorm';
import { GstRegistration } from './gst-registration.entity';
import { WarehouseInventory } from './warehouse-inventory.entity';

/**
 * A physical fulfilment location. Stock is held per warehouse in `warehouse_inventory`;
 * the catalog (`products` / `product_variants`) is never duplicated per warehouse.
 */
@Entity('warehouses')
export class Warehouse {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 120 })
  name: string;

  /** Short unique operational code, e.g. `DEL-01`. */
  @Column({ type: 'varchar', length: 24, unique: true })
  code: string;

  @Column({ name: 'address_line', type: 'varchar', length: 255, nullable: true })
  addressLine: string | null;

  @Column({ type: 'varchar', length: 100 })
  city: string;

  @Column({ type: 'varchar', length: 100 })
  state: string;

  /** Two-digit GST state code, worked out from `state`. NULL when the state is not recognised. */
  @Column({ name: 'state_code', type: 'char', length: 2, nullable: true })
  stateCode: string | null;

  /** 6-digit Indian PIN code of the pickup location. */
  @Column({ type: 'char', length: 6 })
  pincode: string;

  @Column({ type: 'numeric', precision: 9, scale: 6, nullable: true })
  latitude: string | null;

  @Column({ type: 'numeric', precision: 9, scale: 6, nullable: true })
  longitude: string | null;

  /** Tie-breaker when two warehouses are equally close. Lower number = preferred. */
  @Column({ type: 'int', default: 100 })
  priority: number;

  @Column({ name: 'is_active', type: 'boolean', default: true })
  isActive: boolean;

  /** GST registration this warehouse supplies under (same state). NULL: not set up for GST yet. */
  @Column({ name: 'gst_registration_id', type: 'uuid', nullable: true })
  gstRegistrationId: string | null;

  @ManyToOne(() => GstRegistration, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'gst_registration_id', foreignKeyConstraintName: 'fk_warehouses_gst_registration' })
  gstRegistration?: GstRegistration | null;

  // ----- calendar (Indian time). A day counts when it is a working day and not a holiday.

  /** Opening time, HH:MM:SS. */
  @Column({ name: 'opens_at', type: 'time', default: '09:00:00' })
  opensAt: string;

  /** Closing time, HH:MM:SS. */
  @Column({ name: 'closes_at', type: 'time', default: '19:00:00' })
  closesAt: string;

  /** ISO weekdays the warehouse works: 1 = Monday … 7 = Sunday. */
  @Column({ name: 'working_days', type: 'smallint', array: true, default: () => "'{1,2,3,4,5,6}'" })
  workingDays: number[];

  /** Orders placed by this time on a working day start processing that day. */
  @Column({ name: 'order_cutoff', type: 'time', default: '14:00:00' })
  orderCutoff: string;

  /** Working days from the start of processing to hand-over to the courier. 0 = same day. */
  @Column({ name: 'prep_days', type: 'smallint', default: 1 })
  prepDays: number;

  /** Most shipments the warehouse can process in a day. NULL = not limited. Informational for now. */
  @Column({ name: 'daily_capacity', type: 'int', nullable: true })
  dailyCapacity: number | null;

  /** Logistics provider codes this warehouse can hand parcels to. Empty = any configured provider. */
  @Column({ name: 'logistics_providers', type: 'text', array: true, default: () => "'{}'" })
  logisticsProviders: string[];

  /** Category ids this warehouse may fulfil. Empty array = all categories. */
  @Column({ name: 'supported_categories', type: 'jsonb', default: () => "'[]'::jsonb" })
  supportedCategories: string[];

  @OneToMany(() => WarehouseInventory, (inv) => inv.warehouse)
  inventory: WarehouseInventory[];

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}
