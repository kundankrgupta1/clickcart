import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  OneToMany,
  ManyToOne,
  JoinColumn,
} from 'typeorm';
import { User } from './user.entity';
import { OrderStatus, PaymentProvider, PaymentStatus } from './enums';
import { OrderItem } from './order-item.entity';
import { OrderStatusHistory } from './order-status-history.entity';
import { OrderShipment } from './order-shipment.entity';

export interface ShippingAddressSnapshot {
  fullName: string;
  phone: string;
  addressLine1: string;
  addressLine2?: string;
  city: string;
  stateProvince: string;
  postalCode?: string;
  countryCode: string;
}

@Entity('orders')
export class Order {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'order_number', type: 'varchar', length: 32, unique: true })
  orderNumber: string;

  @Column({ name: 'user_id', type: 'uuid', nullable: true })
  userId: string | null;

  @ManyToOne(() => User, { onDelete: 'SET NULL', nullable: true, createForeignKeyConstraints: true })
  @JoinColumn({ name: 'user_id', foreignKeyConstraintName: 'fk_orders_user' })
  user: User | null;

  @Column({ name: 'customer_email', type: 'varchar', length: 255 })
  customerEmail: string;

  @Column({ name: 'customer_name', type: 'varchar', length: 160 })
  customerName: string;

  @Column({ name: 'shipping_address', type: 'jsonb' })
  shippingAddress: ShippingAddressSnapshot;

  @Column({ type: 'char', length: 3, default: 'INR' })
  currency: string;

  @Column({ name: 'subtotal_cents', type: 'int' })
  subtotalCents: number;

  @Column({ name: 'shipping_cents', type: 'int', default: 0 })
  shippingCents: number;

  /** Order-level discount, in paise, already taken off the items (0 when none). */
  @Column({ name: 'discount_cents', type: 'int', default: 0 })
  discountCents: number;

  /**
   * GST in paise. When pricesIncludeTax is true (every order since 2026-12-30) this GST is
   * INCLUDED in subtotal minus discount, worked out backwards, and total = subtotal - discount + shipping.
   * Older orders (false) had GST added on top: total = subtotal + shipping + tax.
   */
  @Column({ name: 'tax_cents', type: 'int', default: 0 })
  taxCents: number;

  @Column({ name: 'prices_include_tax', type: 'boolean', default: false })
  pricesIncludeTax: boolean;

  /** Coupon the customer entered, in capitals (NULL when none). */
  @Column({ name: 'coupon_code', type: 'varchar', length: 40, nullable: true })
  couponCode: string | null;

  /** Shipping charge taken off by a free-shipping promotion, in paise. shippingCents is what was charged. */
  @Column({ name: 'shipping_discount_cents', type: 'int', default: 0 })
  shippingDiscountCents: number;

  /** Promotions applied, as they were at checkout: [{ id, name, label, kind, code, discountCents }]. */
  @Column({ name: 'promotion_snapshot', type: 'jsonb', default: () => "'[]'::jsonb" })
  promotionSnapshot: Array<{ id: string; name: string; label: string; kind: string; code: string | null; discountCents: number }>;

  @Column({ name: 'total_cents', type: 'int' })
  totalCents: number;

  @Column({ type: 'enum', enum: OrderStatus, default: OrderStatus.ORDER_PLACED })
  status: OrderStatus;

  @Column({ name: 'payment_provider', type: 'enum', enum: PaymentProvider })
  paymentProvider: PaymentProvider;

  @Column({ name: 'payment_status', type: 'enum', enum: PaymentStatus, default: PaymentStatus.PENDING })
  paymentStatus: PaymentStatus;

  @Column({ name: 'payment_reference', type: 'varchar', length: 180, nullable: true })
  paymentReference: string | null;

  @Column({ name: 'courier_name', type: 'varchar', length: 100, nullable: true })
  courierName: string | null;

  @Column({ name: 'tracking_number', type: 'varchar', length: 120, nullable: true })
  trackingNumber: string | null;

  @Column({ name: 'estimated_delivery_at', type: 'timestamptz', nullable: true })
  estimatedDeliveryAt: Date | null;

  @OneToMany(() => OrderItem, (item) => item.order, { cascade: true })
  items: OrderItem[];

  @OneToMany(() => OrderStatusHistory, (history) => history.order, { cascade: true })
  statusHistory: OrderStatusHistory[];

  /** Warehouse-level parcels (split-order routing). Empty for orders placed before routing. */
  @OneToMany(() => OrderShipment, (shipment) => shipment.order)
  shipments: OrderShipment[];

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}
