import { OrderStatus as S, PaymentStatus as P } from '../../database/entities/enums';
import { checkAdminTransition } from './order-transitions';

const ok = (from: S, to: S, pay = P.PAID) => checkAdminTransition(from, to, pay).ok;

describe('checkAdminTransition (FR-ORD-001, FR-ORD-002)', () => {
  it('allows forward moves on a paid order, including skipping steps', () => {
    expect(ok(S.ORDER_PLACED, S.PACKED)).toBe(true);
    expect(ok(S.PACKED, S.SHIPPED)).toBe(true);
    expect(ok(S.ORDER_PLACED, S.SHIPPED)).toBe(true);
    expect(ok(S.SHIPPED, S.DELIVERED)).toBe(true);
  });

  it('allows the same status (courier / tracking update only)', () => {
    expect(ok(S.SHIPPED, S.SHIPPED)).toBe(true);
    expect(ok(S.DELIVERED, S.DELIVERED)).toBe(true);
  });

  it('rejects backward moves', () => {
    expect(ok(S.SHIPPED, S.PACKED)).toBe(false);
    expect(ok(S.OUT_FOR_DELIVERY, S.ORDER_PLACED)).toBe(false);
  });

  it('treats DELIVERED and CANCELLED as final', () => {
    expect(ok(S.DELIVERED, S.CANCELLED)).toBe(false);
    expect(ok(S.CANCELLED, S.ORDER_PLACED)).toBe(false);
    expect(ok(S.CANCELLED, S.SHIPPED)).toBe(false);
  });

  it('allows cancelling only before dispatch, paid or not', () => {
    expect(ok(S.ORDER_PLACED, S.CANCELLED, P.PENDING)).toBe(true);
    expect(ok(S.PACKED, S.CANCELLED)).toBe(true);
    expect(ok(S.SHIPPED, S.CANCELLED)).toBe(false);
    expect(ok(S.OUT_FOR_DELIVERY, S.CANCELLED)).toBe(false);
  });

  it('blocks fulfilment of an unpaid order and explains why', () => {
    const r = checkAdminTransition(S.ORDER_PLACED, S.PACKED, P.PENDING);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toMatch(/payment/i);
    expect(ok(S.ORDER_PLACED, S.SHIPPED, P.FAILED)).toBe(false);
  });

  it('PAYMENT_PENDING (FR-PAY-005): only the gateway confirms it; an admin can only cancel it, and nobody sets it', () => {
    expect(ok(S.PAYMENT_PENDING, S.CANCELLED, P.PENDING)).toBe(true);
    expect(ok(S.PAYMENT_PENDING, S.ORDER_PLACED, P.PENDING)).toBe(false);
    expect(ok(S.PAYMENT_PENDING, S.PACKED, P.PAID)).toBe(false);
    expect(ok(S.ORDER_PLACED, S.PAYMENT_PENDING)).toBe(false);
    const r = checkAdminTransition(S.PAYMENT_PENDING, S.SHIPPED, P.PENDING);
    if (!r.ok) expect(r.reason).toMatch(/waiting for payment/);
  });
});
