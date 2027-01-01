import { Check, Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';
import { Order } from './order.entity';

/**
 * AWAITING_BANK_DETAILS: COD order; the customer must add a bank account first.
 * READY:      amount fixed, waiting for an admin to send it.
 * SENDING:    sent to Razorpay, answer not known yet (check Razorpay before retrying).
 * PROCESSING: Razorpay accepted it (status pending at Razorpay).
 * PROCESSED:  money returned (Razorpay processed, or bank transfer recorded with its UTR).
 * FAILED:     Razorpay refused or failed it; can be sent again.
 * CANCELLED:  withdrawn by an admin before it was sent.
 */
export type RefundStatus = 'AWAITING_BANK_DETAILS' | 'READY' | 'SENDING' | 'PROCESSING' | 'PROCESSED' | 'FAILED' | 'CANCELLED';

/** RAZORPAY: back to the original online payment. BANK_TRANSFER: COD refunds, paid by the business and recorded. SANDBOX: test payment, no money moves. */
export type RefundMethod = 'RAZORPAY' | 'BANK_TRANSFER' | 'SANDBOX';

export type RefundReason = 'RETURN' | 'ORDER_CANCELLED' | 'PAID_AFTER_CANCELLATION';

/** FR-RET-001: money going back to a customer. Always approved and sent by a central admin. */
@Entity('refunds')
@Check('chk_refunds_status', `"status" IN ('AWAITING_BANK_DETAILS','READY','SENDING','PROCESSING','PROCESSED','FAILED','CANCELLED')`)
@Check('chk_refunds_method', `"method" IN ('RAZORPAY','BANK_TRANSFER','SANDBOX')`)
@Check('chk_refunds_reason', `"reason" IN ('RETURN','ORDER_CANCELLED','PAID_AFTER_CANCELLATION')`)
@Check('chk_refunds_amount', `"amount_cents" > 0`)
@Index('idx_refunds_order', ['orderId'])
@Index('idx_refunds_status', ['status', 'createdAt'])
export class Refund {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'refund_number', type: 'varchar', length: 32, unique: true })
  refundNumber: string;

  @Column({ name: 'order_id', type: 'uuid' })
  orderId: string;

  @ManyToOne(() => Order, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'order_id', foreignKeyConstraintName: 'fk_refunds_order' })
  order?: Order;

  @Column({ name: 'return_request_id', type: 'uuid', nullable: true })
  returnRequestId: string | null;

  @Column({ type: 'varchar', length: 30 })
  reason: RefundReason;

  @Column({ name: 'amount_cents', type: 'int' })
  amountCents: number;

  @Column({ type: 'varchar', length: 16 })
  method: RefundMethod;

  @Column({ type: 'varchar', length: 24 })
  status: RefundStatus;

  /** Razorpay payment being refunded. */
  @Column({ name: 'gateway_payment_id', type: 'varchar', length: 80, nullable: true })
  gatewayPaymentId: string | null;

  /** Razorpay refund id (rfnd_...), once Razorpay accepted it. */
  @Column({ name: 'gateway_refund_id', type: 'varchar', length: 80, nullable: true, unique: true })
  gatewayRefundId: string | null;

  /** BANK_TRANSFER: the account paid, and the bank's transfer reference. */
  @Column({ name: 'bank_account_id', type: 'uuid', nullable: true })
  bankAccountId: string | null;

  @Column({ name: 'bank_reference', type: 'varchar', length: 40, nullable: true })
  bankReference: string | null;

  @Column({ name: 'credit_note_id', type: 'uuid', nullable: true })
  creditNoteId: string | null;

  @Column({ name: 'failure_reason', type: 'varchar', length: 300, nullable: true })
  failureReason: string | null;

  @Column({ name: 'created_by_admin_id', type: 'uuid', nullable: true })
  createdByAdminId: string | null;

  @Column({ name: 'sent_by_admin_id', type: 'uuid', nullable: true })
  sentByAdminId: string | null;

  @Column({ name: 'sent_at', type: 'timestamptz', nullable: true })
  sentAt: Date | null;

  @Column({ name: 'processed_at', type: 'timestamptz', nullable: true })
  processedAt: Date | null;

  @Column({ type: 'varchar', length: 500, nullable: true })
  note: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}
