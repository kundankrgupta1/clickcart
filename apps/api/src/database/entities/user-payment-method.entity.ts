import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  ManyToOne,
  JoinColumn,
} from 'typeorm';
import { User } from './user.entity';

export type PaymentMethodType = 'CARD' | 'UPI' | 'NETBANKING';

@Entity('user_payment_methods')
export class UserPaymentMethod {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'user_id', type: 'uuid' })
  userId: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user: User;

  @Column({ type: 'varchar', length: 24 })
  type: PaymentMethodType;

  @Column({ type: 'varchar', length: 120 })
  label: string;

  @Column({ name: 'card_brand', type: 'varchar', length: 40, nullable: true })
  cardBrand: string | null;

  @Column({ type: 'varchar', length: 4, nullable: true })
  last4: string | null;

  @Column({ name: 'expiry_month', type: 'int', nullable: true })
  expiryMonth: number | null;

  @Column({ name: 'expiry_year', type: 'int', nullable: true })
  expiryYear: number | null;

  @Column({ name: 'cardholder_name', type: 'varchar', length: 120, nullable: true })
  cardholderName: string | null;

  @Column({ name: 'upi_id', type: 'varchar', length: 120, nullable: true })
  upiId: string | null;

  @Column({ name: 'bank_name', type: 'varchar', length: 120, nullable: true })
  bankName: string | null;

  @Column({ name: 'is_default', type: 'boolean', default: false })
  isDefault: boolean;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
}
