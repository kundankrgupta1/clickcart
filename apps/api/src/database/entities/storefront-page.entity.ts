import { Column, CreateDateColumn, Entity, OneToMany, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';
import { PublishStatus } from './collection.entity';
import { StorefrontSection } from './storefront-section.entity';

export enum StorefrontPageKind {
  HOME = 'HOME',
  VERTICAL = 'VERTICAL',
  CAMPAIGN = 'CAMPAIGN',
}

/**
 * FR-STF-001: a landing page built from predefined sections. One HOME page, one per business
 * vertical (slug = vertical key) and any number of dated CAMPAIGN pages.
 */
@Entity('storefront_pages')
export class StorefrontPage {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 140, unique: true })
  slug: string;

  @Column({ type: 'enum', enum: StorefrontPageKind, enumName: 'storefront_page_kind' })
  kind: StorefrontPageKind;

  /** VERTICAL pages: the vertical key. */
  @Column({ type: 'varchar', length: 30, nullable: true })
  vertical: string | null;

  @Column({ type: 'varchar', length: 160 })
  title: string;

  /** Shown on campaign cards and as the page intro. */
  @Column({ type: 'text', nullable: true })
  summary: string | null;

  @Column({ name: 'image_url', type: 'text', nullable: true })
  imageUrl: string | null;

  @Column({ name: 'image_r2_key', type: 'varchar', length: 512, nullable: true })
  imageR2Key: string | null;

  @Column({ type: 'enum', enum: PublishStatus, enumName: 'publish_status', default: PublishStatus.DRAFT })
  status: PublishStatus;

  @Column({ name: 'starts_at', type: 'timestamptz', nullable: true })
  startsAt: Date | null;

  @Column({ name: 'ends_at', type: 'timestamptz', nullable: true })
  endsAt: Date | null;

  @OneToMany(() => StorefrontSection, (s) => s.page)
  sections: StorefrontSection[];

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}
