import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Phase 5 (FR-LOG-001, FR-DEL-001): logistics settings and provider accounts, the estimate
 * record and AWB provenance on shipments. Additive. Controlled backfill:
 * - one logistics_settings row with the rate card used until now and a starting courier list;
 * - shipments that already have an AWB are marked MANUAL_ENTRY: no courier was ever connected,
 *   so every existing AWB was typed in by staff.
 */
/** The rate card in use before Phase 5 (was ZONE_RATE_CARD), frozen here. */
const RATE_CARD = {"LOCAL":{"serviceable":true,"transitDaysMin":1,"transitDaysMax":2,"firstSlabCents":4000,"additionalSlabCents":1500,"codAvailable":true},"REGIONAL":{"serviceable":true,"transitDaysMin":2,"transitDaysMax":3,"firstSlabCents":4500,"additionalSlabCents":2000,"codAvailable":true},"ZONAL":{"serviceable":true,"transitDaysMin":3,"transitDaysMax":4,"firstSlabCents":5500,"additionalSlabCents":2500,"codAvailable":true},"NATIONAL":{"serviceable":true,"transitDaysMin":4,"transitDaysMax":6,"firstSlabCents":6500,"additionalSlabCents":3000,"codAvailable":true},"SPECIAL":{"serviceable":true,"transitDaysMin":6,"transitDaysMax":9,"firstSlabCents":9000,"additionalSlabCents":4000,"codAvailable":false}};
const COURIERS = ['Delhivery', 'Blue Dart', 'DTDC', 'Ekart', 'XpressBees', 'Shadowfax', 'Ecom Express', 'India Post'];

export class LogisticsPhase51798713058185 implements MigrationInterface {
    name = 'LogisticsPhase51798713058185'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TABLE "logistics_settings" ("id" smallint NOT NULL DEFAULT '1', "default_provider" character varying(40) NOT NULL DEFAULT 'MANUAL', "fallback_provider" character varying(40), "allow_fallback" boolean NOT NULL DEFAULT true, "delivery_buffer_days" smallint NOT NULL DEFAULT '0', "pickup_days" smallint array NOT NULL DEFAULT '{1,2,3,4,5,6}'::smallint[], "courier_delivery_days" smallint array NOT NULL DEFAULT '{1,2,3,4,5,6}'::smallint[], "rate_card" jsonb NOT NULL, "unserviceable_pincodes" text array NOT NULL DEFAULT '{}'::text[], "manual_couriers" text array NOT NULL DEFAULT '{}'::text[], "version" integer NOT NULL DEFAULT '1', "updated_by_admin_id" uuid, "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "chk_logistics_settings_buffer" CHECK ("delivery_buffer_days" BETWEEN 0 AND 30), CONSTRAINT "chk_logistics_settings_single_row" CHECK ("id" = 1), CONSTRAINT "PK_08146f415a9fa8e3247f0fd8fd5" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE TABLE "logistics_provider_accounts" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "provider_code" character varying(40) NOT NULL, "is_enabled" boolean NOT NULL DEFAULT false, "credentials_encrypted" text, "credentials_masked" jsonb NOT NULL DEFAULT '{}'::jsonb, "pickup_locations" jsonb NOT NULL DEFAULT '{}'::jsonb, "last_tested_at" TIMESTAMP WITH TIME ZONE, "last_test_ok" boolean, "last_test_message" character varying(500), "updated_by_admin_id" uuid, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "uq_logistics_provider_accounts_code" UNIQUE ("provider_code"), CONSTRAINT "PK_03ae2ab5765fab560fb4f369162" PRIMARY KEY ("id"))`);
        await queryRunner.query(`ALTER TABLE "order_shipments" ADD "estimated_dispatch_date" date`);
        await queryRunner.query(`ALTER TABLE "order_shipments" ADD "estimated_delivery_start" date`);
        await queryRunner.query(`ALTER TABLE "order_shipments" ADD "estimate_source" character varying(20)`);
        await queryRunner.query(`ALTER TABLE "order_shipments" ADD "estimate_provider" character varying(40)`);
        await queryRunner.query(`ALTER TABLE "order_shipments" ADD "estimate_calculated_at" TIMESTAMP WITH TIME ZONE`);
        await queryRunner.query(`ALTER TABLE "order_shipments" ADD "estimate_rule_ref" character varying(80)`);
        await queryRunner.query(`ALTER TABLE "order_shipments" ADD "logistics_mode" character varying(20) NOT NULL DEFAULT 'MANUAL'`);
        await queryRunner.query(`ALTER TABLE "order_shipments" ADD "logistics_provider" character varying(40)`);
        await queryRunner.query(`ALTER TABLE "order_shipments" ADD "awb_source" character varying(20)`);
        await queryRunner.query(`ALTER TABLE "order_shipments" ADD "awb_entered_by_admin_id" uuid`);
        await queryRunner.query(`ALTER TABLE "order_shipments" ADD "awb_entered_at" TIMESTAMP WITH TIME ZONE`);
        await queryRunner.query(`ALTER TABLE "pincode_serviceability_cache" ADD "rule_ref" character varying(80)`);
        await queryRunner.query(`ALTER TABLE "order_shipments" ADD CONSTRAINT "chk_order_shipments_estimate_source" CHECK ("estimate_source" IS NULL OR "estimate_source" IN ('INTERNAL_RULES', 'PROVIDER', 'FALLBACK'))`);
        await queryRunner.query(`ALTER TABLE "order_shipments" ADD CONSTRAINT "chk_order_shipments_awb_source" CHECK ("awb_source" IS NULL OR "awb_source" IN ('MANUAL_ENTRY', 'PROVIDER'))`);
        await queryRunner.query(
            `INSERT INTO "logistics_settings" ("id", "rate_card", "manual_couriers") VALUES (1, $1::jsonb, $2::text[])`,
            [JSON.stringify(RATE_CARD), COURIERS],
        );
        await queryRunner.query(`UPDATE "order_shipments" SET "awb_source" = 'MANUAL_ENTRY', "awb_entered_at" = COALESCE("dispatched_at", "updated_at"), "awb_entered_by_admin_id" = "dispatched_by_admin_id" WHERE "awb_number" IS NOT NULL`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "order_shipments" DROP CONSTRAINT "chk_order_shipments_awb_source"`);
        await queryRunner.query(`ALTER TABLE "order_shipments" DROP CONSTRAINT "chk_order_shipments_estimate_source"`);
        await queryRunner.query(`ALTER TABLE "pincode_serviceability_cache" DROP COLUMN "rule_ref"`);
        await queryRunner.query(`ALTER TABLE "order_shipments" DROP COLUMN "awb_entered_at"`);
        await queryRunner.query(`ALTER TABLE "order_shipments" DROP COLUMN "awb_entered_by_admin_id"`);
        await queryRunner.query(`ALTER TABLE "order_shipments" DROP COLUMN "awb_source"`);
        await queryRunner.query(`ALTER TABLE "order_shipments" DROP COLUMN "logistics_provider"`);
        await queryRunner.query(`ALTER TABLE "order_shipments" DROP COLUMN "logistics_mode"`);
        await queryRunner.query(`ALTER TABLE "order_shipments" DROP COLUMN "estimate_rule_ref"`);
        await queryRunner.query(`ALTER TABLE "order_shipments" DROP COLUMN "estimate_calculated_at"`);
        await queryRunner.query(`ALTER TABLE "order_shipments" DROP COLUMN "estimate_provider"`);
        await queryRunner.query(`ALTER TABLE "order_shipments" DROP COLUMN "estimate_source"`);
        await queryRunner.query(`ALTER TABLE "order_shipments" DROP COLUMN "estimated_delivery_start"`);
        await queryRunner.query(`ALTER TABLE "order_shipments" DROP COLUMN "estimated_dispatch_date"`);
        await queryRunner.query(`DROP TABLE "logistics_provider_accounts"`);
        await queryRunner.query(`DROP TABLE "logistics_settings"`);
    }
}
