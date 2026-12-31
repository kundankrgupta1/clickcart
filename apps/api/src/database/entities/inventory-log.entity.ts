import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  ManyToOne,
  JoinColumn,
} from 'typeorm';
import { InventoryChangeType } from './enums';
import { ProductVariant } from './product-variant.entity';
import { Admin } from './admin.entity';

@Entity('inventory_logs')
export class InventoryLog {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'variant_id', type: 'uuid' })
  variantId: string;

  @ManyToOne(() => ProductVariant, (variant) => variant.inventoryLogs, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'variant_id' })
  variant: ProductVariant;

  /** Warehouse whose stock changed. Null for legacy, variant-level-only changes. */
  @Column({ name: 'warehouse_id', type: 'uuid', nullable: true })
  warehouseId: string | null;

  @Column({ name: 'change_type', type: 'enum', enum: InventoryChangeType })
  changeType: InventoryChangeType;

  /** Change of stock_qty (sellable on-hand, reserved included). */
  @Column({ type: 'int' })
  delta: number;

  /** Changes of the other buckets in the same movement. Summed per row they equal the row's quantities. */
  @Column({ name: 'reserved_delta', type: 'int', default: 0 })
  reservedDelta: number;

  @Column({ name: 'damaged_delta', type: 'int', default: 0 })
  damagedDelta: number;

  @Column({ name: 'quarantined_delta', type: 'int', default: 0 })
  quarantinedDelta: number;

  @Column({ name: 'in_transit_delta', type: 'int', default: 0 })
  inTransitDelta: number;

  /** What caused the movement, e.g. order, shipment, transfer, operation. */
  @Column({ name: 'reference_type', type: 'varchar', length: 30, nullable: true })
  referenceType: string | null;

  @Column({ name: 'reference_id', type: 'varchar', length: 120, nullable: true })
  referenceId: string | null;

  @Column({ name: 'previous_stock', type: 'int' })
  previousStock: number;

  @Column({ name: 'new_stock', type: 'int' })
  newStock: number;

  @Column({ type: 'varchar', length: 255, nullable: true })
  reason: string | null;

  /** Admin / warehouse employee who made the change. NULL for system moves (checkout, courier webhook). */
  @Column({ name: 'actor_admin_id', type: 'uuid', nullable: true })
  actorAdminId: string | null;

  @ManyToOne(() => Admin, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'actor_admin_id', foreignKeyConstraintName: 'fk_inventory_logs_actor_admin' })
  actorAdmin: Admin | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
}
