import { Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';
import { User } from './user.entity';

/**
 * FR-RET-001 (owner decision 2027-01-01): a COD customer's bank account for refunds. The holder
 * name must match the name on the customer's account. The account number is encrypted at rest
 * (AES-256-GCM, key CUSTOMER_DATA_KEY); only its last 4 digits are stored in the clear.
 * Not verified with the bank (no penny-drop): the admin checks before paying.
 */
@Entity('customer_bank_accounts')
@Index('uq_customer_bank_accounts_user', ['userId'], { unique: true })
export class CustomerBankAccount {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'user_id', type: 'uuid' })
  userId: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id', foreignKeyConstraintName: 'fk_customer_bank_accounts_user' })
  user?: User;

  @Column({ name: 'holder_name', type: 'varchar', length: 160 })
  holderName: string;

  @Column({ name: 'account_number_enc', type: 'text', select: false })
  accountNumberEnc?: string;

  @Column({ name: 'account_last4', type: 'char', length: 4 })
  accountLast4: string;

  @Column({ type: 'char', length: 11 })
  ifsc: string;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}
