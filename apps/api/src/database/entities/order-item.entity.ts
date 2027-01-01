import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  JoinColumn,
} from 'typeorm';
import { Order } from './order.entity';
import { OrderShipment } from './order-shipment.entity';

@Entity('order_items')
export class OrderItem {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'order_id', type: 'uuid' })
  orderId: string;

  @ManyToOne(() => Order, (order) => order.items, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'order_id' })
  order: Order;

  @Column({ name: 'shipment_id', type: 'uuid', nullable: true })
  shipmentId: string | null;

  @ManyToOne(() => OrderShipment, (shipment) => shipment.items, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'shipment_id' })
  shipment: OrderShipment | null;

  /** FR-RET-001: set on a free replacement line; the original line it replaces. */
  @Column({ name: 'replacement_of_item_id', type: 'uuid', nullable: true })
  replacementOfItemId: string | null;

  /** Warehouse the line was allocated to (snapshot; survives shipment edits). */
  @Column({ name: 'warehouse_id', type: 'uuid', nullable: true })
  warehouseId: string | null;

  @Column({ name: 'product_id', type: 'uuid', nullable: true })
  productId: string | null;

  @Column({ name: 'variant_id', type: 'uuid', nullable: true })
  variantId: string | null;

  @Column({ name: 'category_name', type: 'varchar', length: 100 })
  categoryName: string;

  @Column({ name: 'product_title', type: 'varchar', length: 220 })
  productTitle: string;

  @Column({ type: 'varchar', length: 80 })
  sku: string;

  @Column({ name: 'variant_attributes', type: 'jsonb', default: () => "'{}'::jsonb" })
  variantAttributes: Record<string, string>;

  @Column({ name: 'unit_price_cents', type: 'int' })
  unitPriceCents: number;

  @Column({ type: 'int' })
  quantity: number;

  /** unitPrice × quantity at the listed (GST-inclusive) price, before discount. */
  @Column({ name: 'line_total_cents', type: 'int' })
  lineTotalCents: number;

  /** Discount on this line in paise (item discount plus its share of the order discount). */
  @Column({ name: 'discount_cents', type: 'int', default: 0 })
  discountCents: number;

  /** GST included in (lineTotal - discount), worked out backwards. */
  @Column({ name: 'tax_cents', type: 'int', default: 0 })
  taxCents: number;

  /** GST rate used, in basis points (1800 = 18%). NULL on orders placed before 2026-12-30. */
  @Column({ name: 'tax_rate_bps', type: 'int', nullable: true })
  taxRateBps: number | null;

  // ----- Pricing and tax snapshot (master §10 and §18). Written once at checkout, never changed.
  // NULL on orders placed before 2026-12-31.

  /** MRP shown for this SKU when the order was placed. */
  @Column({ name: 'mrp_cents', type: 'int', nullable: true })
  mrpCents: number | null;

  /** Automatic promotion applied to this line. */
  @Column({ name: 'promotion_id', type: 'uuid', nullable: true })
  promotionId: string | null;

  @Column({ name: 'promotion_label', type: 'varchar', length: 200, nullable: true })
  promotionLabel: string | null;

  /** Part of discountCents that came from the coupon. */
  @Column({ name: 'coupon_discount_cents', type: 'int', default: 0 })
  couponDiscountCents: number;

  /** VERIFIED_RULE: a verified tax rule was used. PROVISIONAL: no verified rule or registration, so the provisional rate. */
  @Column({ name: 'tax_basis', type: 'varchar', length: 20, nullable: true })
  taxBasis: string | null;

  /** Why the basis is PROVISIONAL, e.g. NO_HSN, NO_VERIFIED_RULE, NO_GST_REGISTRATION. */
  @Column({ name: 'tax_basis_reason', type: 'varchar', length: 40, nullable: true })
  taxBasisReason: string | null;

  @Column({ name: 'hsn_code', type: 'varchar', length: 8, nullable: true })
  hsnCode: string | null;

  @Column({ name: 'tax_rule_id', type: 'uuid', nullable: true })
  taxRuleId: string | null;

  @Column({ name: 'tax_classification', type: 'varchar', length: 12, nullable: true })
  taxClassification: string | null;

  @Column({ name: 'supplier_gstin', type: 'char', length: 15, nullable: true })
  supplierGstin: string | null;

  @Column({ name: 'supplier_state_code', type: 'char', length: 2, nullable: true })
  supplierStateCode: string | null;

  @Column({ name: 'place_of_supply_code', type: 'char', length: 2, nullable: true })
  placeOfSupplyCode: string | null;

  /** Taxable value (GST excluded) of the line after discounts. */
  @Column({ name: 'taxable_cents', type: 'int', nullable: true })
  taxableCents: number | null;

  @Column({ name: 'cgst_cents', type: 'int', nullable: true })
  cgstCents: number | null;

  @Column({ name: 'sgst_cents', type: 'int', nullable: true })
  sgstCents: number | null;

  @Column({ name: 'utgst_cents', type: 'int', nullable: true })
  utgstCents: number | null;

  @Column({ name: 'igst_cents', type: 'int', nullable: true })
  igstCents: number | null;

  @Column({ name: 'cess_rate_bps', type: 'int', nullable: true })
  cessRateBps: number | null;

  @Column({ name: 'cess_cents', type: 'int', nullable: true })
  cessCents: number | null;
}
