import { Check, Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

export type OtpPurpose = 'ONBOARDING_EMAIL' | 'PASSWORD_RESET' | 'EMAIL_CHANGE';

/**
 * One-time codes sent by email (FR-AUTH-002). The code itself is never stored: only an HMAC of
 * (id, code) with the server secret. A row is one code; resending makes a new row, so limits
 * are counted from rows. consumed_at marks a code used (or replaced); it can never be used again.
 */
@Entity('auth_otps')
@Index('idx_auth_otps_lookup', ['purpose', 'email', 'createdAt'])
@Check('chk_auth_otps_purpose', "\"purpose\" IN ('ONBOARDING_EMAIL', 'PASSWORD_RESET', 'EMAIL_CHANGE')")
export class AuthOtp {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 20 })
  purpose: OtpPurpose;

  /** Lower-case address the code was sent to. */
  @Column({ type: 'varchar', length: 255 })
  email: string;

  /** The staff account concerned (password reset, email change); null for onboarding. */
  @Column({ name: 'admin_id', type: 'uuid', nullable: true })
  adminId: string | null;

  @Column({ name: 'code_hash', type: 'char', length: 64 })
  codeHash: string;

  @Column({ name: 'expires_at', type: 'timestamptz' })
  expiresAt: Date;

  /** Wrong guesses so far; the code is burnt at the limit. */
  @Column({ type: 'smallint', default: 0 })
  attempts: number;

  /** When the right code was entered (onboarding and reset hand out a short-lived token then). */
  @Column({ name: 'verified_at', type: 'timestamptz', nullable: true })
  verifiedAt: Date | null;

  /** Used, replaced by a newer code, or burnt by wrong guesses. */
  @Column({ name: 'consumed_at', type: 'timestamptz', nullable: true })
  consumedAt: Date | null;

  @Column({ name: 'request_ip', type: 'varchar', length: 64, nullable: true })
  requestIp: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
}
