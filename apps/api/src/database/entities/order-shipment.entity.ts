import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  ManyToOne,
  OneToMany,
  JoinColumn,
  Index,
} from 'typeorm';
import { ShipmentInventoryState, ShipmentStatus } from './enums';
import { Order } from './order.entity';
import { OrderItem } from './order-item.entity';
import { Warehouse } from './warehouse.entity';
import { Admin } from './admin.entity';

export interface ShipmentTrackingEvent {
  status: ShipmentStatus;
  at: string;
  location?: string | null;
  note?: string | null;
  source: 'CHECKOUT' | 'ADMIN' | 'WEBHOOK' | 'WMS';
  /** Name of the WMS employee who performed the step. */
  actorName?: string | null;
}

/**
 * One parcel of an order, fulfilled from a single warehouse (split-order routing).
 * Order lines point at their shipment through `order_items.shipment_id`.
 */
@Entity('order_shipments')
export class OrderShipment {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Index('idx_order_shipments_order')
  @Column({ name: 'order_id', type: 'uuid' })
  orderId: string;

  @ManyToOne(() => Order, (order) => order.shipments, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'order_id' })
  order: Order;

  /** e.g. `ORD-20261217-AB12C-S1` */
  @Column({ name: 'shipment_number', type: 'varchar', length: 40, unique: true })
  shipmentNumber: string;

  @Column({ name: 'warehouse_id', type: 'uuid' })
  warehouseId: string;

  @ManyToOne(() => Warehouse, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'warehouse_id' })
  warehouse: Warehouse;

  @Column({
    name: 'shipment_status',
    type: 'enum',
    enum: ShipmentStatus,
    default: ShipmentStatus.PENDING,
  })
  shipmentStatus: ShipmentStatus;

  @Column({
    name: 'inventory_state',
    type: 'enum',
    enum: ShipmentInventoryState,
    default: ShipmentInventoryState.RESERVED,
  })
  inventoryState: ShipmentInventoryState;

  @Column({ name: 'courier_name', type: 'varchar', length: 100, nullable: true })
  courierName: string | null;

  @Index('idx_order_shipments_awb')
  @Column({ name: 'awb_number', type: 'varchar', length: 120, nullable: true })
  awbNumber: string | null;

  @Column({ name: 'tracking_url', type: 'varchar', length: 500, nullable: true })
  trackingUrl: string | null;

  @Column({ name: 'estimated_delivery_date', type: 'date', nullable: true })
  estimatedDeliveryDate: string | null;

  /** Human readable promise shown to the customer, e.g. "3-5 days". */
  @Column({ name: 'estimated_delivery_label', type: 'varchar', length: 40, nullable: true })
  estimatedDeliveryLabel: string | null;

  @Column({ name: 'shipping_cents', type: 'int', default: 0 })
  shippingCents: number;

  @Column({ name: 'chargeable_weight_kg', type: 'numeric', precision: 8, scale: 3, default: 0 })
  chargeableWeightKg: string;

  // ---- WMS execution (who did what, when) ----

  @Column({ name: 'picked_by_admin_id', type: 'uuid', nullable: true })
  pickedByAdminId: string | null;

  @ManyToOne(() => Admin, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'picked_by_admin_id', foreignKeyConstraintName: 'fk_order_shipments_picked_by_admin' })
  pickedBy: Admin | null;

  @Column({ name: 'picked_at', type: 'timestamptz', nullable: true })
  pickedAt: Date | null;

  @Column({ name: 'packed_by_admin_id', type: 'uuid', nullable: true })
  packedByAdminId: string | null;

  @ManyToOne(() => Admin, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'packed_by_admin_id', foreignKeyConstraintName: 'fk_order_shipments_packed_by_admin' })
  packedBy: Admin | null;

  @Column({ name: 'packed_at', type: 'timestamptz', nullable: true })
  packedAt: Date | null;

  @Column({ name: 'package_weight_grams', type: 'int', nullable: true })
  packageWeightGrams: number | null;

  @Column({ name: 'box_size', type: 'varchar', length: 40, nullable: true })
  boxSize: string | null;

  @Column({ name: 'dispatched_by_admin_id', type: 'uuid', nullable: true })
  dispatchedByAdminId: string | null;

  @ManyToOne(() => Admin, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'dispatched_by_admin_id', foreignKeyConstraintName: 'fk_order_shipments_dispatched_by_admin' })
  dispatchedBy: Admin | null;

  @Column({ name: 'dispatched_at', type: 'timestamptz', nullable: true })
  dispatchedAt: Date | null;

  @Column({ name: 'tracking_events', type: 'jsonb', default: () => "'[]'::jsonb" })
  trackingEvents: ShipmentTrackingEvent[];

  @OneToMany(() => OrderItem, (item) => item.shipment)
  items: OrderItem[];

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}
