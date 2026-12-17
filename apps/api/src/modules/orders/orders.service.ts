import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import {
  Cart,
  CartItem,
  InventoryChangeType,
  InventoryLog,
  Order,
  OrderItem,
  OrderStatus,
  OrderStatusHistory,
  PaymentProvider,
  PaymentStatus,
  ProductVariant,
} from '../../database/entities';
import { PaymentGatewayRegistry } from '../payments/payment-gateway.registry';
import { OrderNotificationService } from './order-notification.service';
import {
  CreateOrderDto,
  UpdateOrderStatusDto,
  VerifyPaymentDto,
} from './dto/order.dto';

@Injectable()
export class OrdersService {
  constructor(
    private readonly dataSource: DataSource,
    @InjectRepository(Order)
    private readonly ordersRepo: Repository<Order>,
    private readonly paymentRegistry: PaymentGatewayRegistry,
    private readonly notifier: OrderNotificationService,
  ) {}

  async createOrder(dto: CreateOrderDto, userId?: string) {
    if (!dto.items || dto.items.length === 0) {
      throw new BadRequestException('Checkout items cannot be empty');
    }

    const orderNumber = this.generateOrderNumber();

    const createdOrder = await this.dataSource.transaction(async (manager) => {
      let subtotalCents = 0;
      const lineItems: Partial<OrderItem>[] = [];

      for (const item of dto.items) {
        const variant = await manager.findOne(ProductVariant, {
          where: { id: item.variantId },
          relations: ['product', 'product.category'],
          lock: { mode: 'pessimistic_write' },
        });

        if (!variant || !variant.isActive) {
          throw new NotFoundException(`Variant ${item.variantId} is unavailable`);
        }

        const available = variant.stockQuantity - variant.reservedQuantity;
        if (item.quantity > available) {
          throw new BadRequestException(
            `Insufficient stock for ${variant.product.title} (${variant.sku}). Available: ${available}`,
          );
        }

        const previousStock = variant.stockQuantity;
        variant.stockQuantity -= item.quantity;
        await manager.save(ProductVariant, variant);

        await manager.save(
          InventoryLog,
          manager.create(InventoryLog, {
            variantId: variant.id,
            changeType: InventoryChangeType.ORDER_FULFILLED,
            delta: -item.quantity,
            previousStock,
            newStock: variant.stockQuantity,
            reason: `Order ${orderNumber}`,
            actorUserId: userId ?? null,
          }),
        );

        const lineTotalCents = variant.priceCents * item.quantity;
        subtotalCents += lineTotalCents;

        lineItems.push({
          productId: variant.productId,
          variantId: variant.id,
          categoryName: variant.product.category?.name ?? 'General',
          productTitle: variant.product.title,
          sku: variant.sku,
          variantAttributes: variant.attributes,
          unitPriceCents: variant.priceCents,
          quantity: item.quantity,
          lineTotalCents,
        });
      }

      const shippingCents = subtotalCents >= 149900 ? 0 : 9900;
      const taxCents = Math.round(subtotalCents * 0.18);
      const totalCents = subtotalCents + shippingCents + taxCents;

      const order = manager.create(Order, {
        orderNumber,
        userId: userId ?? null,
        customerEmail: dto.customerEmail.trim().toLowerCase(),
        customerName: dto.customerName.trim(),
        shippingAddress: dto.shippingAddress,
        currency: 'INR',
        subtotalCents,
        shippingCents,
        taxCents,
        totalCents,
        status: OrderStatus.ORDER_PLACED,
        paymentProvider: dto.paymentProvider ?? PaymentProvider.RAZORPAY,
        paymentStatus: PaymentStatus.PENDING,
        estimatedDeliveryAt: new Date(Date.now() + 5 * 24 * 60 * 60 * 1000),
      });

      const savedOrder = await manager.save(Order, order);

      await manager.save(
        OrderItem,
        lineItems.map((li) => manager.create(OrderItem, { ...li, orderId: savedOrder.id })),
      );

      await manager.save(
        OrderStatusHistory,
        manager.create(OrderStatusHistory, {
          orderId: savedOrder.id,
          status: OrderStatus.ORDER_PLACED,
          note: 'Order received and inventory allocated.',
          location: 'Global Fulfillment Hub',
          notifiedEmail: true,
        }),
      );

      // Clear persistent cart if present
      if (userId || dto.guestToken) {
        const cart = await manager.findOne(Cart, {
          where: userId ? { userId } : { guestToken: dto.guestToken },
        });
        if (cart) {
          await manager.delete(CartItem, { cartId: cart.id });
        }
      }

      return savedOrder;
    });

    const gateway = this.paymentRegistry.getGateway(
      dto.paymentProvider ?? PaymentProvider.RAZORPAY,
    );
    const paymentIntent = await gateway.createPaymentIntent({
      orderNumber: createdOrder.orderNumber,
      amountCents: createdOrder.totalCents,
      currency: createdOrder.currency,
      customerEmail: createdOrder.customerEmail,
    });

    await this.ordersRepo.update(createdOrder.id, {
      paymentReference: paymentIntent.referenceId,
    });

    const fullOrder = await this.trackOrder(createdOrder.orderNumber);
    await this.notifier.sendStatusEmail(fullOrder, OrderStatus.ORDER_PLACED);

    return {
      order: fullOrder,
      paymentIntent,
    };
  }

  async verifyPayment(orderNumber: string, dto: VerifyPaymentDto) {
    const order = await this.ordersRepo.findOne({ where: { orderNumber } });
    if (!order) {
      throw new NotFoundException('Order not found');
    }

    const gateway = this.paymentRegistry.getGateway(order.paymentProvider);
    const verified = await gateway.verifyPayment(dto.payload);
    if (!verified) {
      await this.ordersRepo.update(order.id, { paymentStatus: PaymentStatus.FAILED });
      throw new BadRequestException('Payment signature verification failed');
    }

    await this.ordersRepo.update(order.id, { paymentStatus: PaymentStatus.PAID });
    return this.trackOrder(orderNumber);
  }

  async trackOrder(orderNumber: string) {
    const order = await this.ordersRepo.findOne({
      where: { orderNumber },
      relations: ['items', 'statusHistory'],
      order: {
        statusHistory: { createdAt: 'ASC' },
      },
    });
    if (!order) {
      throw new NotFoundException(`Order ${orderNumber} not found`);
    }
    return order;
  }

  async findMyOrders(userId: string) {
    return this.ordersRepo.find({
      where: { userId },
      relations: ['items', 'statusHistory'],
      order: { createdAt: 'DESC' },
    });
  }

  async findAllAdmin() {
    return this.ordersRepo.find({
      relations: ['items', 'statusHistory'],
      order: { createdAt: 'DESC' },
    });
  }

  async updateStatus(orderId: string, dto: UpdateOrderStatusDto) {
    const order = await this.ordersRepo.findOne({ where: { id: orderId } });
    if (!order) {
      throw new NotFoundException('Order not found');
    }

    order.status = dto.status;
    if (dto.courierName !== undefined) order.courierName = dto.courierName;
    if (dto.trackingNumber !== undefined) order.trackingNumber = dto.trackingNumber;
    await this.ordersRepo.save(order);

    const emailSent = await this.notifier.sendStatusEmail(order, dto.status, dto.note);

    await this.dataSource.getRepository(OrderStatusHistory).save(
      this.dataSource.getRepository(OrderStatusHistory).create({
        orderId: order.id,
        status: dto.status,
        note: dto.note ?? `Order status updated to ${dto.status.replace(/_/g, ' ')}`,
        location: dto.location ?? null,
        notifiedEmail: emailSent,
      }),
    );

    return this.ordersRepo.findOne({
      where: { id: order.id },
      relations: ['items', 'statusHistory'],
      order: { statusHistory: { createdAt: 'ASC' } },
    });
  }

  private generateOrderNumber(): string {
    const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const randPart = Math.random().toString(36).substring(2, 7).toUpperCase();
    return `ORD-${datePart}-${randPart}`;
  }
}
