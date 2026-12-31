import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  OneToMany,
  Index,
} from 'typeorm';
import { CategoryAttributeField } from './enums';
import { Product } from './product.entity';
import { Subcategory } from './subcategory.entity';

@Entity('categories')
export class Category {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 100, unique: true })
  name: string;

  @Column({ type: 'varchar', length: 120, unique: true })
  slug: string;

  @Column({ type: 'text', nullable: true })
  description: string | null;

  @Column({ name: 'icon_name', type: 'varchar', length: 60, nullable: true })
  iconName: string | null;

  @Column({ name: 'image_url', type: 'text', nullable: true })
  imageUrl: string | null;

  @Column({ name: 'attribute_schema', type: 'jsonb', default: () => "'[]'::jsonb" })
  attributeSchema: CategoryAttributeField[];

  /**
   * FR-BIZ-001: the business vertical this root category represents (see VERTICALS), or null for
   * a category outside the five verticals (such as the retired Toys, Shoes and Bags).
   */
  @Index('uq_categories_vertical', { unique: true, where: '"vertical" IS NOT NULL' })
  @Column({ type: 'varchar', length: 30, nullable: true })
  vertical: string | null;

  @Column({ name: 'display_order', type: 'int', default: 0 })
  displayOrder: number;

  @Column({ name: 'is_active', type: 'boolean', default: true })
  isActive: boolean;

  @OneToMany(() => Subcategory, (sub) => sub.category)
  subcategories: Subcategory[];

  @OneToMany(() => Product, (product) => product.category)
  products: Product[];

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}
