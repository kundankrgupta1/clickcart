import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
} from 'typeorm';
import { HeroLinkType } from './enums';

@Entity('hero_banners')
export class HeroBanner {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 180 })
  title: string;

  @Column({ type: 'varchar', length: 300, nullable: true })
  subtitle: string | null;

  @Column({ name: 'badge_text', type: 'varchar', length: 80, nullable: true })
  badgeText: string | null;

  @Column({ name: 'image_r2_key', type: 'varchar', length: 512 })
  imageR2Key: string;

  @Column({ name: 'image_url', type: 'text' })
  imageUrl: string;

  @Column({ name: 'link_type', type: 'enum', enum: HeroLinkType, default: HeroLinkType.CATEGORY })
  linkType: HeroLinkType;

  @Column({ name: 'target_category_slug', type: 'varchar', length: 120, nullable: true })
  targetCategorySlug: string | null;

  @Column({ name: 'target_brand', type: 'varchar', length: 120, nullable: true })
  targetBrand: string | null;

  @Column({ name: 'target_product_ids', type: 'jsonb', default: () => "'[]'::jsonb" })
  targetProductIds: string[];

  @Column({ name: 'sort_order', type: 'int', default: 0 })
  sortOrder: number;

  @Column({ name: 'is_active', type: 'boolean', default: true })
  isActive: boolean;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}
