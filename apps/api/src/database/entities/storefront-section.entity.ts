import { Check, Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';
import { SectionConfig } from './merchandising.types';
import { StorefrontPage } from './storefront-page.entity';

/** The predefined layouts (FR-STF-001). Admins pick one; no free-form HTML or CSS. */
export enum SectionLayout {
  HERO_SLIDER = 'HERO_SLIDER',
  FULL_BANNER = 'FULL_BANNER',
  PROMO_CARDS_2 = 'PROMO_CARDS_2',
  PROMO_CARDS_3 = 'PROMO_CARDS_3',
  CATEGORY_TILES = 'CATEGORY_TILES',
  COLLECTION_CARDS = 'COLLECTION_CARDS',
  PRODUCT_GRID = 'PRODUCT_GRID',
  PRODUCT_CAROUSEL = 'PRODUCT_CAROUSEL',
  BRAND_SPOTLIGHT = 'BRAND_SPOTLIGHT',
  CAMPAIGN_SHOWCASE = 'CAMPAIGN_SHOWCASE',
}

@Entity('storefront_sections')
@Index('idx_storefront_sections_page', ['pageId', 'sortOrder'])
@Check('chk_storefront_sections_sponsor', 'NOT "is_sponsored" OR "sponsor_name" IS NOT NULL')
export class StorefrontSection {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'page_id', type: 'uuid' })
  pageId: string;

  @ManyToOne(() => StorefrontPage, (p) => p.sections, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'page_id' })
  page: StorefrontPage;

  @Column({ type: 'enum', enum: SectionLayout, enumName: 'storefront_section_layout' })
  layout: SectionLayout;

  @Column({ type: 'varchar', length: 160, nullable: true })
  title: string | null;

  @Column({ type: 'varchar', length: 300, nullable: true })
  subtitle: string | null;

  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" })
  config: SectionConfig;

  @Column({ name: 'sort_order', type: 'int', default: 0 })
  sortOrder: number;

  @Column({ name: 'is_active', type: 'boolean', default: true })
  isActive: boolean;

  @Column({ name: 'starts_at', type: 'timestamptz', nullable: true })
  startsAt: Date | null;

  @Column({ name: 'ends_at', type: 'timestamptz', nullable: true })
  endsAt: Date | null;

  /** Paid placement: always shown with a "Sponsored" label and the sponsor's name. */
  @Column({ name: 'is_sponsored', type: 'boolean', default: false })
  isSponsored: boolean;

  @Column({ name: 'sponsor_name', type: 'varchar', length: 120, nullable: true })
  sponsorName: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}
