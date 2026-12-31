import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  ManyToOne,
  OneToMany,
  JoinColumn,
  Index,
  Check,
} from 'typeorm';
import { HsnCode } from './tax-rule.entity';
import { Product } from './product.entity';
import { InventoryLog } from './inventory-log.entity';

@Entity('product_variants')
// FR-SKU-002: one SKU per option combination of a product (jsonb equality ignores key order).
@Index('uq_product_variants_combination', ['productId', 'attributes'], { unique: true })
@Index('uq_product_variants_barcode', ['barcode'], { unique: true, where: '"barcode" IS NOT NULL' })
@Check('chk_product_variants_price_positive', '"price_cents" > 0')
@Check('chk_product_variants_mrp', '"mrp_cents" IS NULL OR "mrp_cents" >= "price_cents"')
@Check('chk_product_variants_hsn_reason', `"hsn_code" IS NULL OR length(trim(coalesce("hsn_override_reason", ''))) > 0`)
@Check('chk_product_variants_weight', '"weight_grams" IS NULL OR "weight_grams" > 0')
export class ProductVariant {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'product_id', type: 'uuid' })
  productId: string;

  @ManyToOne(() => Product, (product) => product.variants, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'product_id' })
  product: Product;

  @Column({ type: 'varchar', length: 80, unique: true })
  sku: string;

  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" })
  attributes: Record<string, string>;

  /** Selling price in paise, GST included. */
  @Column({ name: 'price_cents', type: 'int' })
  priceCents: number;

  /** FR-SKU-003: this SKU's MRP in paise; NULL uses the product MRP (when not below the price). */
  @Column({ name: 'mrp_cents', type: 'int', nullable: true })
  mrpCents: number | null;

  /** EAN / UPC / internal barcode, unique when set. */
  @Column({ type: 'varchar', length: 64, nullable: true })
  barcode: string | null;

  /** Packed weight override in grams; NULL uses the product's dead weight. */
  @Column({ name: 'weight_grams', type: 'int', nullable: true })
  weightGrams: number | null;

  /** HSN override for this SKU only, with the reason it differs from the product's. */
  @Column({ name: 'hsn_code', type: 'varchar', length: 8, nullable: true })
  hsnCode: string | null;

  @ManyToOne(() => HsnCode, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'hsn_code', foreignKeyConstraintName: 'fk_product_variants_hsn' })
  hsn?: HsnCode | null;

  @Column({ name: 'hsn_override_reason', type: 'varchar', length: 300, nullable: true })
  hsnOverrideReason: string | null;

  @Column({ name: 'stock_quantity', type: 'int', default: 0 })
  stockQuantity: number;

  @Column({ name: 'reserved_quantity', type: 'int', default: 0 })
  reservedQuantity: number;

  @Column({ name: 'low_stock_threshold', type: 'int', default: 10 })
  lowStockThreshold: number;

  @Column({ name: 'is_active', type: 'boolean', default: true })
  isActive: boolean;

  @OneToMany(() => InventoryLog, (log) => log.variant)
  inventoryLogs: InventoryLog[];

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}
