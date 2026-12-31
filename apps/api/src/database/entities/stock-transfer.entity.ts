import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { Admin } from './admin.entity';
import { GstRegistration } from './gst-registration.entity';
import { ProductVariant } from './product-variant.entity';
import { Warehouse } from './warehouse.entity';

/**
 * REQUESTED → APPROVED (source stock reserved) → IN_TRANSIT (dispatched with documents)
 * → PARTIALLY_RECEIVED → RECEIVED (everything accounted for) or CLOSED (remaining units
 * written off as a discrepancy). CANCELLED and REJECTED end it before dispatch.
 */
export enum StockTransferStatus {
  REQUESTED = 'REQUESTED',
  APPROVED = 'APPROVED',
  REJECTED = 'REJECTED',
  CANCELLED = 'CANCELLED',
  IN_TRANSIT = 'IN_TRANSIT',
  PARTIALLY_RECEIVED = 'PARTIALLY_RECEIVED',
  RECEIVED = 'RECEIVED',
  CLOSED = 'CLOSED',
}

/**
 * How the transfer was treated for GST, worked out from the two warehouses' registrations.
 * SAME_REGISTRATION: both under one GSTIN (a movement inside one registration).
 * DISTINCT_REGISTRATIONS: different GSTINs (may be a taxable supply between distinct persons).
 * NOT_DETERMINED: at least one warehouse has no registration linked.
 * The system records the documents the business issued; it does not decide the law.
 */
export enum TransferTaxTreatment {
  SAME_REGISTRATION = 'SAME_REGISTRATION',
  DISTINCT_REGISTRATIONS = 'DISTINCT_REGISTRATIONS',
  NOT_DETERMINED = 'NOT_DETERMINED',
}

export enum TransferDocumentType {
  DELIVERY_CHALLAN = 'DELIVERY_CHALLAN',
  TAX_INVOICE = 'TAX_INVOICE',
}

@Entity('stock_transfers')
@Check('chk_stock_transfers_distinct', '"source_warehouse_id" <> "destination_warehouse_id"')
@Index('idx_stock_transfers_status', ['status'])
export class StockTransfer {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  /** Human reference, e.g. TRF-20261231-0001. */
  @Column({ name: 'transfer_number', type: 'varchar', length: 24, unique: true })
  transferNumber: string;

  @Column({ name: 'source_warehouse_id', type: 'uuid' })
  sourceWarehouseId: string;

  @ManyToOne(() => Warehouse, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'source_warehouse_id', foreignKeyConstraintName: 'fk_stock_transfers_source' })
  sourceWarehouse?: Warehouse;

  @Column({ name: 'destination_warehouse_id', type: 'uuid' })
  destinationWarehouseId: string;

  @ManyToOne(() => Warehouse, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'destination_warehouse_id', foreignKeyConstraintName: 'fk_stock_transfers_destination' })
  destinationWarehouse?: Warehouse;

  @Column({ type: 'enum', enum: StockTransferStatus, enumName: 'stock_transfer_status', default: StockTransferStatus.REQUESTED })
  status: StockTransferStatus;

  @Column({ type: 'varchar', length: 500, nullable: true })
  reason: string | null;

  // ----- tax and documents, fixed at dispatch
  @Column({ name: 'tax_treatment', type: 'enum', enum: TransferTaxTreatment, enumName: 'transfer_tax_treatment', nullable: true })
  taxTreatment: TransferTaxTreatment | null;

  @Column({ name: 'source_gst_registration_id', type: 'uuid', nullable: true })
  sourceGstRegistrationId: string | null;

  @ManyToOne(() => GstRegistration, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'source_gst_registration_id', foreignKeyConstraintName: 'fk_stock_transfers_source_gst' })
  sourceGstRegistration?: GstRegistration | null;

  @Column({ name: 'destination_gst_registration_id', type: 'uuid', nullable: true })
  destinationGstRegistrationId: string | null;

  @ManyToOne(() => GstRegistration, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'destination_gst_registration_id', foreignKeyConstraintName: 'fk_stock_transfers_destination_gst' })
  destinationGstRegistration?: GstRegistration | null;

  @Column({ name: 'document_type', type: 'enum', enum: TransferDocumentType, enumName: 'transfer_document_type', nullable: true })
  documentType: TransferDocumentType | null;

  /** Number of the challan or invoice the business issued outside this system. */
  @Column({ name: 'document_number', type: 'varchar', length: 40, nullable: true })
  documentNumber: string | null;

  /** E-way bill number generated on the government portal, if one was needed. Never generated here. */
  @Column({ name: 'eway_bill_number', type: 'varchar', length: 20, nullable: true })
  ewayBillNumber: string | null;

  /** Set when dispatch went ahead with the tax treatment not determined; names who accepted that. */
  @Column({ name: 'tax_acknowledged_by', type: 'varchar', length: 160, nullable: true })
  taxAcknowledgedBy: string | null;

  @Column({ name: 'carrier_name', type: 'varchar', length: 120, nullable: true })
  carrierName: string | null;

  /** LR / docket / vehicle number given by the carrier. */
  @Column({ name: 'carrier_reference', type: 'varchar', length: 60, nullable: true })
  carrierReference: string | null;

  /** Sum of items' declared value at dispatch, paise. */
  @Column({ name: 'declared_value_cents', type: 'bigint', nullable: true, transformer: { to: (v) => v, from: (v) => (v == null ? null : Number(v)) } })
  declaredValueCents: number | null;

  @Column({ name: 'has_discrepancy', type: 'boolean', default: false })
  hasDiscrepancy: boolean;

  // ----- people and times
  @Column({ name: 'requested_by_admin_id', type: 'uuid', nullable: true })
  requestedByAdminId: string | null;

  @ManyToOne(() => Admin, { onDelete: 'SET NULL' })
  @JoinColumn({ name: 'requested_by_admin_id', foreignKeyConstraintName: 'fk_stock_transfers_requested_by' })
  requestedBy?: Admin | null;

  @Column({ name: 'approved_by_admin_id', type: 'uuid', nullable: true })
  approvedByAdminId: string | null;

  @ManyToOne(() => Admin, { onDelete: 'SET NULL' })
  @JoinColumn({ name: 'approved_by_admin_id', foreignKeyConstraintName: 'fk_stock_transfers_approved_by' })
  approvedBy?: Admin | null;

  @Column({ name: 'approved_at', type: 'timestamptz', nullable: true })
  approvedAt: Date | null;

  @Column({ name: 'dispatched_at', type: 'timestamptz', nullable: true })
  dispatchedAt: Date | null;

  @Column({ name: 'received_at', type: 'timestamptz', nullable: true })
  receivedAt: Date | null;

  @Column({ name: 'closed_at', type: 'timestamptz', nullable: true })
  closedAt: Date | null;

  @OneToMany(() => StockTransferItem, (i) => i.transfer)
  items?: StockTransferItem[];

  @OneToMany(() => StockTransferEvent, (e) => e.transfer)
  events?: StockTransferEvent[];

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}

/**
 * One SKU on a transfer. requested ≥ dispatched; dispatched = received + damaged + short + still in transit.
 */
@Entity('stock_transfer_items')
@Index('uq_stock_transfer_items_variant', ['transferId', 'variantId'], { unique: true })
@Check(
  'chk_stock_transfer_items_qty',
  '"requested_qty" > 0 AND "dispatched_qty" >= 0 AND "dispatched_qty" <= "requested_qty" AND "received_qty" >= 0 AND "damaged_qty" >= 0 AND "short_qty" >= 0 AND "received_qty" + "damaged_qty" + "short_qty" <= "dispatched_qty"',
)
export class StockTransferItem {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'transfer_id', type: 'uuid' })
  transferId: string;

  @ManyToOne(() => StockTransfer, (t) => t.items, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'transfer_id', foreignKeyConstraintName: 'fk_stock_transfer_items_transfer' })
  transfer?: StockTransfer;

  @Column({ name: 'variant_id', type: 'uuid' })
  variantId: string;

  @ManyToOne(() => ProductVariant, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'variant_id', foreignKeyConstraintName: 'fk_stock_transfer_items_variant' })
  variant?: ProductVariant;

  @Column({ name: 'requested_qty', type: 'int' })
  requestedQty: number;

  @Column({ name: 'dispatched_qty', type: 'int', default: 0 })
  dispatchedQty: number;

  /** Arrived in sellable condition. */
  @Column({ name: 'received_qty', type: 'int', default: 0 })
  receivedQty: number;

  /** Arrived damaged (booked into the destination's damaged stock). */
  @Column({ name: 'damaged_qty', type: 'int', default: 0 })
  damagedQty: number;

  /** Never arrived; written off when the transfer was closed. */
  @Column({ name: 'short_qty', type: 'int', default: 0 })
  shortQty: number;

  /** Declared value per unit for the transport documents, paise. Entered by the admin. */
  @Column({ name: 'unit_value_cents', type: 'int', nullable: true })
  unitValueCents: number | null;
}

@Entity('stock_transfer_events')
@Index('idx_stock_transfer_events_transfer', ['transferId', 'createdAt'])
export class StockTransferEvent {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'transfer_id', type: 'uuid' })
  transferId: string;

  @ManyToOne(() => StockTransfer, (t) => t.events, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'transfer_id', foreignKeyConstraintName: 'fk_stock_transfer_events_transfer' })
  transfer?: StockTransfer;

  @Column({ type: 'varchar', length: 40 })
  event: string;

  @Column({ name: 'actor_admin_id', type: 'uuid', nullable: true })
  actorAdminId: string | null;

  @ManyToOne(() => Admin, { onDelete: 'SET NULL' })
  @JoinColumn({ name: 'actor_admin_id', foreignKeyConstraintName: 'fk_stock_transfer_events_actor' })
  actor?: Admin | null;

  @Column({ name: 'actor_name', type: 'varchar', length: 160, nullable: true })
  actorName: string | null;

  @Column({ type: 'varchar', length: 500, nullable: true })
  note: string | null;

  @Column({ type: 'jsonb', nullable: true })
  details: Record<string, unknown> | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
}
