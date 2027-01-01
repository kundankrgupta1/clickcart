import { Check, Column, Entity, Index, PrimaryColumn, UpdateDateColumn } from 'typeorm';

export interface BusinessAddress {
  line1: string;
  line2?: string | null;
  city: string;
  state: string;
  stateCode: string | null;
  pincode: string;
  country: 'IN';
}

/**
 * FR-BIZ-001: the store's business configuration. Exactly one row (id = 1); this is one store,
 * not a multi-tenant platform. enabled_verticals lists the vertical keys in VERTICALS.
 */
@Entity('business_settings')
@Check('chk_business_settings_single_row', '"id" = 1')
@Check('chk_business_settings_one_vertical', 'cardinality("enabled_verticals") >= 1')
@Check('chk_business_settings_username', `"username" IS NULL OR "username" ~ '^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$'`)
@Index('uq_business_settings_username', ['username'], { unique: true, where: '"username" IS NOT NULL' })
@Index('uq_business_settings_gstin', ['gstin'], { unique: true, where: '"gstin" IS NOT NULL' })
export class BusinessSettings {
  @PrimaryColumn({ type: 'smallint', default: 1 })
  id: number;

  @Column({ name: 'enabled_verticals', type: 'text', array: true })
  enabledVerticals: string[];

  /** When an admin confirmed the verticals in onboarding; null = still to confirm. */
  @Column({ name: 'onboarding_completed_at', type: 'timestamptz', nullable: true })
  onboardingCompletedAt: Date | null;

  // ---- Business profile (onboarding, FR-BIZ-002). One business per installation (single tenant).

  /** Name shown to customers (trade name). */
  @Column({ name: 'business_name', type: 'varchar', length: 200, nullable: true })
  businessName: string | null;

  /** Legal name of the owner or company, as registered. */
  @Column({ name: 'legal_name', type: 'varchar', length: 200, nullable: true })
  legalName: string | null;

  /** Unique handle derived from the business name (lower case letters, digits, hyphens). */
  @Column({ type: 'varchar', length: 40, nullable: true })
  username: string | null;

  /** Proprietorship, Partnership, LLP, Private Limited, ... */
  @Column({ type: 'varchar', length: 60, nullable: true })
  constitution: string | null;

  @Column({ name: 'contact_email', type: 'varchar', length: 255, nullable: true })
  contactEmail: string | null;

  /** +91XXXXXXXXXX */
  @Column({ name: 'contact_phone', type: 'varchar', length: 20, nullable: true })
  contactPhone: string | null;

  @Column({ name: 'registered_address', type: 'jsonb', nullable: true })
  registeredAddress: BusinessAddress | null;

  /** Principal GSTIN, when the business has one (its GST registration holds the details). */
  @Column({ type: 'char', length: 15, nullable: true })
  gstin: string | null;

  @Column({ type: 'char', length: 10, nullable: true })
  pan: string | null;

  @Column({ type: 'varchar', length: 255, nullable: true })
  website: string | null;

  /** Set once, by onboarding: from then on no other business can register on this installation. */
  @Column({ name: 'registered_at', type: 'timestamptz', nullable: true })
  registeredAt: Date | null;

  @Column({ name: 'registered_by_admin_id', type: 'uuid', nullable: true })
  registeredByAdminId: string | null;

  // ----- Invoices (FR-INVC-001)

  /** Start of every invoice number: KE gives KE/26-27/00001. Fixed once an invoice uses it. */
  @Column({ name: 'invoice_prefix', type: 'varchar', length: 6, default: 'INV' })
  invoicePrefix: string;

  /** Court named in the footer: "Subject to <jurisdiction> jurisdiction". */
  @Column({ name: 'invoice_jurisdiction', type: 'varchar', length: 80, nullable: true })
  invoiceJurisdiction: string | null;

  /** Extra footer text (returns note etc.); the jurisdiction line is always added. */
  @Column({ name: 'invoice_footer', type: 'varchar', length: 600, nullable: true })
  invoiceFooter: string | null;

  /** B2B invoices wait for an IRN from the e-invoice portal (IRP) when on. */
  @Column({ name: 'e_invoicing_enabled', type: 'boolean', default: false })
  eInvoicingEnabled: boolean;

  /** Authorised signature or stamp (PNG/JPEG). Private: served only to admins and into PDFs. */
  @Column({ name: 'invoice_signature', type: 'bytea', nullable: true, select: false })
  invoiceSignature?: Buffer | null;

  @Column({ name: 'invoice_signature_mime', type: 'varchar', length: 20, nullable: true })
  invoiceSignatureMime: string | null;

  @Column({ name: 'invoice_signature_updated_at', type: 'timestamptz', nullable: true })
  invoiceSignatureUpdatedAt: Date | null;

  @Column({ name: 'updated_by_admin_id', type: 'uuid', nullable: true })
  updatedByAdminId: string | null;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}
