import {
  Check,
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
@Check('chk_order_shipments_awb_source', "\"awb_source\" IS NULL OR \"awb_source\" IN ('MANUAL_ENTRY', 'PROVIDER')")
@Check('chk_order_shipments_estimate_source', "\"estimate_source\" IS NULL OR \"estimate_source\" IN ('INTERNAL_RULES', 'PROVIDER', 'FALLBACK')")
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

  // ---- FR-DEL-001: how the estimate was made (an estimate, never a commitment) ----

  @Column({ name: 'estimated_dispatch_date', type: 'date', nullable: true })
  estimatedDispatchDate: string | null;

  /** Start of the window; estimated_delivery_date is its end. */
  @Column({ name: 'estimated_delivery_start', type: 'date', nullable: true })
  estimatedDeliveryStart: string | null;

  @Column({ name: 'estimate_source', type: 'varchar', length: 20, nullable: true })
  estimateSource: 'INTERNAL_RULES' | 'PROVIDER' | 'FALLBACK' | null;

  @Column({ name: 'estimate_provider', type: 'varchar', length: 40, nullable: true })
  estimateProvider: string | null;

  @Column({ name: 'estimate_calculated_at', type: 'timestamptz', nullable: true })
  estimateCalculatedAt: Date | null;

  /** The rule or quote used, e.g. rate-card:v1:REGIONAL. */
  @Column({ name: 'estimate_rule_ref', type: 'varchar', length: 80, nullable: true })
  estimateRuleRef: string | null;

  // ---- FR-LOG-001: who booked the courier ----

  /** MANUAL: booked by staff with the courier, AWB typed in. API: booked through a provider. */
  @Column({ name: 'logistics_mode', type: 'varchar', length: 20, default: 'MANUAL' })
  logisticsMode: 'MANUAL' | 'API';

  @Column({ name: 'logistics_provider', type: 'varchar', length: 40, nullable: true })
  logisticsProvider: string | null;

  /** MANUAL_ENTRY: typed in from the courier's receipt. PROVIDER: returned by the courier's API. */
  @Column({ name: 'awb_source', type: 'varchar', length: 20, nullable: true })
  awbSource: 'MANUAL_ENTRY' | 'PROVIDER' | null;

  @Column({ name: 'awb_entered_by_admin_id', type: 'uuid', nullable: true })
  awbEnteredByAdminId: string | null;

  @Column({ name: 'awb_entered_at', type: 'timestamptz', nullable: true })
  awbEnteredAt: Date | null;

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

  /** FR-RET-001: when the parcel was delivered; the return window counts from here. */
  @Column({ name: 'delivered_at', type: 'timestamptz', nullable: true })
  deliveredAt: Date | null;

  /** ORDER: bought goods. REPLACEMENT: free replacement for an accepted return (no tax invoice). */
  @Column({ type: 'varchar', length: 12, default: 'ORDER' })
  kind: 'ORDER' | 'REPLACEMENT';

  /** REPLACEMENT parcels: the return they replace. */
  @Column({ name: 'return_request_id', type: 'uuid', nullable: true })
  returnRequestId: string | null;

  @OneToMany(() => OrderItem, (item) => item.shipment)
  items: OrderItem[];

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}
