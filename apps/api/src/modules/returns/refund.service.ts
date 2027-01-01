import { BadRequestException, ConflictException, Injectable, Logger, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomInt } from 'crypto';
import { DataSource, EntityManager, In } from 'typeorm';
import {
  CreditNote,
  Order,
  OrderStatus,
  OrderStatusHistory,
  PaymentProvider,
  PaymentStatus,
  Refund,
  RefundReason,
  ReturnRequest,
  User,
} from '../../database/entities';
import { PaymentGatewayRegistry } from '../payments/payment-gateway.registry';
import { BankAccountService } from './bank-account.service';
import { documentNumber, LIVE_REFUND, rupees, SENDABLE_REFUND } from './return-rules';

const SANDBOX_PREFIX = 'rzp_sandbox_';

export interface RefundListQuery {
  status?: string;
  method?: string;
  q?: string;
  page?: number;
  limit?: number;
}

/**
 * FR-RET-001: refunds. Owner decisions 2027-01-01: refunds are approved and sent by an admin;
 * online payments go back through Razorpay to the original method; COD refunds are paid by
 * bank transfer to the customer's own account and recorded with the bank reference (UTR).
 */
@Injectable()
export class RefundService {
  private readonly logger = new Logger(RefundService.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly payments: PaymentGatewayRegistry,
    private readonly bank: BankAccountService,
    private readonly config: ConfigService,
  ) {}

  private history(m: EntityManager, order: Order, note: string) {
    return m.save(OrderStatusHistory, m.create(OrderStatusHistory, { orderId: order.id, status: order.status, note: note.slice(0, 255), notifiedEmail: false }));
  }

  /** Still refundable: the order total less every refund that is not cancelled. */
  private async headroom(m: EntityManager, order: Order) {
    const [{ sum }] = await m.query(`SELECT COALESCE(SUM(amount_cents),0)::int AS sum FROM refunds WHERE order_id = $1 AND status = ANY($2)`, [
      order.id,
      [...LIVE_REFUND],
    ]);
    return order.totalCents - Number(sum);
  }

  private methodFor(order: Order): Refund['method'] {
    if (order.paymentProvider === PaymentProvider.COD) return 'BANK_TRANSFER';
    return order.paymentReference?.startsWith(SANDBOX_PREFIX) ? 'SANDBOX' : 'RAZORPAY';
  }

  /** Creates a refund in the caller's transaction (order row locked by the caller or here). */
  async create(
    m: EntityManager,
    input: { order: Order; reason: RefundReason; amountCents: number; returnRequestId?: string | null; creditNoteId?: string | null; actorAdminId: string | null; note?: string | null },
  ): Promise<Refund> {
    const order = input.order;
    if (!Number.isInteger(input.amountCents) || input.amountCents <= 0) throw new BadRequestException('Nothing to refund');
    const room = await this.headroom(m, order);
    if (input.amountCents > room) {
      throw new ConflictException(`Only ${rupees(Math.max(room, 0))} of ${order.orderNumber} can still be refunded (${rupees(input.amountCents)} asked)`);
    }
    const method = this.methodFor(order);
    let bankAccountId: string | null = null;
    if (method === 'BANK_TRANSFER' && order.userId) bankAccountId = await this.bank.idFor(order.userId, m);
    const refund = await m.save(
      Refund,
      m.create(Refund, {
        refundNumber: documentNumber('RFD', new Date(), randomInt),
        orderId: order.id,
        returnRequestId: input.returnRequestId ?? null,
        reason: input.reason,
        amountCents: input.amountCents,
        method,
        status: method === 'BANK_TRANSFER' && !bankAccountId ? 'AWAITING_BANK_DETAILS' : 'READY',
        gatewayPaymentId: method === 'BANK_TRANSFER' ? null : order.gatewayPaymentId,
        bankAccountId,
        creditNoteId: input.creditNoteId ?? null,
        createdByAdminId: input.actorAdminId,
        note: input.note ?? null,
      }),
    );
    if (input.creditNoteId) await m.update(CreditNote, { id: input.creditNoteId }, { refundId: refund.id });
    await this.history(m, order, `Refund ${refund.refundNumber} of ${rupees(refund.amountCents)} created (${method === 'BANK_TRANSFER' ? 'to bank account' : 'to the original payment'}); waiting for approval.`);
    return refund;
  }

  /**
   * A paid online order cancelled before dispatch: refund what is left, once. Nothing for COD
   * (nothing was paid) or unpaid orders. Runs in the cancellation's transaction.
   */
  async createForCancellation(m: EntityManager, order: Order, actorAdminId: string | null, reason: RefundReason = 'ORDER_CANCELLED'): Promise<Refund | null> {
    if (order.paymentProvider === PaymentProvider.COD || order.paymentStatus !== PaymentStatus.PAID) return null;
    const existing = await m.findOne(Refund, { where: { orderId: order.id, reason: In(['ORDER_CANCELLED', 'PAID_AFTER_CANCELLATION']), status: In([...LIVE_REFUND]) } });
    if (existing) return null;
    const room = await this.headroom(m, order);
    if (room <= 0) return null;
    return this.create(m, { order, reason, amountCents: room, actorAdminId });
  }

  /** Admin: refund a cancelled order that was paid (e.g. paid after it was cancelled). */
  async createForCancelledOrder(orderId: string, adminId: string) {
    return this.dataSource.transaction(async (m) => {
      const order = await m.findOne(Order, { where: { id: orderId }, lock: { mode: 'pessimistic_write' } });
      if (!order) throw new NotFoundException('Order not found');
      if (order.status !== OrderStatus.CANCELLED) throw new BadRequestException('Only a cancelled order can be refunded this way; delivered goods are refunded through a return');
      if (order.paymentStatus !== PaymentStatus.PAID) throw new BadRequestException(`Payment is ${order.paymentStatus.toLowerCase()}; there is nothing to refund`);
      const r = await this.createForCancellation(m, order, adminId, order.paymentIssue === 'PAID_AFTER_CANCELLATION' ? 'PAID_AFTER_CANCELLATION' : 'ORDER_CANCELLED');
      if (!r) throw new ConflictException('A refund for this cancellation already exists');
      return r;
    });
  }

  /** Bank account added: the customer's COD refunds waiting for it become ready to pay. */
  async attachBankAccount(userId: string, bankAccountId: string, m: EntityManager = this.dataSource.manager) {
    await m.query(
      `UPDATE refunds r SET bank_account_id = $2, status = CASE WHEN r.status = 'AWAITING_BANK_DETAILS' THEN 'READY' ELSE r.status END, updated_at = now()
         FROM orders o
        WHERE o.id = r.order_id AND o.user_id = $1 AND r.method = 'BANK_TRANSFER' AND r.status IN ('AWAITING_BANK_DETAILS', 'READY', 'FAILED')`,
      [userId, bankAccountId],
    );
  }

  /** The refund reached the customer: order totals, payment status and the return follow. */
  private async markProcessed(m: EntityManager, refund: Refund, note: string) {
    refund.status = 'PROCESSED';
    refund.processedAt = new Date();
    refund.failureReason = null;
    await m.save(Refund, refund);
    const order = await m.findOneOrFail(Order, { where: { id: refund.orderId }, lock: { mode: 'pessimistic_write' } });
    order.refundedCents = (order.refundedCents ?? 0) + refund.amountCents;
    if (order.refundedCents >= order.totalCents && order.paymentStatus === PaymentStatus.PAID) order.paymentStatus = PaymentStatus.REFUNDED;
    await m.save(Order, order);
    await this.history(m, order, note);
    if (refund.returnRequestId) {
      await m.update(ReturnRequest, { id: refund.returnRequestId, status: 'INSPECTED' }, { status: 'COMPLETED' });
    }
  }

  private async lockRefund(m: EntityManager, id: string) {
    const r = await m.findOne(Refund, { where: { id }, lock: { mode: 'pessimistic_write' } });
    if (!r) throw new NotFoundException('Refund not found');
    return r;
  }

  /**
   * Admin approves and sends. RAZORPAY: calls Razorpay; SANDBOX: test payment, recorded without
   * money moving (never in production). BANK_TRANSFER is paid outside and recorded with its UTR.
   */
  async send(id: string, adminId: string) {
    const claimed = await this.dataSource.transaction(async (m) => {
      const r = await this.lockRefund(m, id);
      if (!SENDABLE_REFUND.has(r.status)) throw new ConflictException(`Refund ${r.refundNumber} is ${r.status.toLowerCase().replace(/_/g, ' ')}; it cannot be sent now`);
      if (r.method === 'BANK_TRANSFER') throw new BadRequestException('COD refunds are paid by bank transfer: pay the customer, then record the bank reference (UTR)');
      if (r.method === 'SANDBOX') {
        if (this.config.get<string>('NODE_ENV') === 'production') throw new BadRequestException('Test (sandbox) payments cannot exist in production');
        r.sentByAdminId = adminId;
        r.sentAt = new Date();
        await this.markProcessed(m, r, `Refund ${r.refundNumber} of ${rupees(r.amountCents)} recorded for a TEST payment (sandbox): no money moved.`);
        return { refund: r, call: false };
      }
      const gateway = this.payments.getGateway(PaymentProvider.RAZORPAY);
      if (gateway.mode !== 'live' || !gateway.refundPayment) throw new ServiceUnavailableException('Razorpay live keys are not configured, so refunds cannot be sent yet');
      if (!r.gatewayPaymentId) throw new BadRequestException('This order has no Razorpay payment id to refund');
      r.status = 'SENDING';
      r.sentByAdminId = adminId;
      r.sentAt = new Date();
      r.failureReason = null;
      await m.save(Refund, r);
      return { refund: r, call: true };
    });
    if (!claimed.call) return claimed.refund;

    const r = claimed.refund;
    const gateway = this.payments.getGateway(PaymentProvider.RAZORPAY);
    try {
      const res = await gateway.refundPayment!(r.gatewayPaymentId!, r.amountCents, { receipt: r.refundNumber, notes: { refund: r.refundNumber, order_id: r.orderId } });
      return this.dataSource.transaction(async (m) => {
        const row = await this.lockRefund(m, r.id);
        row.gatewayRefundId = res.id;
        if (res.status === 'processed') {
          await this.markProcessed(m, row, `Refund ${row.refundNumber} of ${rupees(row.amountCents)} processed by Razorpay (${res.id}).`);
        } else if (res.status === 'failed') {
          row.status = 'FAILED';
          row.failureReason = 'Razorpay accepted the request but the refund failed.';
          await m.save(Refund, row);
        } else {
          row.status = 'PROCESSING';
          await m.save(Refund, row);
        }
        return row;
      });
    } catch (err) {
      const e = err as { statusCode?: number; error?: { description?: string } };
      const answered = typeof e?.statusCode === 'number';
      await this.dataSource.transaction(async (m) => {
        const row = await this.lockRefund(m, r.id);
        if (row.status !== 'SENDING') return;
        if (answered) {
          row.status = 'FAILED';
          row.failureReason = `Razorpay refused the refund (${e.statusCode}): ${e.error?.description ?? 'no reason given'}`.slice(0, 300);
        } else {
          // No answer: the refund may or may not exist at Razorpay. Leave it SENDING so nobody pays twice.
          row.failureReason = 'No answer from Razorpay. Check the payment in the Razorpay dashboard: if it was refunded, record its refund id here; if not, mark it failed and send again.';
        }
        await m.save(Refund, row);
      });
      this.logger.warn(`Refund ${r.refundNumber}: ${answered ? 'refused' : 'no answer'} from Razorpay`);
      return this.detail(r.id);
    }
  }

  /** A refund left SENDING (no answer): the admin found it in Razorpay. Checked against Razorpay. */
  async confirmRazorpayRefund(id: string, gatewayRefundId: string, adminId: string) {
    const gateway = this.payments.getGateway(PaymentProvider.RAZORPAY);
    if (gateway.mode !== 'live' || !gateway.fetchRefund) throw new ServiceUnavailableException('Razorpay live keys are not configured');
    if (!/^rfnd_[A-Za-z0-9]{6,40}$/.test(gatewayRefundId?.trim() ?? '')) throw new BadRequestException('A Razorpay refund id looks like rfnd_XXXXXXXXXXXXXX');
    const r0 = await this.dataSource.getRepository(Refund).findOne({ where: { id } });
    if (!r0) throw new NotFoundException('Refund not found');
    if (r0.method !== 'RAZORPAY' || !r0.gatewayPaymentId) throw new BadRequestException('Only Razorpay refunds can be confirmed this way');
    const res = await gateway.fetchRefund(r0.gatewayPaymentId, gatewayRefundId.trim());
    if (res.paymentId !== r0.gatewayPaymentId || res.amountCents !== r0.amountCents) {
      throw new BadRequestException(`That Razorpay refund is for ${res.paymentId}, ${rupees(res.amountCents)}: it does not match this refund`);
    }
    return this.dataSource.transaction(async (m) => {
      const r = await this.lockRefund(m, id);
      if (r.status !== 'SENDING' && r.status !== 'FAILED') throw new ConflictException(`Refund is ${r.status.toLowerCase()}`);
      const taken = await m.findOne(Refund, { where: { gatewayRefundId: res.id } });
      if (taken && taken.id !== r.id) throw new ConflictException(`Razorpay refund ${res.id} is already recorded on ${taken.refundNumber}`);
      r.gatewayRefundId = res.id;
      r.sentByAdminId = r.sentByAdminId ?? adminId;
      if (res.status === 'processed') await this.markProcessed(m, r, `Refund ${r.refundNumber} confirmed in Razorpay (${res.id}).`);
      else {
        r.status = res.status === 'failed' ? 'FAILED' : 'PROCESSING';
        await m.save(Refund, r);
      }
      return r;
    });
  }

  /** SENDING with no answer, and the admin checked Razorpay: no refund was made. */
  async markFailed(id: string, adminId: string, note: string) {
    return this.dataSource.transaction(async (m) => {
      const r = await this.lockRefund(m, id);
      if (r.status !== 'SENDING') throw new ConflictException('Only a refund waiting for Razorpay\'s answer can be marked failed');
      r.status = 'FAILED';
      r.failureReason = `Marked failed by an admin: ${note?.trim() || 'not found in Razorpay'}`.slice(0, 300);
      r.sentByAdminId = adminId;
      await m.save(Refund, r);
      return r;
    });
  }

  /** COD refund paid by bank transfer (NEFT/IMPS/UPI) outside this system. */
  async recordBankTransfer(id: string, reference: string, adminId: string) {
    const ref = reference?.trim().toUpperCase() ?? '';
    if (!/^[A-Z0-9]{6,40}$/.test(ref)) throw new BadRequestException('Enter the bank reference (UTR): 6 to 40 letters or digits');
    return this.dataSource.transaction(async (m) => {
      const r = await this.lockRefund(m, id);
      if (r.method !== 'BANK_TRANSFER') throw new BadRequestException('This refund goes back to the online payment: send it through Razorpay');
      if (r.status === 'AWAITING_BANK_DETAILS' || !r.bankAccountId) throw new BadRequestException('The customer has not added a bank account yet');
      if (!SENDABLE_REFUND.has(r.status)) throw new ConflictException(`Refund is ${r.status.toLowerCase()}`);
      const dup = await m.findOne(Refund, { where: { bankReference: ref } });
      if (dup && dup.id !== r.id) throw new ConflictException(`UTR ${ref} is already recorded on ${dup.refundNumber}`);
      r.bankReference = ref;
      r.sentByAdminId = adminId;
      r.sentAt = new Date();
      await this.markProcessed(m, r, `Refund ${r.refundNumber} of ${rupees(r.amountCents)} paid by bank transfer (UTR ${ref}).`);
      return r;
    });
  }

  async cancel(id: string, adminId: string, note: string) {
    if (!note?.trim()) throw new BadRequestException('Say why the refund is withdrawn');
    return this.dataSource.transaction(async (m) => {
      const r = await this.lockRefund(m, id);
      if (!['READY', 'AWAITING_BANK_DETAILS', 'FAILED'].includes(r.status)) throw new ConflictException(`A ${r.status.toLowerCase()} refund cannot be withdrawn`);
      r.status = 'CANCELLED';
      r.note = `Withdrawn: ${note.trim()}`.slice(0, 500);
      r.sentByAdminId = adminId;
      await m.save(Refund, r);
      const order = await m.findOneOrFail(Order, { where: { id: r.orderId } });
      await this.history(m, order, `Refund ${r.refundNumber} withdrawn by an admin: ${note.trim()}`);
      // The return it belonged to has nothing left to wait for.
      if (r.returnRequestId) await m.update(ReturnRequest, { id: r.returnRequestId, status: 'INSPECTED' }, { status: 'COMPLETED' });
      return r;
    });
  }

  // ---------------------------------------------------------------- reading

  async list(q: RefundListQuery) {
    const limit = Math.min(Math.max(Number(q.limit) || 50, 1), 200);
    const page = Math.max(Number(q.page) || 1, 1);
    const qb = this.dataSource
      .getRepository(Refund)
      .createQueryBuilder('r')
      .innerJoin(Order, 'o', 'o.id = r.order_id')
      .addSelect(['o.orderNumber', 'o.customerName', 'o.customerEmail', 'o.paymentProvider']);
    if (q.status) qb.andWhere('r.status = ANY(:s)', { s: q.status.split(',') });
    if (q.method) qb.andWhere('r.method = :mt', { mt: q.method });
    if (q.q?.trim()) qb.andWhere('(r.refund_number ILIKE :q OR o.order_number ILIKE :q OR o.customer_name ILIKE :q)', { q: `%${q.q.trim()}%` });
    qb.orderBy('r.created_at', 'DESC').offset((page - 1) * limit).limit(limit);
    const { entities, raw } = await qb.getRawAndEntities();
    const total = await qb.clone().offset(undefined).limit(undefined).getCount();
    const items = entities.map((r) => {
      const row = raw.find((x) => x.r_id === r.id);
      return { ...r, orderNumber: row?.o_order_number, customerName: row?.o_customer_name, customerEmail: row?.o_customer_email, paymentProvider: row?.o_payment_provider };
    });
    return { items, total, page, limit };
  }

  /** Full refund for the admin, with the bank details to pay a COD refund. */
  async detail(id: string) {
    const r = await this.dataSource.getRepository(Refund).findOne({ where: { id } });
    if (!r) throw new NotFoundException('Refund not found');
    const order = await this.dataSource.getRepository(Order).findOne({ where: { id: r.orderId } });
    const bank = r.method === 'BANK_TRANSFER' && r.bankAccountId && r.status !== 'PROCESSED' && r.status !== 'CANCELLED' ? await this.bank.revealForAdmin(r.bankAccountId).catch(() => null) : null;
    const accountName = order?.userId ? (await this.dataSource.getRepository(User).findOne({ where: { id: order.userId } }))?.fullName ?? null : null;
    return { ...r, orderNumber: order?.orderNumber ?? null, customerName: order?.customerName ?? null, accountName, bank };
  }

  listForOrder(orderId: string) {
    return this.dataSource.getRepository(Refund).find({ where: { orderId }, order: { createdAt: 'ASC' } });
  }

  /** What the customer sees: no bank or gateway internals beyond the essentials. */
  async listForCustomerOrder(userId: string, orderNumber: string) {
    const order = await this.dataSource.getRepository(Order).findOne({ where: { orderNumber, userId }, select: ['id'] });
    if (!order) throw new NotFoundException('Order not found');
    const rows = await this.listForOrder(order.id);
    return rows.map((r) => ({
      id: r.id,
      refundNumber: r.refundNumber,
      reason: r.reason,
      amountCents: r.amountCents,
      method: r.method,
      status: r.status,
      returnRequestId: r.returnRequestId,
      creditNoteId: r.creditNoteId,
      processedAt: r.processedAt,
      bankReference: r.status === 'PROCESSED' ? r.bankReference : null,
      createdAt: r.createdAt,
    }));
  }
}
