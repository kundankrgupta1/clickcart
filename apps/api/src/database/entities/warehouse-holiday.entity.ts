import { Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';
import { Warehouse } from './warehouse.entity';

/** A date on which one warehouse does not process or dispatch orders (holiday, stock-take, closure). */
@Entity('warehouse_holidays')
@Index('uq_warehouse_holidays_day', ['warehouseId', 'date'], { unique: true })
export class WarehouseHoliday {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'warehouse_id', type: 'uuid' })
  warehouseId: string;

  @ManyToOne(() => Warehouse, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'warehouse_id', foreignKeyConstraintName: 'fk_warehouse_holidays_warehouse' })
  warehouse?: Warehouse;

  /** Indian calendar date, YYYY-MM-DD. */
  @Column({ type: 'date' })
  date: string;

  @Column({ type: 'varchar', length: 120 })
  reason: string;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
}
