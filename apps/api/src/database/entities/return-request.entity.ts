import { Check, Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, OneToMany, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';
import { Order } from './order.entity';
import { OrderItem } from './order-item.entity';
import { OrderShipment } from './order-shipment.entity';

/**
 * REQUESTED → APPROVED → PICKUP_SCHEDULED → INSPECTED → COMPLETED
 *           ↘ REJECTED            ↘ (customer) CANCELLED
 * INSPECTED: goods checked; the refund or replacement is being made.
 * REPLACEMENT_UNAVAILABLE: accepted for replacement, but no stock can ship it: admin refunds instead.
 */
export type ReturnStatus =
  | 'REQUESTED'
  | 'APPROVED'
  | 'REJECTED'
  | 'PICKUP_SCHEDULED'
  | 'INSPECTED'
  | 'REPLACEMENT_UNAVAILABLE'
  | 'COMPLETED'
  | 'CANCELLED';

export type ReturnResolution = 'REFUND' | 'REPLACE';

export type ReturnReason =
  | 'DAMAGED'
  | 'DEFECTIVE'
  | 'WRONG_ITEM'
  | 'NOT_AS_DESCRIBED'
  | 'SIZE_FIT'
  | 'CHANGED_MIND'
  | 'OTHER';

/** FR-RET-001: a customer's request to return or replace items of one delivered parcel. */
@Entity('return_requests')
@Check('chk_return_requests_status', `"status" IN ('REQUESTED','APPROVED','REJECTED','PICKUP_SCHEDULED','INSPECTED','REPLACEMENT_UNAVAILABLE','COMPLETED','CANCELLED')`)
@Check('chk_return_requests_resolution', `"resolution" IN ('REFUND','REPLACE')`)
@Index('idx_return_requests_order', ['orderId'])
@Index('idx_return_requests_status', ['status', 'createdAt'])
@Index('idx_return_requests_warehouse', ['warehouseId', 'status'])
export class ReturnRequest {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'return_number', type: 'varchar', length: 32, unique: true })
  returnNumber: string;

  @Column({ name: 'order_id', type: 'uuid' })
  orderId: string;

  @ManyToOne(() => Order, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'order_id', foreignKeyConstraintName: 'fk_return_requests_order' })
  order?: Order;

  /** The delivered parcel the items came in. */
  @Column({ name: 'shipment_id', type: 'uuid' })
  shipmentId: string;

  @ManyToOne(() => OrderShipment, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'shipment_id', foreignKeyConstraintName: 'fk_return_requests_shipment' })
  shipment?: OrderShipment;

  /** Where the goods come back to (the parcel's warehouse). */
  @Column({ name: 'warehouse_id', type: 'uuid' })
  warehouseId: string;

  @Column({ name: 'user_id', type: 'uuid', nullable: true })
  userId: string | null;

  @Column({ type: 'varchar', length: 24, default: 'REQUESTED' })
  status: ReturnStatus;

  @Column({ type: 'varchar', length: 10 })
  resolution: ReturnResolution;

  @Column({ type: 'varchar', length: 20 })
  reason: ReturnReason;

  @Column({ name: 'customer_note', type: 'varchar', length: 1000, nullable: true })
  customerNote: string | null;

  /** CUSTOMER, or ADMIN (raised by an admin, possibly outside the normal policy). */
  @Column({ name: 'requested_by', type: 'varchar', length: 10, default: 'CUSTOMER' })
  requestedBy: 'CUSTOMER' | 'ADMIN';

  @Column({ name: 'requested_by_admin_id', type: 'uuid', nullable: true })
  requestedByAdminId: string | null;

  /** Set when an admin accepted a request outside the product's policy or window. */
  @Column({ name: 'policy_override_note', type: 'varchar', length: 500, nullable: true })
  policyOverrideNote: string | null;

  @Column({ name: 'decided_by_admin_id', type: 'uuid', nullable: true })
  decidedByAdminId: string | null;

  @Column({ name: 'decided_at', type: 'timestamptz', nullable: true })
  decidedAt: Date | null;

  @Column({ name: 'rejection_reason', type: 'varchar', length: 500, nullable: true })
  rejectionReason: string | null;

  // ----- pickup (arranged by the admin with the courier; manual, no courier API)

  @Column({ name: 'pickup_courier_name', type: 'varchar', length: 100, nullable: true })
  pickupCourierName: string | null;

  @Column({ name: 'pickup_awb_number', type: 'varchar', length: 120, nullable: true })
  pickupAwbNumber: string | null;

  @Column({ name: 'pickup_tracking_url', type: 'varchar', length: 500, nullable: true })
  pickupTrackingUrl: string | null;

  @Column({ name: 'pickup_scheduled_at', type: 'timestamptz', nullable: true })
  pickupScheduledAt: Date | null;

  // ----- receipt and inspection at the warehouse

  @Column({ name: 'inspected_at', type: 'timestamptz', nullable: true })
  inspectedAt: Date | null;

  @Column({ name: 'inspected_by_admin_id', type: 'uuid', nullable: true })
  inspectedByAdminId: string | null;

  @Column({ name: 'inspection_note', type: 'varchar', length: 1000, nullable: true })
  inspectionNote: string | null;

  @Column({ name: 'replacement_shipment_id', type: 'uuid', nullable: true })
  replacementShipmentId: string | null;

  @Column({ name: 'refund_id', type: 'uuid', nullable: true })
  refundId: string | null;

  @Column({ name: 'admin_note', type: 'varchar', length: 1000, nullable: true })
  adminNote: string | null;

  @OneToMany(() => ReturnRequestItem, (i) => i.returnRequest)
  items?: ReturnRequestItem[];

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}

@Entity('return_request_items')
@Index('uq_return_request_items_line', ['returnRequestId', 'orderItemId'], { unique: true })
@Index('idx_return_request_items_order_item', ['orderItemId'])
@Check('chk_return_request_items_qty', `"quantity" > 0 AND "restocked_qty" >= 0 AND "damaged_qty" >= 0 AND "rejected_qty" >= 0 AND "restocked_qty" + "damaged_qty" + "rejected_qty" <= "quantity"`)
export class ReturnRequestItem {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'return_request_id', type: 'uuid' })
  returnRequestId: string;

  @ManyToOne(() => ReturnRequest, (r) => r.items, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'return_request_id', foreignKeyConstraintName: 'fk_return_request_items_request' })
  returnRequest?: ReturnRequest;

  @Column({ name: 'order_item_id', type: 'uuid' })
  orderItemId: string;

  @ManyToOne(() => OrderItem, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'order_item_id', foreignKeyConstraintName: 'fk_return_request_items_order_item' })
  orderItem?: OrderItem;

  @Column({ type: 'int' })
  quantity: number;

  /** Inspection: back on sale. */
  @Column({ name: 'restocked_qty', type: 'int', default: 0 })
  restockedQty: number;

  /** Inspection: accepted (the customer's claim stands) but not sellable; goes to damaged stock. */
  @Column({ name: 'damaged_qty', type: 'int', default: 0 })
  damagedQty: number;

  /** Inspection: not accepted (not our item, used, missing): no refund or replacement for these. */
  @Column({ name: 'rejected_qty', type: 'int', default: 0 })
  rejectedQty: number;

  /** Refund worked out for the accepted units (GST included). */
  @Column({ name: 'refund_cents', type: 'int', default: 0 })
  refundCents: number;
}
