import { Check, Column, Entity, PrimaryColumn, UpdateDateColumn } from 'typeorm';

/**
 * FR-BIZ-001: the store's business configuration. Exactly one row (id = 1); this is one store,
 * not a multi-tenant platform. enabled_verticals lists the vertical keys in VERTICALS.
 */
@Entity('business_settings')
@Check('chk_business_settings_single_row', '"id" = 1')
@Check('chk_business_settings_one_vertical', 'cardinality("enabled_verticals") >= 1')
export class BusinessSettings {
  @PrimaryColumn({ type: 'smallint', default: 1 })
  id: number;

  @Column({ name: 'enabled_verticals', type: 'text', array: true })
  enabledVerticals: string[];

  /** When an admin confirmed the verticals in onboarding; null = still to confirm. */
  @Column({ name: 'onboarding_completed_at', type: 'timestamptz', nullable: true })
  onboardingCompletedAt: Date | null;

  @Column({ name: 'updated_by_admin_id', type: 'uuid', nullable: true })
  updatedByAdminId: string | null;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}
