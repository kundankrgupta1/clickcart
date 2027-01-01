import { OrderStatus, PaymentStatus } from '../../database/entities/enums';
import { ORDER_STAGE } from '../fulfillment/shipment-lifecycle.service';

/** Statuses an order can never leave. */
export const TERMINAL_ORDER_STATUSES: ReadonlySet<OrderStatus> = new Set([OrderStatus.DELIVERED, OrderStatus.CANCELLED]);

/** Cancelling is allowed only before any parcel leaves a warehouse (stock is still reserved). */
const CANCELLABLE_FROM: ReadonlySet<OrderStatus> = new Set([OrderStatus.PAYMENT_PENDING, OrderStatus.ORDER_PLACED, OrderStatus.PACKED]);

export type TransitionCheck = { ok: true } | { ok: false; reason: string };

const label = (s: string) => s.replace(/_/g, ' ').toLowerCase();

/**
 * Admin order status change rules (FR-ORD-001, FR-ORD-002):
 * - same status: allowed (used to update courier / tracking only),
 * - DELIVERED and CANCELLED are final,
 * - PAYMENT_PENDING is set by checkout and left only by the payment gateway (paid → ORDER_PLACED)
 *   or by cancelling; an admin can neither set it nor move an unpaid order forward,
 * - CANCELLED only from PAYMENT_PENDING, ORDER_PLACED or PACKED; after dispatch it is a return, not a cancellation,
 * - otherwise forward only (skipping steps is fine: the shipment cascade fills them in),
 * - moving forward needs a PAID order, or a Cash on Delivery order (paid to the courier on delivery).
 */
export function checkAdminTransition(from: OrderStatus, to: OrderStatus, payment: PaymentStatus, cashOnDelivery = false): TransitionCheck {
  if (from === to) return { ok: true };
  if (TERMINAL_ORDER_STATUSES.has(from)) {
    return { ok: false, reason: `This order is already ${label(from)} and can no longer change status` };
  }
  if (to === OrderStatus.PAYMENT_PENDING) {
    return { ok: false, reason: "Only checkout puts an order in payment pending" };
  }
  if (from === OrderStatus.PAYMENT_PENDING && to !== OrderStatus.CANCELLED) {
    return { ok: false, reason: "This order is waiting for payment. It is confirmed automatically when the payment gateway reports the payment; until then it can only be cancelled" };
  }
  if (to === OrderStatus.CANCELLED) {
    return CANCELLABLE_FROM.has(from)
      ? { ok: true }
      : { ok: false, reason: `An order that is ${label(from)} cannot be cancelled; it has left the warehouse (handle it as a return)` };
  }
  if (ORDER_STAGE[to] < ORDER_STAGE[from]) {
    return { ok: false, reason: `An order cannot move back from ${label(from)} to ${label(to)}` };
  }
  if (payment !== PaymentStatus.PAID && !cashOnDelivery) {
    return { ok: false, reason: `Payment for this order is ${label(payment)}; it can only be ${label(to)} after payment` };
  }
  return { ok: true };
}
