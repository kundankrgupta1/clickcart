import { Check, Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn, Unique, UpdateDateColumn } from 'typeorm';
import { Order } from './order.entity';

export enum PromotionKind {
  /** Applies by itself to eligible items. */
  AUTOMATIC = 'AUTOMATIC',
  /** Applies only when the customer enters its code. */
  COUPON = 'COUPON',
}

export enum PromotionBenefit {
  PERCENT = 'PERCENT',
  FIXED = 'FIXED',
  FREE_SHIPPING = 'FREE_SHIPPING',
}

export enum PromotionScope {
  ALL = 'ALL',
  PRODUCTS = 'PRODUCTS',
  CATEGORIES = 'CATEGORIES',
  BRANDS = 'BRANDS',
}

export enum PromotionStatus {
  DRAFT = 'DRAFT',
  ACTIVE = 'ACTIVE',
  PAUSED = 'PAUSED',
}

/**
 * Master §11: whether and how a price benefit applies. Separate from collections, which only decide
 * what is shown. See promotion-engine.ts for priority and stacking.
 */
@Entity('promotions')
@Index('uq_promotions_code', ['code'], { unique: true, where: '"code" IS NOT NULL' })
@Check(
  'chk_promotions_shape',
  `("kind" = 'COUPON') = ("code" IS NOT NULL) AND ("benefit" <> 'PERCENT' OR "percent_bps" BETWEEN 1 AND 9000) AND ("benefit" <> 'FIXED' OR "amount_cents" > 0) AND coalesce("max_discount_cents", 1) > 0 AND coalesce("min_order_cents", 0) >= 0 AND coalesce("usage_limit", 1) > 0 AND coalesce("per_customer_limit", 1) > 0 AND ("ends_at" IS NULL OR "starts_at" IS NULL OR "ends_at" > "starts_at")`,
)
export class Promotion {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 120 })
  name: string;

  /** Shown to customers, e.g. "10% off on Books". */
  @Column({ type: 'varchar', length: 200 })
  label: string;

  @Column({ type: 'enum', enum: PromotionKind, enumName: 'promotion_kind' })
  kind: PromotionKind;

  /** Coupons only; stored in capitals. */
  @Column({ type: 'varchar', length: 40, nullable: true })
  code: string | null;

  @Column({ type: 'enum', enum: PromotionBenefit, enumName: 'promotion_benefit' })
  benefit: PromotionBenefit;

  /** PERCENT: basis points (1000 = 10%). */
  @Column({ name: 'percent_bps', type: 'int', nullable: true })
  percentBps: number | null;

  /** FIXED: paise. Automatic: off each unit. Coupon: off the eligible items together. */
  @Column({ name: 'amount_cents', type: 'int', nullable: true })
  amountCents: number | null;

  @Column({ name: 'max_discount_cents', type: 'int', nullable: true })
  maxDiscountCents: number | null;

  /** Compared with the order's item total after automatic discounts. */
  @Column({ name: 'min_order_cents', type: 'int', nullable: true })
  minOrderCents: number | null;

  @Column({ name: 'applies_to', type: 'enum', enum: PromotionScope, enumName: 'promotion_scope', default: PromotionScope.ALL })
  appliesTo: PromotionScope;

  @Column({ name: 'product_ids', type: 'uuid', array: true, default: () => "'{}'" })
  productIds: string[];

  /** Category or subcategory ids. */
  @Column({ name: 'category_ids', type: 'uuid', array: true, default: () => "'{}'" })
  categoryIds: string[];

  @Column({ type: 'text', array: true, default: () => "'{}'" })
  brands: string[];

  @Column({ name: 'starts_at', type: 'timestamptz', nullable: true })
  startsAt: Date | null;

  @Column({ name: 'ends_at', type: 'timestamptz', nullable: true })
  endsAt: Date | null;

  /** Total uses across all customers (orders not cancelled). */
  @Column({ name: 'usage_limit', type: 'int', nullable: true })
  usageLimit: number | null;

  @Column({ name: 'per_customer_limit', type: 'int', nullable: true })
  perCustomerLimit: number | null;

  /** Coupons only: may also apply to items that already have an automatic discount. */
  @Column({ name: 'combinable_with_automatic', type: 'boolean', default: false })
  combinableWithAutomatic: boolean;

  /** Lower wins a tie between equal discounts. */
  @Column({ type: 'int', default: 100 })
  priority: number;

  @Column({ type: 'enum', enum: PromotionStatus, enumName: 'promotion_status', default: PromotionStatus.DRAFT })
  status: PromotionStatus;

  @Column({ name: 'updated_by_admin_id', type: 'uuid', nullable: true })
  updatedByAdminId: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}

/** One promotion used by one order. Uses are counted only while the order is not cancelled. */
@Entity('promotion_redemptions')
@Unique('uq_promotion_redemptions_order', ['promotionId', 'orderId'])
@Index('idx_promotion_redemptions_customer', ['promotionId', 'customerEmail'])
export class PromotionRedemption {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'promotion_id', type: 'uuid' })
  promotionId: string;

  @ManyToOne(() => Promotion, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'promotion_id', foreignKeyConstraintName: 'fk_promotion_redemptions_promotion' })
  promotion?: Promotion;

  @Column({ name: 'order_id', type: 'uuid' })
  orderId: string;

  @ManyToOne(() => Order, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'order_id', foreignKeyConstraintName: 'fk_promotion_redemptions_order' })
  order?: Order;

  @Column({ name: 'user_id', type: 'uuid', nullable: true })
  userId: string | null;

  @Column({ name: 'customer_email', type: 'varchar', length: 255 })
  customerEmail: string;

  @Column({ name: 'discount_cents', type: 'int' })
  discountCents: number;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
}
