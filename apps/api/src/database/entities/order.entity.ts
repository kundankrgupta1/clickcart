import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  OneToMany,
  ManyToOne,
  JoinColumn,
  Check,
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

export type PaymentConfirmedVia = 'CLIENT_CALLBACK' | 'WEBHOOK' | 'COD_REMITTANCE';
/** Something about this payment needs a person: money taken for a cancelled order, or a wrong amount. */
export type PaymentIssue = 'PAID_AFTER_CANCELLATION' | 'AMOUNT_MISMATCH';

@Entity('orders')
@Check('chk_orders_payment_confirmed_via', "\"payment_confirmed_via\" IS NULL OR \"payment_confirmed_via\" IN ('CLIENT_CALLBACK', 'WEBHOOK', 'COD_REMITTANCE')")
@Check('chk_orders_payment_issue', "\"payment_issue\" IS NULL OR \"payment_issue\" IN ('PAID_AFTER_CANCELLATION', 'AMOUNT_MISMATCH')")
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

  /** FR-INVC-001: GSTIN a business buyer gave at checkout for a B2B invoice. */
  @Column({ name: 'buyer_gstin', type: 'char', length: 15, nullable: true })
  buyerGstin: string | null;

  /** Business name for the B2B invoice (required with buyerGstin). */
  @Column({ name: 'buyer_business_name', type: 'varchar', length: 200, nullable: true })
  buyerBusinessName: string | null;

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

  @Column({ type: 'enum', enum: OrderStatus, default: OrderStatus.PAYMENT_PENDING })
  status: OrderStatus;

  @Column({ name: 'payment_provider', type: 'enum', enum: PaymentProvider })
  paymentProvider: PaymentProvider;

  @Column({ name: 'payment_status', type: 'enum', enum: PaymentStatus, default: PaymentStatus.PENDING })
  paymentStatus: PaymentStatus;

  @Column({ name: 'payment_reference', type: 'varchar', length: 180, nullable: true })
  paymentReference: string | null;

  /** The gateway's payment id (Razorpay pay_...), once paid. */
  @Column({ name: 'gateway_payment_id', type: 'varchar', length: 80, nullable: true })
  gatewayPaymentId: string | null;

  @Column({ name: 'paid_at', type: 'timestamptz', nullable: true })
  paidAt: Date | null;

  @Column({ name: 'payment_confirmed_via', type: 'varchar', length: 20, nullable: true })
  paymentConfirmedVia: PaymentConfirmedVia | null;

  @Column({ name: 'payment_issue', type: 'varchar', length: 30, nullable: true })
  paymentIssue: PaymentIssue | null;

  /** FR-RET-001: total refunded so far (processed refunds), paise. */
  @Column({ name: 'refunded_cents', type: 'int', default: 0 })
  refundedCents: number;

  /** FR-PAY-008: COD cash the courier remitted, when the admin recorded it. */
  @Column({ name: 'cod_collected_cents', type: 'int', nullable: true })
  codCollectedCents: number | null;

  @Column({ name: 'cod_remittance_ref', type: 'varchar', length: 80, nullable: true })
  codRemittanceRef: string | null;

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
