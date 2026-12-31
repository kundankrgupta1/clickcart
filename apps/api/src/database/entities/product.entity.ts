import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  ManyToOne,
  OneToMany,
  JoinColumn,
} from 'typeorm';
import { HsnCode } from './tax-rule.entity';
import { APlusBlock, ProductStatus } from './enums';
import { numericTransformer } from './numeric.transformer';
import { Category } from './category.entity';
import { Subcategory } from './subcategory.entity';
import { ProductImage } from './product-image.entity';
import { ProductVariant } from './product-variant.entity';
import { ProductReview } from './product-review.entity';
import { ProductQuestion } from './product-question.entity';

@Entity('products')
export class Product {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'category_id', type: 'uuid' })
  categoryId: string;

  @ManyToOne(() => Category, (category) => category.products, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'category_id' })
  category: Category;

  @Column({ name: 'subcategory_id', type: 'uuid', nullable: true })
  subcategoryId: string | null;

  @ManyToOne(() => Subcategory, (sub) => sub.products, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'subcategory_id' })
  subcategory: Subcategory | null;

  @Column({ type: 'varchar', length: 220 })
  title: string;

  @Column({ type: 'varchar', length: 240, unique: true })
  slug: string;

  @Column({ type: 'varchar', length: 120 })
  brand: string;

  @Column({ name: 'short_description', type: 'varchar', length: 400 })
  shortDescription: string;

  @Column({ type: 'text' })
  description: string;

  @Column({ name: 'base_price_cents', type: 'int' })
  basePriceCents: number;

  @Column({ name: 'compare_at_cents', type: 'int', nullable: true })
  compareAtCents: number | null;

  @Column({ type: 'char', length: 3, default: 'INR' })
  currency: string;

  @Column({ type: 'enum', enum: ProductStatus, default: ProductStatus.ACTIVE })
  status: ProductStatus;

  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" })
  specifications: Record<string, string | number | boolean | string[]>;

  @Column({ type: 'jsonb', default: () => "'[]'::jsonb" })
  highlights: string[];

  @Column({ name: 'whats_in_the_box', type: 'jsonb', default: () => "'[]'::jsonb" })
  whatsInTheBox: string[];

  @Column({ name: 'a_plus_content', type: 'jsonb', default: () => "'[]'::jsonb" })
  aPlusContent: APlusBlock[];

  @Column({ name: 'return_policy_days', type: 'int', default: 30 })
  returnPolicyDays: number;

  @Column({ name: 'warranty_summary', type: 'varchar', length: 200, nullable: true })
  warrantySummary: string | null;

  /** HSN code used for GST (FR-TAX-001). NULL until an admin assigns one. */
  @Column({ name: 'hsn_code', type: 'varchar', length: 8, nullable: true })
  hsnCode: string | null;

  @ManyToOne(() => HsnCode, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'hsn_code', foreignKeyConstraintName: 'fk_products_hsn' })
  hsn?: HsnCode | null;

  @Column({ name: 'avg_rating', type: 'numeric', precision: 3, scale: 2, default: 0 })
  avgRating: string;

  @Column({ name: 'review_count', type: 'int', default: 0 })
  reviewCount: number;

  @Column({ name: 'is_featured', type: 'boolean', default: false })
  isFeatured: boolean;

  // ---- Shipping profile (used for chargeable weight, COD and dispatch TAT) ----

  /** Packed dead weight in grams. */
  @Column({ name: 'dead_weight_grams', type: 'int', default: 500 })
  deadWeightGrams: number;

  @Column({ name: 'length_cm', type: 'numeric', precision: 7, scale: 2, default: 20, transformer: numericTransformer })
  lengthCm: number;

  @Column({ name: 'breadth_cm', type: 'numeric', precision: 7, scale: 2, default: 15, transformer: numericTransformer })
  breadthCm: number;

  @Column({ name: 'height_cm', type: 'numeric', precision: 7, scale: 2, default: 5, transformer: numericTransformer })
  heightCm: number;

  @Column({ name: 'is_fragile', type: 'boolean', default: false })
  isFragile: boolean;

  /** Product-level COD switch. COD is offered only if this AND the courier allow it. */
  @Column({ name: 'cod_allowed', type: 'boolean', default: true })
  codAllowed: boolean;

  /** Warehouse handling/packing buffer added on top of courier transit days. */
  @Column({ name: 'min_prep_days', type: 'int', default: 1 })
  minPrepDays: number;

  @OneToMany(() => ProductImage, (img) => img.product, { cascade: true })
  images: ProductImage[];

  @OneToMany(() => ProductVariant, (variant) => variant.product, { cascade: true })
  variants: ProductVariant[];

  @OneToMany(() => ProductReview, (review) => review.product)
  reviews: ProductReview[];

  @OneToMany(() => ProductQuestion, (question) => question.product)
  questions: ProductQuestion[];

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}
