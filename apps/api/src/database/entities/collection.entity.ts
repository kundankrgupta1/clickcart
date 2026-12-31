import { Column, CreateDateColumn, Entity, OneToMany, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';
import { CollectionRule } from './merchandising.types';
import { CollectionProduct } from './collection-product.entity';

export enum CollectionMode {
  MANUAL = 'MANUAL',
  AUTOMATIC = 'AUTOMATIC',
}

export enum PublishStatus {
  DRAFT = 'DRAFT',
  PUBLISHED = 'PUBLISHED',
}

/**
 * FR-MER-001: a group of products for discovery (New Arrivals, Under ₹999, Wedding Edit...).
 * Not a category, not a variant and not a bundle: a product can be in many collections.
 */
@Entity('collections')
export class Collection {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 120 })
  name: string;

  @Column({ type: 'varchar', length: 140, unique: true })
  slug: string;

  @Column({ type: 'text', nullable: true })
  description: string | null;

  @Column({ name: 'image_url', type: 'text', nullable: true })
  imageUrl: string | null;

  @Column({ name: 'image_r2_key', type: 'varchar', length: 512, nullable: true })
  imageR2Key: string | null;

  @Column({ type: 'enum', enum: CollectionMode, enumName: 'collection_mode', default: CollectionMode.MANUAL })
  mode: CollectionMode;

  /** Business verticals it applies to (keys); empty = all enabled verticals. */
  @Column({ type: 'text', array: true, default: () => "'{}'" })
  verticals: string[];

  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" })
  rule: CollectionRule;

  @Column({ name: 'product_limit', type: 'int', default: 24 })
  productLimit: number;

  @Column({ type: 'enum', enum: PublishStatus, enumName: 'publish_status', default: PublishStatus.DRAFT })
  status: PublishStatus;

  @Column({ name: 'starts_at', type: 'timestamptz', nullable: true })
  startsAt: Date | null;

  @Column({ name: 'ends_at', type: 'timestamptz', nullable: true })
  endsAt: Date | null;

  @OneToMany(() => CollectionProduct, (cp) => cp.collection)
  items: CollectionProduct[];

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}
