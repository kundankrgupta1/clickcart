import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { AdminRole } from './enums';
import { Warehouse } from './warehouse.entity';

/**
 * Internal accounts: central admins (SUPER_ADMIN, ADMIN) and warehouse team members
 * (MANAGER, INVENTORY, PICKER, PACKER, DISPATCHER). Completely separate from storefront
 * customers in `users`: the same email may exist in both tables.
 */
@Entity('admins')
@Check(
  'chk_admins_role_warehouse',
  `(role IN ('SUPER_ADMIN', 'ADMIN') AND warehouse_id IS NULL) OR ` +
    `(role NOT IN ('SUPER_ADMIN', 'ADMIN') AND warehouse_id IS NOT NULL)`,
)
@Index('uq_admins_phone', ['phone'], { unique: true, where: '"phone" IS NOT NULL' })
export class Admin {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 160 })
  name: string;

  /** Unique among admins only (not across `users`). Stored lower-case. */
  @Index('uq_admins_email', { unique: true })
  @Column({ type: 'varchar', length: 255 })
  email: string;

  @Column({ name: 'password_hash', type: 'varchar', length: 255, select: false })
  passwordHash: string;

  /** Mobile in +91XXXXXXXXXX form; unique among staff when present. */
  @Column({ type: 'varchar', length: 40, nullable: true })
  phone: string | null;

  /** When the email was proved by an OTP (onboarding or email change). */
  @Column({ name: 'email_verified_at', type: 'timestamptz', nullable: true })
  emailVerifiedAt: Date | null;

  /** Sign-ins issued before this are refused (password change or reset). */
  @Column({ name: 'password_changed_at', type: 'timestamptz', nullable: true })
  passwordChangedAt: Date | null;

  @Column({ type: 'enum', enum: AdminRole })
  role: AdminRole;

  /** Required for warehouse roles, NULL for SUPER_ADMIN / ADMIN (enforced by a CHECK). */
  @Index('idx_admins_warehouse')
  @Column({ name: 'warehouse_id', type: 'uuid', nullable: true })
  warehouseId: string | null;

  @ManyToOne(() => Warehouse, { onDelete: 'RESTRICT', nullable: true })
  @JoinColumn({ name: 'warehouse_id', foreignKeyConstraintName: 'fk_admins_warehouse' })
  warehouse: Warehouse | null;

  @Column({ name: 'is_active', type: 'boolean', default: true })
  isActive: boolean;

  /** Admin (for managers) or manager (for staff) who created this account. */
  @Column({ name: 'created_by_admin_id', type: 'uuid', nullable: true })
  createdByAdminId: string | null;

  @ManyToOne(() => Admin, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'created_by_admin_id', foreignKeyConstraintName: 'fk_admins_created_by' })
  createdBy: Admin | null;

  @Column({ name: 'last_login_at', type: 'timestamptz', nullable: true })
  lastLoginAt: Date | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}
