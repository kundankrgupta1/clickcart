import { MigrationInterface, QueryRunner } from "typeorm";

/**
 * Phase 3 (FR-PRC-001, FR-PRO-001, FR-TAX-001): GST registrations, HSN master, versioned tax rules with
 * audit, promotions and redemptions, plus pricing and tax snapshot columns on orders. Adds only;
 * no tax rates are seeded (master §18: verified official data only). Old order rows keep NULLs.
 */
export class PricingTaxPromotions1798698645779 implements MigrationInterface {
    name = 'PricingTaxPromotions1798698645779'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TYPE "public"."gst_registration_type" AS ENUM('REGULAR', 'COMPOSITION', 'CASUAL_TAXABLE', 'SEZ')`);
        await queryRunner.query(`CREATE TYPE "public"."gst_registration_status" AS ENUM('ACTIVE', 'SUSPENDED', 'CANCELLED')`);
        await queryRunner.query(`CREATE TABLE "gst_registrations" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "gstin" character(15) NOT NULL, "legal_name" character varying(200) NOT NULL, "trade_name" character varying(200), "pan" character(10) NOT NULL, "state_code" character(2) NOT NULL, "registered_address" text NOT NULL, "registration_type" "public"."gst_registration_type" NOT NULL DEFAULT 'REGULAR', "status" "public"."gst_registration_status" NOT NULL DEFAULT 'ACTIVE', "updated_by_admin_id" uuid, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "UQ_89fac81405b5d88e935c9c42b90" UNIQUE ("gstin"), CONSTRAINT "PK_6a9ac776a86bf611b847bf376fe" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE TYPE "public"."tax_classification" AS ENUM('TAXABLE', 'NIL_RATED', 'EXEMPT', 'NON_GST')`);
        await queryRunner.query(`CREATE TABLE "hsn_codes" ("code" character varying(8) NOT NULL, "description" character varying(500) NOT NULL, "is_active" boolean NOT NULL DEFAULT true, "classification" "public"."tax_classification" NOT NULL DEFAULT 'TAXABLE', "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_52170670b3321dbcc17666e2e1d" PRIMARY KEY ("code"))`);
        await queryRunner.query(`CREATE TYPE "public"."tax_threshold_basis" AS ENUM('UNIT_SELLING_PRICE', 'UNIT_TAXABLE_VALUE')`);
        await queryRunner.query(`CREATE TYPE "public"."tax_rule_status" AS ENUM('DRAFT', 'VERIFIED', 'RETIRED')`);
        await queryRunner.query(`CREATE TABLE "tax_rules" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "hsn_code" character varying(8) NOT NULL, "classification" "public"."tax_classification" NOT NULL DEFAULT 'TAXABLE', "rate_bps" integer NOT NULL DEFAULT '0', "cess_bps" integer NOT NULL DEFAULT '0', "min_value_exclusive_cents" integer, "max_value_inclusive_cents" integer, "threshold_basis" "public"."tax_threshold_basis" NOT NULL DEFAULT 'UNIT_SELLING_PRICE', "effective_from" date NOT NULL, "effective_to" date, "notification_ref" character varying(300), "priority" integer NOT NULL DEFAULT '100', "status" "public"."tax_rule_status" NOT NULL DEFAULT 'DRAFT', "verified_by_name" character varying(160), "verified_at" TIMESTAMP WITH TIME ZONE, "verified_by_admin_id" uuid, "notes" text, "created_by_admin_id" uuid, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_29b500604ee0ac9e162de1bfa6d" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE INDEX "idx_tax_rules_hsn" ON "tax_rules" ("hsn_code", "status") `);
        await queryRunner.query(`CREATE TABLE "tax_rule_audit" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "rule_id" uuid NOT NULL, "action" character varying(20) NOT NULL, "snapshot" jsonb NOT NULL, "admin_id" uuid, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_dda88e1a94d861339449d9e856a" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE INDEX "idx_tax_rule_audit_rule" ON "tax_rule_audit" ("rule_id", "created_at") `);
        await queryRunner.query(`CREATE TYPE "public"."promotion_kind" AS ENUM('AUTOMATIC', 'COUPON')`);
        await queryRunner.query(`CREATE TYPE "public"."promotion_benefit" AS ENUM('PERCENT', 'FIXED', 'FREE_SHIPPING')`);
        await queryRunner.query(`CREATE TYPE "public"."promotion_scope" AS ENUM('ALL', 'PRODUCTS', 'CATEGORIES', 'BRANDS')`);
        await queryRunner.query(`CREATE TYPE "public"."promotion_status" AS ENUM('DRAFT', 'ACTIVE', 'PAUSED')`);
        await queryRunner.query(`CREATE TABLE "promotions" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "name" character varying(120) NOT NULL, "label" character varying(200) NOT NULL, "kind" "public"."promotion_kind" NOT NULL, "code" character varying(40), "benefit" "public"."promotion_benefit" NOT NULL, "percent_bps" integer, "amount_cents" integer, "max_discount_cents" integer, "min_order_cents" integer, "applies_to" "public"."promotion_scope" NOT NULL DEFAULT 'ALL', "product_ids" uuid array NOT NULL DEFAULT '{}', "category_ids" uuid array NOT NULL DEFAULT '{}', "brands" text array NOT NULL DEFAULT '{}', "starts_at" TIMESTAMP WITH TIME ZONE, "ends_at" TIMESTAMP WITH TIME ZONE, "usage_limit" integer, "per_customer_limit" integer, "combinable_with_automatic" boolean NOT NULL DEFAULT false, "priority" integer NOT NULL DEFAULT '100', "status" "public"."promotion_status" NOT NULL DEFAULT 'DRAFT', "updated_by_admin_id" uuid, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_380cecbbe3ac11f0e5a7c452c34" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE TABLE "promotion_redemptions" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "promotion_id" uuid NOT NULL, "order_id" uuid NOT NULL, "user_id" uuid, "customer_email" character varying(255) NOT NULL, "discount_cents" integer NOT NULL, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "uq_promotion_redemptions_order" UNIQUE ("promotion_id", "order_id"), CONSTRAINT "PK_17e98da71097f78ff330df148f7" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE INDEX "idx_promotion_redemptions_customer" ON "promotion_redemptions" ("promotion_id", "customer_email") `);
        await queryRunner.query(`ALTER TABLE "warehouses" ADD "gst_registration_id" uuid`);
        await queryRunner.query(`ALTER TABLE "product_variants" ADD "hsn_code" character varying(8)`);
        await queryRunner.query(`ALTER TABLE "product_variants" ADD "hsn_override_reason" character varying(300)`);
        await queryRunner.query(`ALTER TABLE "products" ADD "hsn_code" character varying(8)`);
        await queryRunner.query(`ALTER TABLE "order_items" ADD "mrp_cents" integer`);
        await queryRunner.query(`ALTER TABLE "order_items" ADD "promotion_id" uuid`);
        await queryRunner.query(`ALTER TABLE "order_items" ADD "promotion_label" character varying(200)`);
        await queryRunner.query(`ALTER TABLE "order_items" ADD "coupon_discount_cents" integer NOT NULL DEFAULT '0'`);
        await queryRunner.query(`ALTER TABLE "order_items" ADD "tax_basis" character varying(20)`);
        await queryRunner.query(`ALTER TABLE "order_items" ADD "tax_basis_reason" character varying(40)`);
        await queryRunner.query(`ALTER TABLE "order_items" ADD "hsn_code" character varying(8)`);
        await queryRunner.query(`ALTER TABLE "order_items" ADD "tax_rule_id" uuid`);
        await queryRunner.query(`ALTER TABLE "order_items" ADD "tax_classification" character varying(12)`);
        await queryRunner.query(`ALTER TABLE "order_items" ADD "supplier_gstin" character(15)`);
        await queryRunner.query(`ALTER TABLE "order_items" ADD "supplier_state_code" character(2)`);
        await queryRunner.query(`ALTER TABLE "order_items" ADD "place_of_supply_code" character(2)`);
        await queryRunner.query(`ALTER TABLE "order_items" ADD "taxable_cents" integer`);
        await queryRunner.query(`ALTER TABLE "order_items" ADD "cgst_cents" integer`);
        await queryRunner.query(`ALTER TABLE "order_items" ADD "sgst_cents" integer`);
        await queryRunner.query(`ALTER TABLE "order_items" ADD "utgst_cents" integer`);
        await queryRunner.query(`ALTER TABLE "order_items" ADD "igst_cents" integer`);
        await queryRunner.query(`ALTER TABLE "order_items" ADD "cess_rate_bps" integer`);
        await queryRunner.query(`ALTER TABLE "order_items" ADD "cess_cents" integer`);
        await queryRunner.query(`ALTER TABLE "orders" ADD "coupon_code" character varying(40)`);
        await queryRunner.query(`ALTER TABLE "orders" ADD "shipping_discount_cents" integer NOT NULL DEFAULT '0'`);
        await queryRunner.query(`ALTER TABLE "orders" ADD "promotion_snapshot" jsonb NOT NULL DEFAULT '[]'::jsonb`);
        await queryRunner.query(`ALTER TABLE "tax_rules" ADD CONSTRAINT "FK_ec7653056c26cd53820143e57ca" FOREIGN KEY ("hsn_code") REFERENCES "hsn_codes"("code") ON DELETE RESTRICT ON UPDATE NO ACTION`);

        // ----- Hand-written: keys, checks and indexes the generator does not produce.
        await queryRunner.query(`ALTER TABLE "products" ADD CONSTRAINT "fk_products_hsn" FOREIGN KEY ("hsn_code") REFERENCES "hsn_codes"("code") ON DELETE RESTRICT`);
        await queryRunner.query(`ALTER TABLE "product_variants" ADD CONSTRAINT "fk_product_variants_hsn" FOREIGN KEY ("hsn_code") REFERENCES "hsn_codes"("code") ON DELETE RESTRICT`);
        await queryRunner.query(`ALTER TABLE "product_variants" ADD CONSTRAINT "chk_product_variants_hsn_reason" CHECK ("hsn_code" IS NULL OR length(trim(coalesce("hsn_override_reason", ''))) > 0)`);
        await queryRunner.query(`ALTER TABLE "warehouses" ADD CONSTRAINT "fk_warehouses_gst_registration" FOREIGN KEY ("gst_registration_id") REFERENCES "gst_registrations"("id") ON DELETE RESTRICT`);
        await queryRunner.query(`ALTER TABLE "hsn_codes" ADD CONSTRAINT "chk_hsn_codes_format" CHECK ("code" ~ '^([0-9]{4}|[0-9]{6}|[0-9]{8})$')`);
        await queryRunner.query(`ALTER TABLE "gst_registrations" ADD CONSTRAINT "chk_gst_registrations_state" CHECK (substring("gstin" from 1 for 2) = "state_code" AND substring("gstin" from 3 for 10) = "pan")`);
        await queryRunner.query(`ALTER TABLE "tax_rules" ADD CONSTRAINT "chk_tax_rules_rates" CHECK ("rate_bps" BETWEEN 0 AND 10000 AND "cess_bps" BETWEEN 0 AND 100000 AND ("classification" = 'TAXABLE' OR ("rate_bps" = 0 AND "cess_bps" = 0)))`);
        await queryRunner.query(`ALTER TABLE "tax_rules" ADD CONSTRAINT "chk_tax_rules_band" CHECK ("min_value_exclusive_cents" IS NULL OR "max_value_inclusive_cents" IS NULL OR "max_value_inclusive_cents" > "min_value_exclusive_cents")`);
        await queryRunner.query(`ALTER TABLE "tax_rules" ADD CONSTRAINT "chk_tax_rules_dates" CHECK ("effective_to" IS NULL OR "effective_to" >= "effective_from")`);
        await queryRunner.query(`ALTER TABLE "tax_rules" ADD CONSTRAINT "chk_tax_rules_verified" CHECK ("status" <> 'VERIFIED' OR ("verified_by_name" IS NOT NULL AND "notification_ref" IS NOT NULL AND "verified_at" IS NOT NULL))`);
        await queryRunner.query(`ALTER TABLE "tax_rule_audit" ADD CONSTRAINT "fk_tax_rule_audit_rule" FOREIGN KEY ("rule_id") REFERENCES "tax_rules"("id") ON DELETE NO ACTION DEFERRABLE INITIALLY DEFERRED`);
        await queryRunner.query(`CREATE UNIQUE INDEX "uq_promotions_code" ON "promotions" ("code") WHERE "code" IS NOT NULL`);
        await queryRunner.query(`ALTER TABLE "promotions" ADD CONSTRAINT "chk_promotions_shape" CHECK (("kind" = 'COUPON') = ("code" IS NOT NULL) AND ("benefit" <> 'PERCENT' OR "percent_bps" BETWEEN 1 AND 9000) AND ("benefit" <> 'FIXED' OR "amount_cents" > 0) AND coalesce("max_discount_cents", 1) > 0 AND coalesce("min_order_cents", 0) >= 0 AND coalesce("usage_limit", 1) > 0 AND coalesce("per_customer_limit", 1) > 0 AND ("ends_at" IS NULL OR "starts_at" IS NULL OR "ends_at" > "starts_at"))`);
        await queryRunner.query(`ALTER TABLE "promotion_redemptions" ADD CONSTRAINT "fk_promotion_redemptions_promotion" FOREIGN KEY ("promotion_id") REFERENCES "promotions"("id") ON DELETE RESTRICT`);
        await queryRunner.query(`ALTER TABLE "promotion_redemptions" ADD CONSTRAINT "fk_promotion_redemptions_order" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE CASCADE`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "promotion_redemptions" DROP CONSTRAINT "fk_promotion_redemptions_order"`);
        await queryRunner.query(`ALTER TABLE "promotion_redemptions" DROP CONSTRAINT "fk_promotion_redemptions_promotion"`);
        await queryRunner.query(`DROP INDEX "public"."uq_promotions_code"`);
        await queryRunner.query(`ALTER TABLE "tax_rule_audit" DROP CONSTRAINT "fk_tax_rule_audit_rule"`);
        await queryRunner.query(`ALTER TABLE "warehouses" DROP CONSTRAINT "fk_warehouses_gst_registration"`);
        await queryRunner.query(`ALTER TABLE "product_variants" DROP CONSTRAINT "chk_product_variants_hsn_reason"`);
        await queryRunner.query(`ALTER TABLE "product_variants" DROP CONSTRAINT "fk_product_variants_hsn"`);
        await queryRunner.query(`ALTER TABLE "products" DROP CONSTRAINT "fk_products_hsn"`);
        await queryRunner.query(`ALTER TABLE "tax_rules" DROP CONSTRAINT "FK_ec7653056c26cd53820143e57ca"`);
        await queryRunner.query(`ALTER TABLE "orders" DROP COLUMN "promotion_snapshot"`);
        await queryRunner.query(`ALTER TABLE "orders" DROP COLUMN "shipping_discount_cents"`);
        await queryRunner.query(`ALTER TABLE "orders" DROP COLUMN "coupon_code"`);
        await queryRunner.query(`ALTER TABLE "order_items" DROP COLUMN "cess_cents"`);
        await queryRunner.query(`ALTER TABLE "order_items" DROP COLUMN "cess_rate_bps"`);
        await queryRunner.query(`ALTER TABLE "order_items" DROP COLUMN "igst_cents"`);
        await queryRunner.query(`ALTER TABLE "order_items" DROP COLUMN "utgst_cents"`);
        await queryRunner.query(`ALTER TABLE "order_items" DROP COLUMN "sgst_cents"`);
        await queryRunner.query(`ALTER TABLE "order_items" DROP COLUMN "cgst_cents"`);
        await queryRunner.query(`ALTER TABLE "order_items" DROP COLUMN "taxable_cents"`);
        await queryRunner.query(`ALTER TABLE "order_items" DROP COLUMN "place_of_supply_code"`);
        await queryRunner.query(`ALTER TABLE "order_items" DROP COLUMN "supplier_state_code"`);
        await queryRunner.query(`ALTER TABLE "order_items" DROP COLUMN "supplier_gstin"`);
        await queryRunner.query(`ALTER TABLE "order_items" DROP COLUMN "tax_classification"`);
        await queryRunner.query(`ALTER TABLE "order_items" DROP COLUMN "tax_rule_id"`);
        await queryRunner.query(`ALTER TABLE "order_items" DROP COLUMN "hsn_code"`);
        await queryRunner.query(`ALTER TABLE "order_items" DROP COLUMN "tax_basis_reason"`);
        await queryRunner.query(`ALTER TABLE "order_items" DROP COLUMN "tax_basis"`);
        await queryRunner.query(`ALTER TABLE "order_items" DROP COLUMN "coupon_discount_cents"`);
        await queryRunner.query(`ALTER TABLE "order_items" DROP COLUMN "promotion_label"`);
        await queryRunner.query(`ALTER TABLE "order_items" DROP COLUMN "promotion_id"`);
        await queryRunner.query(`ALTER TABLE "order_items" DROP COLUMN "mrp_cents"`);
        await queryRunner.query(`ALTER TABLE "products" DROP COLUMN "hsn_code"`);
        await queryRunner.query(`ALTER TABLE "product_variants" DROP COLUMN "hsn_override_reason"`);
        await queryRunner.query(`ALTER TABLE "product_variants" DROP COLUMN "hsn_code"`);
        await queryRunner.query(`ALTER TABLE "warehouses" DROP COLUMN "gst_registration_id"`);
        await queryRunner.query(`DROP INDEX "public"."idx_promotion_redemptions_customer"`);
        await queryRunner.query(`DROP TABLE "promotion_redemptions"`);
        await queryRunner.query(`DROP TABLE "promotions"`);
        await queryRunner.query(`DROP TYPE "public"."promotion_status"`);
        await queryRunner.query(`DROP TYPE "public"."promotion_scope"`);
        await queryRunner.query(`DROP TYPE "public"."promotion_benefit"`);
        await queryRunner.query(`DROP TYPE "public"."promotion_kind"`);
        await queryRunner.query(`DROP INDEX "public"."idx_tax_rule_audit_rule"`);
        await queryRunner.query(`DROP TABLE "tax_rule_audit"`);
        await queryRunner.query(`DROP INDEX "public"."idx_tax_rules_hsn"`);
        await queryRunner.query(`DROP TABLE "tax_rules"`);
        await queryRunner.query(`DROP TYPE "public"."tax_rule_status"`);
        await queryRunner.query(`DROP TYPE "public"."tax_threshold_basis"`);
        await queryRunner.query(`DROP TABLE "hsn_codes"`);
        await queryRunner.query(`DROP TYPE "public"."tax_classification"`);
        await queryRunner.query(`DROP TABLE "gst_registrations"`);
        await queryRunner.query(`DROP TYPE "public"."gst_registration_status"`);
        await queryRunner.query(`DROP TYPE "public"."gst_registration_type"`);
    }

}
