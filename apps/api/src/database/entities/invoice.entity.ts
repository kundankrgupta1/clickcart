import { Check, Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, OneToMany, PrimaryColumn, PrimaryGeneratedColumn } from 'typeorm';
import { Order } from './order.entity';
import { OrderShipment } from './order-shipment.entity';

/** Seller details printed on the invoice, copied at issue so later edits never change it. */
export interface InvoiceSeller {
  /** Trade name (owner decision 2027-01-01: only the trade name is printed). */
  name: string;
  /** Legal name: not printed, but required in the e-invoice JSON. */
  legalName: string;
  gstin: string;
  address: string;
  city: string | null;
  pincode: string | null;
  stateCode: string;
  stateName: string;
  email: string | null;
  phone: string | null;
  website: string | null;
  /** Footer printed on this invoice (the jurisdiction line included), as it was when issued. */
  footer?: string[];
}

export interface InvoiceParty {
  name: string;
  /** B2B only. */
  gstin: string | null;
  line1: string;
  line2: string | null;
  city: string;
  state: string;
  stateCode: string | null;
  pincode: string;
  phone: string | null;
}

export type InvoiceStatus = 'ISSUED' | 'CANCELLED';
/** NOT_APPLICABLE: B2C, or e-invoicing switched off when issued. PENDING: B2B waiting for an IRN. */
export type IrnStatus = 'NOT_APPLICABLE' | 'PENDING' | 'REGISTERED' | 'CANCELLED';

/**
 * FR-INVC-001: one GST tax invoice per parcel, issued when the parcel is dispatched. Everything
 * printed is stored here, so an invoice can be reprinted exactly as issued.
 */
@Entity('invoices')
@Check('chk_invoices_irn_status', `"irn_status" IN ('NOT_APPLICABLE','PENDING','REGISTERED','CANCELLED')`)
@Check('chk_invoices_status', `"status" IN ('ISSUED','CANCELLED')`)
@Index('idx_invoices_date', ['invoiceDate'])
@Index('idx_invoices_order', ['orderId'])
export class Invoice {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  /** e.g. KE/26-27/00001 (at most 16 characters, rule 46(b)). */
  @Column({ name: 'invoice_number', type: 'varchar', length: 16, unique: true })
  invoiceNumber: string;

  /** Indian financial year, e.g. 26-27. */
  @Column({ name: 'financial_year', type: 'char', length: 5 })
  financialYear: string;

  @Column({ name: 'invoice_date', type: 'timestamptz' })
  invoiceDate: Date;

  @Column({ type: 'varchar', length: 12, default: 'ISSUED' })
  status: InvoiceStatus;

  @Column({ name: 'order_id', type: 'uuid' })
  orderId: string;

  @ManyToOne(() => Order, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'order_id', foreignKeyConstraintName: 'fk_invoices_order' })
  order?: Order;

  @Column({ name: 'shipment_id', type: 'uuid', unique: true })
  shipmentId: string;

  @ManyToOne(() => OrderShipment, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'shipment_id', foreignKeyConstraintName: 'fk_invoices_shipment' })
  shipment?: OrderShipment;

  @Column({ name: 'warehouse_id', type: 'uuid' })
  warehouseId: string;

  @Column({ name: 'gst_registration_id', type: 'uuid' })
  gstRegistrationId: string;

  @Column({ type: 'jsonb' })
  seller: InvoiceSeller;

  @Column({ name: 'bill_to', type: 'jsonb' })
  billTo: InvoiceParty;

  @Column({ name: 'ship_to', type: 'jsonb' })
  shipTo: InvoiceParty;

  @Column({ name: 'is_b2b', type: 'boolean', default: false })
  isB2b: boolean;

  @Column({ name: 'place_of_supply_code', type: 'char', length: 2 })
  placeOfSupplyCode: string;

  /** True when supplier state = place of supply (CGST + SGST/UTGST), false for IGST. */
  @Column({ name: 'intra_state', type: 'boolean' })
  intraState: boolean;

  @Column({ name: 'reverse_charge', type: 'boolean', default: false })
  reverseCharge: boolean;

  @Column({ name: 'taxable_cents', type: 'int' })
  taxableCents: number;

  @Column({ name: 'cgst_cents', type: 'int', default: 0 })
  cgstCents: number;

  @Column({ name: 'sgst_cents', type: 'int', default: 0 })
  sgstCents: number;

  @Column({ name: 'utgst_cents', type: 'int', default: 0 })
  utgstCents: number;

  @Column({ name: 'igst_cents', type: 'int', default: 0 })
  igstCents: number;

  @Column({ name: 'cess_cents', type: 'int', default: 0 })
  cessCents: number;

  /** What the customer paid for this parcel (goods + delivery). */
  @Column({ name: 'total_cents', type: 'int' })
  totalCents: number;

  /** Problems to review, e.g. a line taxed at the provisional rate or without HSN. */
  @Column({ type: 'jsonb', default: () => "'[]'::jsonb" })
  warnings: string[];

  @Column({ name: 'order_number', type: 'varchar', length: 32 })
  orderNumber: string;

  @Column({ name: 'order_date', type: 'timestamptz' })
  orderDate: Date;

  @Column({ name: 'courier_name', type: 'varchar', length: 100, nullable: true })
  courierName: string | null;

  @Column({ name: 'awb_number', type: 'varchar', length: 120, nullable: true })
  awbNumber: string | null;

  // ----- e-invoice (IRN). Filled from the IRP's answer; nothing here is generated locally.

  @Column({ name: 'irn_status', type: 'varchar', length: 16, default: 'NOT_APPLICABLE' })
  irnStatus: IrnStatus;

  @Column({ type: 'char', length: 64, nullable: true, unique: true })
  irn: string | null;

  @Column({ name: 'irn_ack_no', type: 'varchar', length: 20, nullable: true })
  irnAckNo: string | null;

  @Column({ name: 'irn_ack_date', type: 'timestamptz', nullable: true })
  irnAckDate: Date | null;

  /** The IRP's signed QR payload (a JWT); printed as a QR code. */
  @Column({ name: 'irn_signed_qr', type: 'text', nullable: true })
  irnSignedQr: string | null;

  @Column({ name: 'irn_entered_by_admin_id', type: 'uuid', nullable: true })
  irnEnteredByAdminId: string | null;

  @Column({ name: 'irn_entered_at', type: 'timestamptz', nullable: true })
  irnEnteredAt: Date | null;

  @Column({ name: 'issued_by_admin_id', type: 'uuid', nullable: true })
  issuedByAdminId: string | null;

  @OneToMany(() => InvoiceLine, (l) => l.invoice)
  lines?: InvoiceLine[];

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
}

export type InvoiceLineKind = 'GOODS' | 'SHIPPING';
/** PRODUCT_SLAB: the product's GST slab. PROVISIONAL: no slab chosen, provisional rate. COMPOSITE: delivery taxed at the main item's rate. */
export type InvoiceRateBasis = 'PRODUCT_SLAB' | 'PROVISIONAL' | 'COMPOSITE';

@Entity('invoice_lines')
@Check('chk_invoice_lines_kind', `"kind" IN ('GOODS','SHIPPING')`)
@Index('idx_invoice_lines_invoice', ['invoiceId', 'lineNo'], { unique: true })
export class InvoiceLine {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'invoice_id', type: 'uuid' })
  invoiceId: string;

  @ManyToOne(() => Invoice, (i) => i.lines, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'invoice_id', foreignKeyConstraintName: 'fk_invoice_lines_invoice' })
  invoice?: Invoice;

  @Column({ name: 'line_no', type: 'smallint' })
  lineNo: number;

  @Column({ type: 'varchar', length: 10 })
  kind: InvoiceLineKind;

  @Column({ name: 'order_item_id', type: 'uuid', nullable: true })
  orderItemId: string | null;

  @Column({ type: 'varchar', length: 300 })
  description: string;

  @Column({ type: 'varchar', length: 80, nullable: true })
  sku: string | null;

  @Column({ name: 'hsn_code', type: 'varchar', length: 8, nullable: true })
  hsnCode: string | null;

  @Column({ type: 'int' })
  quantity: number;

  /** Price per unit as listed (GST included). */
  @Column({ name: 'unit_price_cents', type: 'int' })
  unitPriceCents: number;

  @Column({ name: 'discount_cents', type: 'int', default: 0 })
  discountCents: number;

  @Column({ name: 'taxable_cents', type: 'int' })
  taxableCents: number;

  @Column({ name: 'rate_bps', type: 'int' })
  rateBps: number;

  @Column({ name: 'rate_basis', type: 'varchar', length: 16 })
  rateBasis: InvoiceRateBasis;

  @Column({ name: 'cgst_cents', type: 'int', default: 0 })
  cgstCents: number;

  @Column({ name: 'sgst_cents', type: 'int', default: 0 })
  sgstCents: number;

  @Column({ name: 'utgst_cents', type: 'int', default: 0 })
  utgstCents: number;

  @Column({ name: 'igst_cents', type: 'int', default: 0 })
  igstCents: number;

  @Column({ name: 'cess_cents', type: 'int', default: 0 })
  cessCents: number;

  /** What the customer paid for the line (taxable + tax). */
  @Column({ name: 'total_cents', type: 'int' })
  totalCents: number;
}

/**
 * Gap-free document numbers, one counter per series and financial year. The counter is raised
 * inside the transaction that issues the document, so a rolled-back issue never uses a number.
 */
@Entity('document_series')
export class DocumentSeries {
  /** INVOICE or CREDIT_NOTE. */
  @PrimaryColumn({ type: 'varchar', length: 20 })
  series: string;

  @PrimaryColumn({ name: 'financial_year', type: 'char', length: 5 })
  financialYear: string;

  @Column({ name: 'last_number', type: 'int', default: 0 })
  lastNumber: number;
}
