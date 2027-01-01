import { Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DataSource, In, LessThan } from 'typeorm';
import { Order, OrderStatus, OrderStatusHistory, PaymentProvider, PaymentStatus } from '../../database/entities';
import { ShipmentLifecycleService } from '../fulfillment/shipment-lifecycle.service';
import { OrderNotificationService } from './order-notification.service';

const DEFAULT_TTL_MINUTES = 30;
const SWEEP_EVERY_MS = 60_000;
const BATCH = 50;

/**
 * FR-INV-010: an order that is still unpaid ORDER_PAYMENT_TTL_MINUTES (default 30) after checkout is cancelled
 * and its reserved stock released, so abandoned checkouts cannot hold stock forever.
 *
 * Runs in-process every minute. Each order is handled in its own transaction with the order row
 * locked and its state re-checked, so it is safe with several API instances and cannot race a
 * payment verification (which locks the same row). ORDER_PAYMENT_TTL_MINUTES=0 turns it off.
 */
@Injectable()
export class UnpaidOrderExpiryService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(UnpaidOrderExpiryService.name);
  private timer: NodeJS.Timeout | null = null;
  private running = false;
  readonly ttlMinutes: number;

  constructor(
    private readonly dataSource: DataSource,
    private readonly shipmentLifecycle: ShipmentLifecycleService,
    private readonly notifier: OrderNotificationService,
    config: ConfigService,
  ) {
    const raw = Number(config.get<string>('ORDER_PAYMENT_TTL_MINUTES') ?? DEFAULT_TTL_MINUTES);
    this.ttlMinutes = Number.isFinite(raw) && raw >= 0 ? raw : DEFAULT_TTL_MINUTES;
  }

  onApplicationBootstrap() {
    if (this.ttlMinutes === 0) {
      this.logger.warn('ORDER_PAYMENT_TTL_MINUTES=0: unpaid orders keep their stock reserved until cancelled by hand');
      return;
    }
    this.timer = setInterval(() => void this.sweep(), SWEEP_EVERY_MS);
    this.timer.unref();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  /** One pass. Returns the order numbers it cancelled. */
  async sweep(now = new Date()): Promise<string[]> {
    if (this.running || this.ttlMinutes === 0) return [];
    this.running = true;
    const cancelled: string[] = [];
    try {
      const cutoff = new Date(now.getTime() - this.ttlMinutes * 60_000);
      const due = await this.dataSource.getRepository(Order).find({
        select: { id: true },
        where: {
          // ORDER_PLACED: orders created before PAYMENT_PENDING existed (Phase 6).
          status: In([OrderStatus.PAYMENT_PENDING, OrderStatus.ORDER_PLACED]),
          paymentStatus: In([PaymentStatus.PENDING, PaymentStatus.FAILED]),
          // Cash on Delivery is paid on delivery: never expired for being unpaid.
          paymentProvider: PaymentProvider.RAZORPAY,
          createdAt: LessThan(cutoff),
        },
        order: { createdAt: 'ASC' },
        take: BATCH,
      });
      for (const { id } of due) {
        try {
          const order = await this.expireOne(id, cutoff);
          if (order) {
            cancelled.push(order.orderNumber);
            await this.notifier
              .sendStatusEmail(order, OrderStatus.CANCELLED, 'Payment was not completed in time, so this order was cancelled.')
              .catch(() => false);
          }
        } catch (err) {
          this.logger.error(`Could not expire order ${id}: ${(err as Error).message}`);
        }
      }
      if (cancelled.length) this.logger.log(`Expired ${cancelled.length} unpaid order(s): ${cancelled.join(', ')}`);
    } finally {
      this.running = false;
    }
    return cancelled;
  }

  private expireOne(orderId: string, cutoff: Date): Promise<Order | null> {
    return this.dataSource.transaction(async (manager) => {
      const order = await manager.findOne(Order, { where: { id: orderId }, lock: { mode: 'pessimistic_write' } });
      if (
        !order ||
        (order.status !== OrderStatus.PAYMENT_PENDING && order.status !== OrderStatus.ORDER_PLACED) ||
        order.paymentStatus === PaymentStatus.PAID ||
        order.paymentStatus === PaymentStatus.REFUNDED ||
        order.paymentProvider === PaymentProvider.COD ||
        order.createdAt >= cutoff
      ) {
        return null;
      }
      order.status = OrderStatus.CANCELLED;
      await manager.save(Order, order);
      await this.shipmentLifecycle.applyOrderStatus(manager, order.id, OrderStatus.CANCELLED, {
        orderNumber: order.orderNumber,
        actorAdminId: null,
      });
      await manager.save(
        OrderStatusHistory,
        manager.create(OrderStatusHistory, {
          orderId: order.id,
          status: OrderStatus.CANCELLED,
          note: `Payment not completed within ${this.ttlMinutes} minutes. Order cancelled and stock released.`,
          notifiedEmail: false,
        }),
      );
      return order;
    });
  }
}
