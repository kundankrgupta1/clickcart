import { Check, Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, OneToMany, PrimaryGeneratedColumn } from 'typeorm';
import { Invoice, InvoiceParty, InvoiceSeller, IrnStatus } from './invoice.entity';
import { Order } from './order.entity';

export type CreditNoteReason = 'SALES_RETURN' | 'POST_SALE_ADJUSTMENT';

/**
 * FR-RET-001: a GST credit note (CGST Act s.34) against one tax invoice, issued when returned
 * goods are accepted and a refund is due. Seller, buyer and place of supply are copied from the
 * original invoice; amounts reverse the invoice lines in proportion to the quantity returned.
 */
@Entity('credit_notes')
@Check('chk_credit_notes_irn_status', `"irn_status" IN ('NOT_APPLICABLE','PENDING','REGISTERED','CANCELLED')`)
@Check('chk_credit_notes_reason', `"reason" IN ('SALES_RETURN','POST_SALE_ADJUSTMENT')`)
@Index('idx_credit_notes_invoice', ['invoiceId'])
@Index('idx_credit_notes_order', ['orderId'])
@Index('idx_credit_notes_date', ['noteDate'])
export class CreditNote {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  /** e.g. KE/CN/26-27/001 (at most 16 characters). */
  @Column({ name: 'credit_note_number', type: 'varchar', length: 16, unique: true })
  creditNoteNumber: string;

  @Column({ name: 'financial_year', type: 'char', length: 5 })
  financialYear: string;

  @Column({ name: 'note_date', type: 'timestamptz' })
  noteDate: Date;

  @Column({ type: 'varchar', length: 12, default: 'ISSUED' })
  status: 'ISSUED' | 'CANCELLED';

  @Column({ type: 'varchar', length: 30, default: 'SALES_RETURN' })
  reason: CreditNoteReason;

  @Column({ name: 'invoice_id', type: 'uuid' })
  invoiceId: string;

  @ManyToOne(() => Invoice, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'invoice_id', foreignKeyConstraintName: 'fk_credit_notes_invoice' })
  invoice?: Invoice;

  /** Copied from the invoice for printing: "against invoice X dated Y". */
  @Column({ name: 'invoice_number', type: 'varchar', length: 16 })
  invoiceNumber: string;

  @Column({ name: 'invoice_date', type: 'timestamptz' })
  invoiceDate: Date;

  @Column({ name: 'order_id', type: 'uuid' })
  orderId: string;

  @ManyToOne(() => Order, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'order_id', foreignKeyConstraintName: 'fk_credit_notes_order' })
  order?: Order;

  @Column({ name: 'order_number', type: 'varchar', length: 32 })
  orderNumber: string;

  @Column({ name: 'order_date', type: 'timestamptz' })
  orderDate: Date;

  @Column({ name: 'return_request_id', type: 'uuid', nullable: true })
  returnRequestId: string | null;

  @Column({ name: 'refund_id', type: 'uuid', nullable: true })
  refundId: string | null;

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

  @Column({ name: 'intra_state', type: 'boolean' })
  intraState: boolean;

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

  /** Value credited (goods + any delivery charge credited), equal to the refund it backs. */
  @Column({ name: 'total_cents', type: 'int' })
  totalCents: number;

  @Column({ type: 'jsonb', default: () => "'[]'::jsonb" })
  warnings: string[];

  // ----- e-invoice (IRN) for B2B credit notes, entered from the IRP as for invoices.

  @Column({ name: 'irn_status', type: 'varchar', length: 16, default: 'NOT_APPLICABLE' })
  irnStatus: IrnStatus;

  @Column({ type: 'char', length: 64, nullable: true, unique: true })
  irn: string | null;

  @Column({ name: 'irn_ack_no', type: 'varchar', length: 20, nullable: true })
  irnAckNo: string | null;

  @Column({ name: 'irn_ack_date', type: 'timestamptz', nullable: true })
  irnAckDate: Date | null;

  @Column({ name: 'irn_signed_qr', type: 'text', nullable: true })
  irnSignedQr: string | null;

  @Column({ name: 'irn_entered_by_admin_id', type: 'uuid', nullable: true })
  irnEnteredByAdminId: string | null;

  @Column({ name: 'irn_entered_at', type: 'timestamptz', nullable: true })
  irnEnteredAt: Date | null;

  @Column({ name: 'issued_by_admin_id', type: 'uuid', nullable: true })
  issuedByAdminId: string | null;

  @OneToMany(() => CreditNoteLine, (l) => l.creditNote)
  lines?: CreditNoteLine[];

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
}

@Entity('credit_note_lines')
@Index('uq_credit_note_lines_no', ['creditNoteId', 'lineNo'], { unique: true })
@Index('idx_credit_note_lines_invoice_line', ['invoiceLineId'])
export class CreditNoteLine {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'credit_note_id', type: 'uuid' })
  creditNoteId: string;

  @ManyToOne(() => CreditNote, (n) => n.lines, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'credit_note_id', foreignKeyConstraintName: 'fk_credit_note_lines_note' })
  creditNote?: CreditNote;

  @Column({ name: 'line_no', type: 'smallint' })
  lineNo: number;

  @Column({ type: 'varchar', length: 10 })
  kind: 'GOODS' | 'SHIPPING';

  /** The invoice line this reverses (part of). */
  @Column({ name: 'invoice_line_id', type: 'uuid' })
  invoiceLineId: string;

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

  /** From the invoice line (GST included). */
  @Column({ name: 'unit_price_cents', type: 'int' })
  unitPriceCents: number;

  @Column({ name: 'discount_cents', type: 'int', default: 0 })
  discountCents: number;

  @Column({ name: 'taxable_cents', type: 'int' })
  taxableCents: number;

  @Column({ name: 'rate_bps', type: 'int' })
  rateBps: number;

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

  @Column({ name: 'total_cents', type: 'int' })
  totalCents: number;
}
