import { MigrationInterface, QueryRunner } from "typeorm";

/**
 * Business onboarding and email OTPs (FR-BIZ-002, FR-AUTH-002/003). Additive, with two controlled backfills:
 * - staff mobile numbers to +91XXXXXXXXXX (only clean Indian mobiles; anything else is left as it is),
 * - an installation that already has a Super Admin is marked registered, and its business profile is
 *   filled from its only GST registration, so onboarding stays closed there.
 */
export class BusinessOnboarding1798787686933 implements MigrationInterface {
    name = 'BusinessOnboarding1798787686933'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TABLE "auth_otps" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "purpose" character varying(20) NOT NULL, "email" character varying(255) NOT NULL, "admin_id" uuid, "code_hash" character(64) NOT NULL, "expires_at" TIMESTAMP WITH TIME ZONE NOT NULL, "attempts" smallint NOT NULL DEFAULT '0', "verified_at" TIMESTAMP WITH TIME ZONE, "consumed_at" TIMESTAMP WITH TIME ZONE, "request_ip" character varying(64), "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "chk_auth_otps_purpose" CHECK ("purpose" IN ('ONBOARDING_EMAIL', 'PASSWORD_RESET', 'EMAIL_CHANGE')), CONSTRAINT "PK_b486cc6a733e8caa0e8f1bd0ca2" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE INDEX "idx_auth_otps_lookup" ON "auth_otps" ("purpose", "email", "created_at") `);
        await queryRunner.query(`ALTER TABLE "admins" ADD "email_verified_at" TIMESTAMP WITH TIME ZONE`);
        await queryRunner.query(`ALTER TABLE "admins" ADD "password_changed_at" TIMESTAMP WITH TIME ZONE`);
        await queryRunner.query(`ALTER TABLE "business_settings" ADD "business_name" character varying(200)`);
        await queryRunner.query(`ALTER TABLE "business_settings" ADD "legal_name" character varying(200)`);
        await queryRunner.query(`ALTER TABLE "business_settings" ADD "username" character varying(40)`);
        await queryRunner.query(`ALTER TABLE "business_settings" ADD "constitution" character varying(60)`);
        await queryRunner.query(`ALTER TABLE "business_settings" ADD "contact_email" character varying(255)`);
        await queryRunner.query(`ALTER TABLE "business_settings" ADD "contact_phone" character varying(20)`);
        await queryRunner.query(`ALTER TABLE "business_settings" ADD "registered_address" jsonb`);
        await queryRunner.query(`ALTER TABLE "business_settings" ADD "gstin" character(15)`);
        await queryRunner.query(`ALTER TABLE "business_settings" ADD "pan" character(10)`);
        await queryRunner.query(`ALTER TABLE "business_settings" ADD "website" character varying(255)`);
        await queryRunner.query(`ALTER TABLE "business_settings" ADD "registered_at" TIMESTAMP WITH TIME ZONE`);
        await queryRunner.query(`ALTER TABLE "business_settings" ADD "registered_by_admin_id" uuid`);

        // Backfill 1: one format for staff mobiles before they become unique.
        await queryRunner.query(`
          UPDATE "admins"
             SET "phone" = '+91' || right(regexp_replace("phone", '\\D', '', 'g'), 10)
           WHERE regexp_replace("phone", '\\D', '', 'g') ~ '^(91|0)?[6-9][0-9]{9}$'`);
        await queryRunner.query(`CREATE UNIQUE INDEX "uq_admins_phone" ON "admins" ("phone") WHERE "phone" IS NOT NULL`);
        await queryRunner.query(`CREATE UNIQUE INDEX "uq_business_settings_gstin" ON "business_settings" ("gstin") WHERE "gstin" IS NOT NULL`);
        await queryRunner.query(`CREATE UNIQUE INDEX "uq_business_settings_username" ON "business_settings" ("username") WHERE "username" IS NOT NULL`);
        await queryRunner.query(`ALTER TABLE "business_settings" ADD CONSTRAINT "chk_business_settings_username" CHECK ("username" IS NULL OR "username" ~ '^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$')`);

        // Backfill 2: an installation with a Super Admin already belongs to a business.
        await queryRunner.query(`
          UPDATE "business_settings" bs
             SET "registered_at" = COALESCE(bs."onboarding_completed_at", now()),
                 "registered_by_admin_id" = a.id,
                 "contact_email" = a.email,
                 "contact_phone" = CASE WHEN a.phone ~ '^\\+91[6-9][0-9]{9}$' THEN a.phone END
            FROM (SELECT id, email, phone FROM "admins" WHERE role = 'SUPER_ADMIN' ORDER BY created_at LIMIT 1) a
           WHERE bs.id = 1 AND bs."registered_at" IS NULL`);
        // Its business details come from its GST registration, when there is exactly one.
        await queryRunner.query(`
          UPDATE "business_settings" bs
             SET "business_name" = COALESCE(g.trade_name, g.legal_name),
                 "legal_name" = g.legal_name,
                 "constitution" = g.constitution,
                 "gstin" = g.gstin,
                 "pan" = g.pan,
                 "username" = NULLIF(trim(both '-' from left(trim(both '-' from regexp_replace(lower(COALESCE(g.trade_name, g.legal_name)), '[^a-z0-9]+', '-', 'g')), 40)), ''),
                 "registered_address" = jsonb_build_object(
                   'line1', g.registered_address,
                   'line2', NULL,
                   'city', COALESCE(w.city, ''),
                   'state', COALESCE(w.state, ''),
                   'stateCode', g.state_code,
                   'pincode', COALESCE(substring(g.registered_address from '([1-9][0-9]{5})\\D*$'), ''),
                   'country', 'IN')
            FROM (SELECT * FROM "gst_registrations" WHERE (SELECT count(*) FROM "gst_registrations") = 1) g
            LEFT JOIN LATERAL (SELECT city, state FROM "warehouses" WHERE gst_registration_id = g.id ORDER BY created_at LIMIT 1) w ON true
           WHERE bs.id = 1 AND bs."registered_at" IS NOT NULL AND bs."business_name" IS NULL`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "business_settings" DROP CONSTRAINT "chk_business_settings_username"`);
        await queryRunner.query(`DROP INDEX "public"."uq_business_settings_username"`);
        await queryRunner.query(`DROP INDEX "public"."uq_business_settings_gstin"`);
        await queryRunner.query(`DROP INDEX "public"."uq_admins_phone"`);
        await queryRunner.query(`ALTER TABLE "business_settings" DROP COLUMN "registered_by_admin_id"`);
        await queryRunner.query(`ALTER TABLE "business_settings" DROP COLUMN "registered_at"`);
        await queryRunner.query(`ALTER TABLE "business_settings" DROP COLUMN "website"`);
        await queryRunner.query(`ALTER TABLE "business_settings" DROP COLUMN "pan"`);
        await queryRunner.query(`ALTER TABLE "business_settings" DROP COLUMN "gstin"`);
        await queryRunner.query(`ALTER TABLE "business_settings" DROP COLUMN "registered_address"`);
        await queryRunner.query(`ALTER TABLE "business_settings" DROP COLUMN "contact_phone"`);
        await queryRunner.query(`ALTER TABLE "business_settings" DROP COLUMN "contact_email"`);
        await queryRunner.query(`ALTER TABLE "business_settings" DROP COLUMN "constitution"`);
        await queryRunner.query(`ALTER TABLE "business_settings" DROP COLUMN "username"`);
        await queryRunner.query(`ALTER TABLE "business_settings" DROP COLUMN "legal_name"`);
        await queryRunner.query(`ALTER TABLE "business_settings" DROP COLUMN "business_name"`);
        // Staff mobiles keep their +91 form: it is still a valid number.
        await queryRunner.query(`ALTER TABLE "admins" DROP COLUMN "password_changed_at"`);
        await queryRunner.query(`ALTER TABLE "admins" DROP COLUMN "email_verified_at"`);
        await queryRunner.query(`DROP INDEX "public"."idx_auth_otps_lookup"`);
        await queryRunner.query(`DROP TABLE "auth_otps"`);
    }

}
