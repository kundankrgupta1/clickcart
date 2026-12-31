import { Check, Column, CreateDateColumn, Entity, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

export enum GstRegistrationType {
  REGULAR = 'REGULAR',
  COMPOSITION = 'COMPOSITION',
  CASUAL_TAXABLE = 'CASUAL_TAXABLE',
  SEZ = 'SEZ',
}

export enum GstRegistrationStatus {
  ACTIVE = 'ACTIVE',
  SUSPENDED = 'SUSPENDED',
  CANCELLED = 'CANCELLED',
}

/**
 * FR-TAX-001 (master §18): one GST registration of the business in one state. Warehouses point
 * at the registration they supply under. The GSTIN format and checksum are checked on save; the
 * GSTIN is NOT verified with the GST portal (no provider is integrated), so `status` is what an
 * admin recorded.
 */
@Entity('gst_registrations')
@Check('chk_gst_registrations_state', `substring("gstin" from 1 for 2) = "state_code" AND substring("gstin" from 3 for 10) = "pan"`)
export class GstRegistration {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'char', length: 15, unique: true })
  gstin: string;

  @Column({ name: 'legal_name', type: 'varchar', length: 200 })
  legalName: string;

  @Column({ name: 'trade_name', type: 'varchar', length: 200, nullable: true })
  tradeName: string | null;

  /** Characters 3 to 12 of the GSTIN. */
  @Column({ type: 'char', length: 10 })
  pan: string;

  /** Two-digit GST state code, the first two characters of the GSTIN. */
  @Column({ name: 'state_code', type: 'char', length: 2 })
  stateCode: string;

  @Column({ name: 'registered_address', type: 'text' })
  registeredAddress: string;

  /** Constitution of business as on the certificate, e.g. Proprietorship. */
  @Column({ type: 'varchar', length: 60, nullable: true })
  constitution: string | null;

  /** State jurisdiction as on the certificate, e.g. "Bihar | Division: Saran | Circle: Gopalganj". */
  @Column({ name: 'state_jurisdiction', type: 'varchar', length: 255, nullable: true })
  stateJurisdiction: string | null;

  /** Central (CBIC) jurisdiction as on the certificate. */
  @Column({ name: 'central_jurisdiction', type: 'varchar', length: 255, nullable: true })
  centralJurisdiction: string | null;

  @Column({ name: 'registration_type', type: 'enum', enum: GstRegistrationType, enumName: 'gst_registration_type', default: GstRegistrationType.REGULAR })
  registrationType: GstRegistrationType;

  @Column({ type: 'enum', enum: GstRegistrationStatus, enumName: 'gst_registration_status', default: GstRegistrationStatus.ACTIVE })
  status: GstRegistrationStatus;

  @Column({ name: 'updated_by_admin_id', type: 'uuid', nullable: true })
  updatedByAdminId: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}
