import { MigrationInterface, QueryRunner } from "typeorm";

/**
 * Phase 8 (FR-RET-001, FR-PAY-008): returns, refunds, credit notes, COD. Additive, with two
 * controlled backfills (owner decisions 2027-01-01):
 *   1. every product: 7-day window, returnable and replaceable on, COD off. The previous
 *      return_policy_days and cod_allowed are kept in phase8_product_policy_before and restored by down().
 *   2. delivered parcels get delivered_at from their DELIVERED tracking event (else updated_at).
 */
export class ReturnsPhase81798807732265 implements MigrationInterface {
    name = 'ReturnsPhase81798807732265'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TABLE "credit_notes" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "credit_note_number" character varying(16) NOT NULL, "financial_year" character(5) NOT NULL, "note_date" TIMESTAMP WITH TIME ZONE NOT NULL, "status" character varying(12) NOT NULL DEFAULT 'ISSUED', "reason" character varying(30) NOT NULL DEFAULT 'SALES_RETURN', "invoice_id" uuid NOT NULL, "invoice_number" character varying(16) NOT NULL, "invoice_date" TIMESTAMP WITH TIME ZONE NOT NULL, "order_id" uuid NOT NULL, "order_number" character varying(32) NOT NULL, "order_date" TIMESTAMP WITH TIME ZONE NOT NULL, "return_request_id" uuid, "refund_id" uuid, "gst_registration_id" uuid NOT NULL, "seller" jsonb NOT NULL, "bill_to" jsonb NOT NULL, "ship_to" jsonb NOT NULL, "is_b2b" boolean NOT NULL DEFAULT false, "place_of_supply_code" character(2) NOT NULL, "intra_state" boolean NOT NULL, "taxable_cents" integer NOT NULL, "cgst_cents" integer NOT NULL DEFAULT '0', "sgst_cents" integer NOT NULL DEFAULT '0', "utgst_cents" integer NOT NULL DEFAULT '0', "igst_cents" integer NOT NULL DEFAULT '0', "cess_cents" integer NOT NULL DEFAULT '0', "total_cents" integer NOT NULL, "warnings" jsonb NOT NULL DEFAULT '[]'::jsonb, "irn_status" character varying(16) NOT NULL DEFAULT 'NOT_APPLICABLE', "irn" character(64), "irn_ack_no" character varying(20), "irn_ack_date" TIMESTAMP WITH TIME ZONE, "irn_signed_qr" text, "irn_entered_by_admin_id" uuid, "irn_entered_at" TIMESTAMP WITH TIME ZONE, "issued_by_admin_id" uuid, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "UQ_a7078fae5ed0ec6e160f4319331" UNIQUE ("credit_note_number"), CONSTRAINT "UQ_f4f64dc9ad43edf614d7f54785e" UNIQUE ("irn"), CONSTRAINT "chk_credit_notes_reason" CHECK ("reason" IN ('SALES_RETURN','POST_SALE_ADJUSTMENT')), CONSTRAINT "chk_credit_notes_irn_status" CHECK ("irn_status" IN ('NOT_APPLICABLE','PENDING','REGISTERED','CANCELLED')), CONSTRAINT "PK_4933888a20b5469e119ad74b9e9" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE INDEX "idx_credit_notes_date" ON "credit_notes" ("note_date") `);
        await queryRunner.query(`CREATE INDEX "idx_credit_notes_order" ON "credit_notes" ("order_id") `);
        await queryRunner.query(`CREATE INDEX "idx_credit_notes_invoice" ON "credit_notes" ("invoice_id") `);
        await queryRunner.query(`CREATE TABLE "credit_note_lines" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "credit_note_id" uuid NOT NULL, "line_no" smallint NOT NULL, "kind" character varying(10) NOT NULL, "invoice_line_id" uuid NOT NULL, "order_item_id" uuid, "description" character varying(300) NOT NULL, "sku" character varying(80), "hsn_code" character varying(8), "quantity" integer NOT NULL, "unit_price_cents" integer NOT NULL, "discount_cents" integer NOT NULL DEFAULT '0', "taxable_cents" integer NOT NULL, "rate_bps" integer NOT NULL, "cgst_cents" integer NOT NULL DEFAULT '0', "sgst_cents" integer NOT NULL DEFAULT '0', "utgst_cents" integer NOT NULL DEFAULT '0', "igst_cents" integer NOT NULL DEFAULT '0', "cess_cents" integer NOT NULL DEFAULT '0', "total_cents" integer NOT NULL, CONSTRAINT "PK_179cc6edb6a224ec408a8fc04a4" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE INDEX "idx_credit_note_lines_invoice_line" ON "credit_note_lines" ("invoice_line_id") `);
        await queryRunner.query(`CREATE UNIQUE INDEX "uq_credit_note_lines_no" ON "credit_note_lines" ("credit_note_id", "line_no") `);
        await queryRunner.query(`CREATE TABLE "return_requests" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "return_number" character varying(32) NOT NULL, "order_id" uuid NOT NULL, "shipment_id" uuid NOT NULL, "warehouse_id" uuid NOT NULL, "user_id" uuid, "status" character varying(24) NOT NULL DEFAULT 'REQUESTED', "resolution" character varying(10) NOT NULL, "reason" character varying(20) NOT NULL, "customer_note" character varying(1000), "requested_by" character varying(10) NOT NULL DEFAULT 'CUSTOMER', "requested_by_admin_id" uuid, "policy_override_note" character varying(500), "decided_by_admin_id" uuid, "decided_at" TIMESTAMP WITH TIME ZONE, "rejection_reason" character varying(500), "pickup_courier_name" character varying(100), "pickup_awb_number" character varying(120), "pickup_tracking_url" character varying(500), "pickup_scheduled_at" TIMESTAMP WITH TIME ZONE, "inspected_at" TIMESTAMP WITH TIME ZONE, "inspected_by_admin_id" uuid, "inspection_note" character varying(1000), "replacement_shipment_id" uuid, "refund_id" uuid, "admin_note" character varying(1000), "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "UQ_0c7f906f94dbc876fbd457164db" UNIQUE ("return_number"), CONSTRAINT "chk_return_requests_resolution" CHECK ("resolution" IN ('REFUND','REPLACE')), CONSTRAINT "chk_return_requests_status" CHECK ("status" IN ('REQUESTED','APPROVED','REJECTED','PICKUP_SCHEDULED','INSPECTED','REPLACEMENT_UNAVAILABLE','COMPLETED','CANCELLED')), CONSTRAINT "PK_38714de8942bd9bc3a450a06889" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE INDEX "idx_return_requests_warehouse" ON "return_requests" ("warehouse_id", "status") `);
        await queryRunner.query(`CREATE INDEX "idx_return_requests_status" ON "return_requests" ("status", "created_at") `);
        await queryRunner.query(`CREATE INDEX "idx_return_requests_order" ON "return_requests" ("order_id") `);
        await queryRunner.query(`CREATE TABLE "return_request_items" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "return_request_id" uuid NOT NULL, "order_item_id" uuid NOT NULL, "quantity" integer NOT NULL, "restocked_qty" integer NOT NULL DEFAULT '0', "damaged_qty" integer NOT NULL DEFAULT '0', "rejected_qty" integer NOT NULL DEFAULT '0', "refund_cents" integer NOT NULL DEFAULT '0', CONSTRAINT "chk_return_request_items_qty" CHECK ("quantity" > 0 AND "restocked_qty" >= 0 AND "damaged_qty" >= 0 AND "rejected_qty" >= 0 AND "restocked_qty" + "damaged_qty" + "rejected_qty" <= "quantity"), CONSTRAINT "PK_4772cac6bc616ee08a622d9b16b" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE INDEX "idx_return_request_items_order_item" ON "return_request_items" ("order_item_id") `);
        await queryRunner.query(`CREATE UNIQUE INDEX "uq_return_request_items_line" ON "return_request_items" ("return_request_id", "order_item_id") `);
        await queryRunner.query(`CREATE TABLE "refunds" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "refund_number" character varying(32) NOT NULL, "order_id" uuid NOT NULL, "return_request_id" uuid, "reason" character varying(30) NOT NULL, "amount_cents" integer NOT NULL, "method" character varying(16) NOT NULL, "status" character varying(24) NOT NULL, "gateway_payment_id" character varying(80), "gateway_refund_id" character varying(80), "bank_account_id" uuid, "bank_reference" character varying(40), "credit_note_id" uuid, "failure_reason" character varying(300), "created_by_admin_id" uuid, "sent_by_admin_id" uuid, "sent_at" TIMESTAMP WITH TIME ZONE, "processed_at" TIMESTAMP WITH TIME ZONE, "note" character varying(500), "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "UQ_fc141a23aa0c9ec7671d4b7ac15" UNIQUE ("refund_number"), CONSTRAINT "UQ_154d237a689b11c0d3be745a642" UNIQUE ("gateway_refund_id"), CONSTRAINT "chk_refunds_amount" CHECK ("amount_cents" > 0), CONSTRAINT "chk_refunds_reason" CHECK ("reason" IN ('RETURN','ORDER_CANCELLED','PAID_AFTER_CANCELLATION')), CONSTRAINT "chk_refunds_method" CHECK ("method" IN ('RAZORPAY','BANK_TRANSFER','SANDBOX')), CONSTRAINT "chk_refunds_status" CHECK ("status" IN ('AWAITING_BANK_DETAILS','READY','SENDING','PROCESSING','PROCESSED','FAILED','CANCELLED')), CONSTRAINT "PK_5106efb01eeda7e49a78b869738" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE INDEX "idx_refunds_status" ON "refunds" ("status", "created_at") `);
        await queryRunner.query(`CREATE INDEX "idx_refunds_order" ON "refunds" ("order_id") `);
        await queryRunner.query(`CREATE TABLE "customer_bank_accounts" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "user_id" uuid NOT NULL, "holder_name" character varying(160) NOT NULL, "account_number_enc" text NOT NULL, "account_last4" character(4) NOT NULL, "ifsc" character(11) NOT NULL, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_18ee07a0fbc773c690a679d2d1a" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE UNIQUE INDEX "uq_customer_bank_accounts_user" ON "customer_bank_accounts" ("user_id") `);
        await queryRunner.query(`ALTER TABLE "products" ADD "returnable" boolean NOT NULL DEFAULT true`);
        await queryRunner.query(`ALTER TABLE "products" ADD "replaceable" boolean NOT NULL DEFAULT true`);
        await queryRunner.query(`ALTER TABLE "order_shipments" ADD "delivered_at" TIMESTAMP WITH TIME ZONE`);
        await queryRunner.query(`ALTER TABLE "order_shipments" ADD "kind" character varying(12) NOT NULL DEFAULT 'ORDER'`);
        await queryRunner.query(`ALTER TABLE "order_shipments" ADD "return_request_id" uuid`);
        await queryRunner.query(`ALTER TABLE "order_items" ADD "replacement_of_item_id" uuid`);
        await queryRunner.query(`ALTER TABLE "orders" ADD "refunded_cents" integer NOT NULL DEFAULT '0'`);
        await queryRunner.query(`ALTER TABLE "orders" ADD "cod_collected_cents" integer`);
        await queryRunner.query(`ALTER TABLE "orders" ADD "cod_remittance_ref" character varying(80)`);
        await queryRunner.query(`ALTER TABLE "products" ALTER COLUMN "return_policy_days" SET DEFAULT '7'`);
        await queryRunner.query(`ALTER TABLE "products" ALTER COLUMN "cod_allowed" SET DEFAULT false`);
        await queryRunner.query(`ALTER TABLE "credit_notes" ADD CONSTRAINT "fk_credit_notes_invoice" FOREIGN KEY ("invoice_id") REFERENCES "invoices"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "credit_notes" ADD CONSTRAINT "fk_credit_notes_order" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "credit_note_lines" ADD CONSTRAINT "fk_credit_note_lines_note" FOREIGN KEY ("credit_note_id") REFERENCES "credit_notes"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "return_requests" ADD CONSTRAINT "fk_return_requests_order" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "return_requests" ADD CONSTRAINT "fk_return_requests_shipment" FOREIGN KEY ("shipment_id") REFERENCES "order_shipments"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "return_request_items" ADD CONSTRAINT "fk_return_request_items_request" FOREIGN KEY ("return_request_id") REFERENCES "return_requests"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "return_request_items" ADD CONSTRAINT "fk_return_request_items_order_item" FOREIGN KEY ("order_item_id") REFERENCES "order_items"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "refunds" ADD CONSTRAINT "fk_refunds_order" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "customer_bank_accounts" ADD CONSTRAINT "fk_customer_bank_accounts_user" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        // COD as a payment type. ADD VALUE keeps existing rows untouched (not used in this transaction).
        await queryRunner.query(`ALTER TYPE "public"."orders_payment_provider_enum" ADD VALUE IF NOT EXISTS 'COD'`);
        await queryRunner.query(`ALTER TABLE "orders" DROP CONSTRAINT "chk_orders_payment_confirmed_via"`);
        await queryRunner.query(`ALTER TABLE "orders" ADD CONSTRAINT "chk_orders_payment_confirmed_via" CHECK ("payment_confirmed_via" IS NULL OR "payment_confirmed_via" IN ('CLIENT_CALLBACK', 'WEBHOOK', 'COD_REMITTANCE'))`);

        // Backfill 1: product return/COD policy, previous values kept.
        await queryRunner.query(`CREATE TABLE "phase8_product_policy_before" ("product_id" uuid PRIMARY KEY, "return_policy_days" integer NOT NULL, "cod_allowed" boolean NOT NULL)`);
        await queryRunner.query(`INSERT INTO "phase8_product_policy_before" SELECT "id", "return_policy_days", "cod_allowed" FROM "products"`);
        await queryRunner.query(`UPDATE "products" SET "return_policy_days" = 7, "returnable" = true, "replaceable" = true, "cod_allowed" = false`);

        // Backfill 2: delivery time of parcels already delivered.
        await queryRunner.query(`UPDATE "order_shipments" s SET "delivered_at" = COALESCE(
            (SELECT MAX((e->>'at')::timestamptz) FROM jsonb_array_elements(s."tracking_events") e WHERE e->>'status' = 'DELIVERED'),
            s."updated_at")
          WHERE s."shipment_status" = 'DELIVERED' AND s."delivered_at" IS NULL`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        const [{ n }] = await queryRunner.query(`SELECT COUNT(*)::int AS n FROM "orders" WHERE "payment_provider" = 'COD'`);
        if (n > 0) throw new Error(`${n} COD order(s) exist: Phase 8 cannot be rolled back without losing them`);
        await queryRunner.query(`UPDATE "products" p SET "return_policy_days" = b."return_policy_days", "cod_allowed" = b."cod_allowed" FROM "phase8_product_policy_before" b WHERE b."product_id" = p."id"`);
        await queryRunner.query(`DROP TABLE "phase8_product_policy_before"`);
        await queryRunner.query(`UPDATE "orders" SET "payment_confirmed_via" = NULL WHERE "payment_confirmed_via" = 'COD_REMITTANCE'`);
        await queryRunner.query(`ALTER TABLE "orders" DROP CONSTRAINT "chk_orders_payment_confirmed_via"`);
        await queryRunner.query(`ALTER TABLE "orders" ADD CONSTRAINT "chk_orders_payment_confirmed_via" CHECK ("payment_confirmed_via" IS NULL OR "payment_confirmed_via" IN ('CLIENT_CALLBACK', 'WEBHOOK'))`);
        await queryRunner.query(`ALTER TYPE "public"."orders_payment_provider_enum" RENAME TO "orders_payment_provider_enum_old"`);
        await queryRunner.query(`CREATE TYPE "public"."orders_payment_provider_enum" AS ENUM('RAZORPAY')`);
        await queryRunner.query(`ALTER TABLE "orders" ALTER COLUMN "payment_provider" TYPE "public"."orders_payment_provider_enum" USING "payment_provider"::"text"::"public"."orders_payment_provider_enum"`);
        await queryRunner.query(`DROP TYPE "public"."orders_payment_provider_enum_old"`);
        await queryRunner.query(`ALTER TABLE "customer_bank_accounts" DROP CONSTRAINT "fk_customer_bank_accounts_user"`);
        await queryRunner.query(`ALTER TABLE "refunds" DROP CONSTRAINT "fk_refunds_order"`);
        await queryRunner.query(`ALTER TABLE "return_request_items" DROP CONSTRAINT "fk_return_request_items_order_item"`);
        await queryRunner.query(`ALTER TABLE "return_request_items" DROP CONSTRAINT "fk_return_request_items_request"`);
        await queryRunner.query(`ALTER TABLE "return_requests" DROP CONSTRAINT "fk_return_requests_shipment"`);
        await queryRunner.query(`ALTER TABLE "return_requests" DROP CONSTRAINT "fk_return_requests_order"`);
        await queryRunner.query(`ALTER TABLE "credit_note_lines" DROP CONSTRAINT "fk_credit_note_lines_note"`);
        await queryRunner.query(`ALTER TABLE "credit_notes" DROP CONSTRAINT "fk_credit_notes_order"`);
        await queryRunner.query(`ALTER TABLE "credit_notes" DROP CONSTRAINT "fk_credit_notes_invoice"`);
        await queryRunner.query(`ALTER TABLE "products" ALTER COLUMN "cod_allowed" SET DEFAULT true`);
        await queryRunner.query(`ALTER TABLE "products" ALTER COLUMN "return_policy_days" SET DEFAULT '30'`);
        await queryRunner.query(`ALTER TABLE "orders" DROP COLUMN "cod_remittance_ref"`);
        await queryRunner.query(`ALTER TABLE "orders" DROP COLUMN "cod_collected_cents"`);
        await queryRunner.query(`ALTER TABLE "orders" DROP COLUMN "refunded_cents"`);
        await queryRunner.query(`ALTER TABLE "order_items" DROP COLUMN "replacement_of_item_id"`);
        await queryRunner.query(`ALTER TABLE "order_shipments" DROP COLUMN "return_request_id"`);
        await queryRunner.query(`ALTER TABLE "order_shipments" DROP COLUMN "kind"`);
        await queryRunner.query(`ALTER TABLE "order_shipments" DROP COLUMN "delivered_at"`);
        await queryRunner.query(`ALTER TABLE "products" DROP COLUMN "replaceable"`);
        await queryRunner.query(`ALTER TABLE "products" DROP COLUMN "returnable"`);
        await queryRunner.query(`DROP INDEX "public"."uq_customer_bank_accounts_user"`);
        await queryRunner.query(`DROP TABLE "customer_bank_accounts"`);
        await queryRunner.query(`DROP INDEX "public"."idx_refunds_order"`);
        await queryRunner.query(`DROP INDEX "public"."idx_refunds_status"`);
        await queryRunner.query(`DROP TABLE "refunds"`);
        await queryRunner.query(`DROP INDEX "public"."uq_return_request_items_line"`);
        await queryRunner.query(`DROP INDEX "public"."idx_return_request_items_order_item"`);
        await queryRunner.query(`DROP TABLE "return_request_items"`);
        await queryRunner.query(`DROP INDEX "public"."idx_return_requests_order"`);
        await queryRunner.query(`DROP INDEX "public"."idx_return_requests_status"`);
        await queryRunner.query(`DROP INDEX "public"."idx_return_requests_warehouse"`);
        await queryRunner.query(`DROP TABLE "return_requests"`);
        await queryRunner.query(`DROP INDEX "public"."uq_credit_note_lines_no"`);
        await queryRunner.query(`DROP INDEX "public"."idx_credit_note_lines_invoice_line"`);
        await queryRunner.query(`DROP TABLE "credit_note_lines"`);
        await queryRunner.query(`DROP INDEX "public"."idx_credit_notes_invoice"`);
        await queryRunner.query(`DROP INDEX "public"."idx_credit_notes_order"`);
        await queryRunner.query(`DROP INDEX "public"."idx_credit_notes_date"`);
        await queryRunner.query(`DROP TABLE "credit_notes"`);
    }
}
