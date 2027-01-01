import { BadRequestException, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DataSource, EntityManager } from 'typeorm';
import { CustomerBankAccount, User } from '../../database/entities';
import { credentialsKey, decryptCredentials, encryptCredentials } from '../fulfillment/logistics/credentials-crypto';
import { checkAccountNumber, checkIfsc, namesMatch } from './return-rules';

export interface BankAccountView {
  holderName: string;
  accountMasked: string;
  ifsc: string;
  updatedAt: Date;
}

/**
 * FR-RET-001: where COD refunds are paid. The account number is encrypted at rest (AES-256-GCM,
 * key CUSTOMER_DATA_KEY, never stored in the database); customers only ever see it masked.
 * Owner decision: the holder name must match the name on the customer's account.
 * The account is not verified with the bank (no penny-drop): the admin checks before paying.
 */
@Injectable()
export class BankAccountService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly config: ConfigService,
  ) {}

  private key() {
    return credentialsKey(this.config.get<string>('CUSTOMER_DATA_KEY'));
  }

  get configured() {
    return Boolean(this.key());
  }

  private view(a: CustomerBankAccount): BankAccountView {
    return { holderName: a.holderName, accountMasked: `••••${a.accountLast4}`, ifsc: a.ifsc, updatedAt: a.updatedAt };
  }

  async get(userId: string, m: EntityManager = this.dataSource.manager): Promise<BankAccountView | null> {
    const a = await m.findOne(CustomerBankAccount, { where: { userId } });
    return a ? this.view(a) : null;
  }

  async idFor(userId: string, m: EntityManager = this.dataSource.manager): Promise<string | null> {
    const a = await m.findOne(CustomerBankAccount, { where: { userId }, select: ['id'] });
    return a?.id ?? null;
  }

  async save(
    userId: string,
    dto: { holderName: string; accountNumber: string; confirmAccountNumber: string; ifsc: string },
    m: EntityManager = this.dataSource.manager,
  ): Promise<BankAccountView> {
    const key = this.key();
    if (!key) throw new ServiceUnavailableException('Bank details cannot be saved right now. Please contact support.');
    const user = await m.findOne(User, { where: { id: userId } });
    if (!user) throw new NotFoundException('Account not found');
    const holder = dto.holderName?.replace(/\s+/g, ' ').trim() ?? '';
    if (!namesMatch(holder, user.fullName ?? '')) {
      throw new BadRequestException(
        `The account holder's name must match the name on your account ("${user.fullName}"). Use an account in your own name, or correct your name in your profile first.`,
      );
    }
    const number = checkAccountNumber(dto.accountNumber ?? '');
    if (!number) throw new BadRequestException('Enter the bank account number: 9 to 18 digits.');
    if (checkAccountNumber(dto.confirmAccountNumber ?? '') !== number) throw new BadRequestException('The two account numbers do not match.');
    const ifsc = checkIfsc(dto.ifsc ?? '');
    if (!ifsc) throw new BadRequestException('Enter a valid IFSC: 4 letters, 0, then 6 letters or digits (e.g. SBIN0001234).');

    const enc = encryptCredentials({ accountNumber: number }, key);
    const existing = await m.findOne(CustomerBankAccount, { where: { userId } });
    const row = existing ?? m.create(CustomerBankAccount, { userId });
    Object.assign(row, { holderName: holder, accountNumberEnc: enc, accountLast4: number.slice(-4), ifsc });
    const saved = await m.save(CustomerBankAccount, row);
    return this.view(saved);
  }

  /** Central admins only, to pay a COD refund. */
  async revealForAdmin(bankAccountId: string, m: EntityManager = this.dataSource.manager) {
    const key = this.key();
    if (!key) throw new ServiceUnavailableException('CUSTOMER_DATA_KEY is not set on the server, so bank details cannot be read');
    const a = await m
      .getRepository(CustomerBankAccount)
      .createQueryBuilder('a')
      .addSelect('a.accountNumberEnc')
      .where('a.id = :id', { id: bankAccountId })
      .getOne();
    if (!a?.accountNumberEnc) throw new NotFoundException('Bank account not found');
    const { accountNumber } = decryptCredentials(a.accountNumberEnc, key);
    return { holderName: a.holderName, accountNumber, ifsc: a.ifsc, updatedAt: a.updatedAt };
  }
}
