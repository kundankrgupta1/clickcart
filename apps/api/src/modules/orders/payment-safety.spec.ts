import { BadRequestException, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Order, OrderStatus, PaymentStatus } from '../../database/entities';
import { OrdersService } from './orders.service';
import { UnpaidOrderExpiryService } from './unpaid-order-expiry.service';

/** In-memory stand-ins: one orders table, a manager that records saves, transactions that just run. */
function fakeDb(orders: Partial<Order>[]) {
  const rows = orders.map((o) => ({ ...o })) as Order[];
  const history: unknown[] = [];
  const match = (o: Order, where: Record<string, unknown>) =>
    Object.entries(where).every(([k, v]) => (o as unknown as Record<string, unknown>)[k] === v);
  const manager = {
    findOne: jest.fn(async (_e: unknown, opts: { where: Record<string, unknown> }) => rows.find((o) => match(o, opts.where)) ?? null),
    save: jest.fn(async (_e: unknown, v: unknown) => {
      if ((v as { orderId?: string }).orderId) history.push(v);
      return v;
    }),
    create: jest.fn((_e: unknown, v: unknown) => v),
  };
  const dataSource = {
    transaction: jest.fn(async (cb: (m: typeof manager) => unknown) => cb(manager)),
    getRepository: jest.fn(() => ({
      find: jest.fn(async () =>
        rows.filter((o) => o.status === OrderStatus.ORDER_PLACED && o.paymentStatus !== PaymentStatus.PAID).map((o) => ({ id: o.id })),
      ),
    })),
  };
  return { rows, history, manager, dataSource };
}

describe('OrdersService.verifyPayment (FR-PAY-001, FR-PAY-002)', () => {
  const base = {
    id: 'o1',
    orderNumber: 'ORD-1',
    userId: 'owner',
    status: OrderStatus.ORDER_PLACED,
    paymentStatus: PaymentStatus.PENDING,
    paymentReference: 'order_A',
    paymentProvider: 'RAZORPAY',
  } as unknown as Partial<Order>;

  function build(verified: boolean) {
    const db = fakeDb([base]);
    const gateway = { verifyPayment: jest.fn(async () => verified) };
    const registry = { getGateway: () => gateway };
    const repo = { findOne: jest.fn(async () => ({ ...db.rows[0], items: [], statusHistory: [], shipments: [] })) };
    const svc = new OrdersService(db.dataSource as never, repo as never, registry as never, null as never, null as never, null as never, null as never, null as never, null as never);
    return { svc, db, gateway };
  }

  it("returns 404 for someone else's order and changes nothing", async () => {
    const { svc, db, gateway } = build(true);
    await expect(svc.verifyPayment('ORD-1', { payload: {} }, 'intruder')).rejects.toBeInstanceOf(NotFoundException);
    expect(gateway.verifyPayment).not.toHaveBeenCalled();
    expect(db.rows[0].paymentStatus).toBe(PaymentStatus.PENDING);
  });

  it('passes the order reference to the gateway and leaves the order PENDING on a failed check', async () => {
    const { svc, db, gateway } = build(false);
    await expect(svc.verifyPayment('ORD-1', { payload: { x: '1' } }, 'owner')).rejects.toBeInstanceOf(BadRequestException);
    expect(gateway.verifyPayment).toHaveBeenCalledWith({ x: '1' }, 'order_A');
    expect(db.rows[0].paymentStatus).toBe(PaymentStatus.PENDING);
  });

  it('marks the owner order PAID once, and a repeat is a no-op', async () => {
    const { svc, db, gateway } = build(true);
    await svc.verifyPayment('ORD-1', { payload: {} }, 'owner');
    expect(db.rows[0].paymentStatus).toBe(PaymentStatus.PAID);
    await svc.verifyPayment('ORD-1', { payload: {} }, 'owner');
    expect(gateway.verifyPayment).toHaveBeenCalledTimes(1);
  });
});

describe('UnpaidOrderExpiryService (FR-INV-010)', () => {
  const now = new Date('2026-12-30T12:00:00Z');
  const minsAgo = (m: number) => new Date(now.getTime() - m * 60_000);

  function build(orders: Partial<Order>[], ttl = '30') {
    const db = fakeDb(orders);
    const lifecycle = { applyOrderStatus: jest.fn(async () => []) };
    const notifier = { sendStatusEmail: jest.fn(async () => true) };
    const config = { get: () => ttl } as unknown as ConfigService;
    const svc = new UnpaidOrderExpiryService(db.dataSource as never, lifecycle as never, notifier as never, config);
    return { svc, db, lifecycle };
  }

  it('cancels an unpaid order past the window, releases its stock and records why', async () => {
    const { svc, db, lifecycle } = build([
      { id: 'old', orderNumber: 'ORD-OLD', status: OrderStatus.ORDER_PLACED, paymentStatus: PaymentStatus.PENDING, createdAt: minsAgo(45) },
    ]);
    expect(await svc.sweep(now)).toEqual(['ORD-OLD']);
    expect(db.rows[0].status).toBe(OrderStatus.CANCELLED);
    expect(lifecycle.applyOrderStatus).toHaveBeenCalledWith(expect.anything(), 'old', OrderStatus.CANCELLED, expect.objectContaining({ actorAdminId: null }));
    expect(JSON.stringify(db.history)).toMatch(/30 minutes/);
  });

  it('leaves recent unpaid orders and paid orders alone', async () => {
    const { svc, db, lifecycle } = build([
      { id: 'new', orderNumber: 'ORD-NEW', status: OrderStatus.ORDER_PLACED, paymentStatus: PaymentStatus.PENDING, createdAt: minsAgo(10) },
      { id: 'paid', orderNumber: 'ORD-PAID', status: OrderStatus.ORDER_PLACED, paymentStatus: PaymentStatus.PAID, createdAt: minsAgo(500) },
    ]);
    expect(await svc.sweep(now)).toEqual([]);
    expect(db.rows.map((o) => o.status)).toEqual([OrderStatus.ORDER_PLACED, OrderStatus.ORDER_PLACED]);
    expect(lifecycle.applyOrderStatus).not.toHaveBeenCalled();
  });

  it('does nothing when switched off with ORDER_PAYMENT_TTL_MINUTES=0', async () => {
    const { svc } = build([{ id: 'old', orderNumber: 'ORD-OLD', status: OrderStatus.ORDER_PLACED, paymentStatus: PaymentStatus.PENDING, createdAt: minsAgo(999) }], '0');
    expect(await svc.sweep(now)).toEqual([]);
  });
});
