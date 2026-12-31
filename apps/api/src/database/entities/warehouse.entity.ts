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
