import { Check, Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, PrimaryColumn, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

export enum TaxClassification {
  TAXABLE = 'TAXABLE',
  NIL_RATED = 'NIL_RATED',
  EXEMPT = 'EXEMPT',
  NON_GST = 'NON_GST',
}

/** What a price threshold is compared with. */
export enum TaxThresholdBasis {
  /** The amount the customer pays for one unit, after discounts, GST included. */
  UNIT_SELLING_PRICE = 'UNIT_SELLING_PRICE',
  /** The taxable value of one unit (GST excluded), after discounts. */
  UNIT_TAXABLE_VALUE = 'UNIT_TAXABLE_VALUE',
}

export enum TaxRuleStatus {
  /** Being entered. Never used for an order. */
  DRAFT = 'DRAFT',
  /** Checked against the official notification by a named tax professional. Used for orders, and cannot be edited. */
  VERIFIED = 'VERIFIED',
  /** Withdrawn. Kept for history; never used again. */
  RETIRED = 'RETIRED',
}

/** HSN (goods) or SAC (services) code. Entered by admins from official data; none are seeded. */
@Entity('hsn_codes')
@Check('chk_hsn_codes_format', `"code" ~ '^([0-9]{4}|[0-9]{6}|[0-9]{8})$'`)
export class HsnCode {
  /** 4, 6 or 8 digits. */
  @PrimaryColumn({ type: 'varchar', length: 8 })
  code: string;

  @Column({ type: 'varchar', length: 500 })
  description: string;

  @Column({ name: 'is_active', type: 'boolean', default: true })
  isActive: boolean;

  /** Default classification shown when a rule is created; the rule decides. */
  @Column({ type: 'enum', enum: TaxClassification, enumName: 'tax_classification', default: TaxClassification.TAXABLE })
  classification: TaxClassification;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}

/**
 * FR-TAX-001: a versioned GST rule for one HSN code. Only VERIFIED rules are ever used, and only
 * on dates inside [effective_from, effective_to]. Verified rules are never edited: a change is a
 * new rule, and the old one is end-dated or retired. Every change is written to tax_rule_audit.
 * Rules are never deleted.
 */
@Entity('tax_rules')
@Index('idx_tax_rules_hsn', ['hsnCode', 'status'])
@Check('chk_tax_rules_rates', `"rate_bps" BETWEEN 0 AND 10000 AND "cess_bps" BETWEEN 0 AND 100000 AND ("classification" = 'TAXABLE' OR ("rate_bps" = 0 AND "cess_bps" = 0))`)
@Check('chk_tax_rules_band', `"min_value_exclusive_cents" IS NULL OR "max_value_inclusive_cents" IS NULL OR "max_value_inclusive_cents" > "min_value_exclusive_cents"`)
@Check('chk_tax_rules_dates', `"effective_to" IS NULL OR "effective_to" >= "effective_from"`)
@Check('chk_tax_rules_verified', `"status" <> 'VERIFIED' OR ("verified_by_name" IS NOT NULL AND "notification_ref" IS NOT NULL AND "verified_at" IS NOT NULL)`)
export class TaxRule {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'hsn_code', type: 'varchar', length: 8 })
  hsnCode: string;

  @ManyToOne(() => HsnCode, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'hsn_code' })
  hsn?: HsnCode;

  @Column({ type: 'enum', enum: TaxClassification, enumName: 'tax_classification', default: TaxClassification.TAXABLE })
  classification: TaxClassification;

  /** Total GST rate in basis points (1800 = 18%). 0 unless TAXABLE. */
  @Column({ name: 'rate_bps', type: 'int', default: 0 })
  rateBps: number;

  /** Compensation cess as a percentage of taxable value, in basis points. */
  @Column({ name: 'cess_bps', type: 'int', default: 0 })
  cessBps: number;

  /** Applies only when the compared value is ABOVE this (paise). */
  @Column({ name: 'min_value_exclusive_cents', type: 'int', nullable: true })
  minValueExclusiveCents: number | null;

  /** Applies only when the compared value is AT MOST this (paise). */
  @Column({ name: 'max_value_inclusive_cents', type: 'int', nullable: true })
  maxValueInclusiveCents: number | null;

  @Column({ name: 'threshold_basis', type: 'enum', enum: TaxThresholdBasis, enumName: 'tax_threshold_basis', default: TaxThresholdBasis.UNIT_SELLING_PRICE })
  thresholdBasis: TaxThresholdBasis;

  @Column({ name: 'effective_from', type: 'date' })
  effectiveFrom: string;

  @Column({ name: 'effective_to', type: 'date', nullable: true })
  effectiveTo: string | null;

  /** The official notification this rule comes from, e.g. its number and date. */
  @Column({ name: 'notification_ref', type: 'varchar', length: 300, nullable: true })
  notificationRef: string | null;

  /** Lower wins when two verified rules overlap. Equal priorities may not overlap. */
  @Column({ type: 'int', default: 100 })
  priority: number;

  @Column({ type: 'enum', enum: TaxRuleStatus, enumName: 'tax_rule_status', default: TaxRuleStatus.DRAFT })
  status: TaxRuleStatus;

  /** Name of the qualified tax professional who checked the rule. */
  @Column({ name: 'verified_by_name', type: 'varchar', length: 160, nullable: true })
  verifiedByName: string | null;

  @Column({ name: 'verified_at', type: 'timestamptz', nullable: true })
  verifiedAt: Date | null;

  @Column({ name: 'verified_by_admin_id', type: 'uuid', nullable: true })
  verifiedByAdminId: string | null;

  @Column({ type: 'text', nullable: true })
  notes: string | null;

  @Column({ name: 'created_by_admin_id', type: 'uuid', nullable: true })
  createdByAdminId: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}

/** Append-only history of every tax rule change. */
@Entity('tax_rule_audit')
@Index('idx_tax_rule_audit_rule', ['ruleId', 'createdAt'])
export class TaxRuleAudit {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'rule_id', type: 'uuid' })
  ruleId: string;

  @ManyToOne(() => TaxRule, { onDelete: 'NO ACTION', deferrable: 'INITIALLY DEFERRED' })
  @JoinColumn({ name: 'rule_id', foreignKeyConstraintName: 'fk_tax_rule_audit_rule' })
  rule?: TaxRule;

  /** CREATED, UPDATED, VERIFIED, END_DATED or RETIRED. */
  @Column({ type: 'varchar', length: 20 })
  action: string;

  @Column({ type: 'jsonb' })
  snapshot: Record<string, unknown>;

  @Column({ name: 'admin_id', type: 'uuid', nullable: true })
  adminId: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
}
