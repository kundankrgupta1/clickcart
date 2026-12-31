import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  ManyToOne,
  JoinColumn,
  Unique,
  Index,
  Check,
} from 'typeorm';
import { Warehouse } from './warehouse.entity';
import { ProductVariant } from './product-variant.entity';
import { Product } from './product.entity';

/**
 * Stock of one SKU (variant) in one warehouse.
 *
 * Buckets (all whole units, never negative):
 *   stock_qty        sellable units on the shelf, including reserved ones
 *   reserved_qty     part of stock_qty held for orders or approved transfers
 *   available        = stock_qty - reserved_qty (what can still be sold)
 *   damaged_qty      on site but not sellable
 *   quarantined_qty  on site, held for inspection (returns, suspected damage)
 *   in_transit_qty   dispatched to this warehouse on a transfer, not yet received
 *   physical on site = stock_qty + damaged_qty + quarantined_qty
 *
 * `product_variants.stock_quantity` / `reserved_quantity` are kept equal to the SUM of
 * these rows (WarehouseStockService moves both by the same deltas), so existing listing filters,
 * low-stock alerts and the admin product editor keep working unchanged.
 */
@Entity('warehouse_inventory')
@Unique('uq_warehouse_inventory_warehouse_variant', ['warehouseId', 'variantId'])
@Check('chk_warehouse_inventory_non_negative', '"stock_qty" >= 0 AND "reserved_qty" >= 0')
@Check('chk_warehouse_inventory_reserved_le_stock', '"reserved_qty" <= "stock_qty"')
@Check('chk_warehouse_inventory_buckets', '"damaged_qty" >= 0 AND "quarantined_qty" >= 0 AND "in_transit_qty" >= 0')
export class WarehouseInventory {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'warehouse_id', type: 'uuid' })
  warehouseId: string;

  @ManyToOne(() => Warehouse, (w) => w.inventory, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'warehouse_id' })
  warehouse: Warehouse;

  @Column({ name: 'variant_id', type: 'uuid' })
  variantId: string;

  @ManyToOne(() => ProductVariant, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'variant_id' })
  variant: ProductVariant;

  /** Denormalised for product-level lookups (delivery check by product). */
  @Index('idx_warehouse_inventory_product')
  @Column({ name: 'product_id', type: 'uuid' })
  productId: string;

  @ManyToOne(() => Product, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'product_id' })
  product: Product;

  @Column({ name: 'stock_qty', type: 'int', default: 0 })
  stockQty: number;

  @Column({ name: 'reserved_qty', type: 'int', default: 0 })
  reservedQty: number;

  @Column({ name: 'damaged_qty', type: 'int', default: 0 })
  damagedQty: number;

  @Column({ name: 'quarantined_qty', type: 'int', default: 0 })
  quarantinedQty: number;

  @Column({ name: 'in_transit_qty', type: 'int', default: 0 })
  inTransitQty: number;

  @Column({ name: 'shelf_location', type: 'varchar', length: 60, nullable: true })
  shelfLocation: string | null;

  /** WMS low-stock alert when available units fall to or below this level. */
  @Column({ name: 'reorder_level', type: 'int', default: 5 })
  reorderLevel: number;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}
