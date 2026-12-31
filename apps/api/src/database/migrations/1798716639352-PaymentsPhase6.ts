import { MigrationInterface, QueryRunner } from "typeorm";

/**
 * Phase 6 (FR-PAY-005/006, FR-ORD-004): PAYMENT_PENDING order status, payment confirmation
 * columns, payment_events (webhook idempotency and audit) and checkout_requests (Idempotency-Key).
 * Additive: the status enum is recreated with one new value and existing values kept.
 */
export class PaymentsPhase61798716639352 implements MigrationInterface {
    name = 'PaymentsPhase61798716639352'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TABLE "payment_events" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "provider" character varying(20) NOT NULL, "source" character varying(20) NOT NULL, "gateway_event_id" character varying(100) NOT NULL, "event_type" character varying(60) NOT NULL, "order_id" uuid, "gateway_order_id" character varying(80), "gateway_payment_id" character varying(80), "amount_cents" integer, "currency" character varying(3), "outcome" character varying(20) NOT NULL, "message" character varying(300), "payload_sha256" character(64), "received_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "chk_payment_events_outcome" CHECK ("outcome" IN ('APPLIED', 'DUPLICATE', 'NO_ORDER', 'AMOUNT_MISMATCH', 'LATE_PAYMENT', 'IGNORED')), CONSTRAINT "chk_payment_events_source" CHECK ("source" IN ('WEBHOOK', 'CLIENT_CALLBACK')), CONSTRAINT "PK_9f1d16fc78b33e676940a32e8b5" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE INDEX "idx_payment_events_received" ON "payment_events" ("received_at") `);
        await queryRunner.query(`CREATE INDEX "idx_payment_events_order" ON "payment_events" ("order_id") `);
        await queryRunner.query(`CREATE UNIQUE INDEX "uq_payment_events_gateway_event" ON "payment_events" ("provider", "gateway_event_id") `);
        await queryRunner.query(`CREATE TABLE "checkout_requests" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "scope" character varying(80) NOT NULL, "idempotency_key" character varying(100) NOT NULL, "request_sha256" character(64) NOT NULL, "order_id" uuid, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_1c675804a2f15d32152e5568335" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE UNIQUE INDEX "uq_checkout_requests_scope_key" ON "checkout_requests" ("scope", "idempotency_key") `);
        await queryRunner.query(`ALTER TABLE "orders" ADD "gateway_payment_id" character varying(80)`);
        await queryRunner.query(`ALTER TABLE "orders" ADD "paid_at" TIMESTAMP WITH TIME ZONE`);
        await queryRunner.query(`ALTER TABLE "orders" ADD "payment_confirmed_via" character varying(20)`);
        await queryRunner.query(`ALTER TABLE "orders" ADD "payment_issue" character varying(30)`);
        await queryRunner.query(`ALTER TYPE "public"."order_status_history_status_enum" RENAME TO "order_status_history_status_enum_old"`);
        await queryRunner.query(`CREATE TYPE "public"."order_status_history_status_enum" AS ENUM('PAYMENT_PENDING', 'ORDER_PLACED', 'PACKED', 'SHIPPED', 'OUT_FOR_DELIVERY', 'DELIVERED', 'CANCELLED')`);
        await queryRunner.query(`ALTER TABLE "order_status_history" ALTER COLUMN "status" TYPE "public"."order_status_history_status_enum" USING "status"::"text"::"public"."order_status_history_status_enum"`);
        await queryRunner.query(`DROP TYPE "public"."order_status_history_status_enum_old"`);
        await queryRunner.query(`ALTER TYPE "public"."orders_status_enum" RENAME TO "orders_status_enum_old"`);
        await queryRunner.query(`CREATE TYPE "public"."orders_status_enum" AS ENUM('PAYMENT_PENDING', 'ORDER_PLACED', 'PACKED', 'SHIPPED', 'OUT_FOR_DELIVERY', 'DELIVERED', 'CANCELLED')`);
        await queryRunner.query(`ALTER TABLE "orders" ALTER COLUMN "status" DROP DEFAULT`);
        await queryRunner.query(`ALTER TABLE "orders" ALTER COLUMN "status" TYPE "public"."orders_status_enum" USING "status"::"text"::"public"."orders_status_enum"`);
        await queryRunner.query(`ALTER TABLE "orders" ALTER COLUMN "status" SET DEFAULT 'PAYMENT_PENDING'`);
        await queryRunner.query(`DROP TYPE "public"."orders_status_enum_old"`);
        // Controlled backfill: an unpaid order that was waiting as ORDER_PLACED is now PAYMENT_PENDING.
        await queryRunner.query(`UPDATE "orders" SET "status" = 'PAYMENT_PENDING' WHERE "status" = 'ORDER_PLACED' AND "payment_status" IN ('PENDING', 'FAILED')`);
        // Paid orders: when they were paid is not known; leave paid_at empty rather than guess.
        await queryRunner.query(`ALTER TABLE "orders" ADD CONSTRAINT "chk_orders_payment_issue" CHECK ("payment_issue" IS NULL OR "payment_issue" IN ('PAID_AFTER_CANCELLATION', 'AMOUNT_MISMATCH'))`);
        await queryRunner.query(`ALTER TABLE "orders" ADD CONSTRAINT "chk_orders_payment_confirmed_via" CHECK ("payment_confirmed_via" IS NULL OR "payment_confirmed_via" IN ('CLIENT_CALLBACK', 'WEBHOOK'))`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "orders" DROP CONSTRAINT "chk_orders_payment_confirmed_via"`);
        await queryRunner.query(`ALTER TABLE "orders" DROP CONSTRAINT "chk_orders_payment_issue"`);
        await queryRunner.query(`UPDATE "orders" SET "status" = 'ORDER_PLACED' WHERE "status" = 'PAYMENT_PENDING'`);
        await queryRunner.query(`UPDATE "order_status_history" SET "status" = 'ORDER_PLACED' WHERE "status" = 'PAYMENT_PENDING'`);
        await queryRunner.query(`CREATE TYPE "public"."orders_status_enum_old" AS ENUM('ORDER_PLACED', 'PACKED', 'SHIPPED', 'OUT_FOR_DELIVERY', 'DELIVERED', 'CANCELLED')`);
        await queryRunner.query(`ALTER TABLE "orders" ALTER COLUMN "status" DROP DEFAULT`);
        await queryRunner.query(`ALTER TABLE "orders" ALTER COLUMN "status" TYPE "public"."orders_status_enum_old" USING "status"::"text"::"public"."orders_status_enum_old"`);
        await queryRunner.query(`ALTER TABLE "orders" ALTER COLUMN "status" SET DEFAULT 'ORDER_PLACED'`);
        await queryRunner.query(`DROP TYPE "public"."orders_status_enum"`);
        await queryRunner.query(`ALTER TYPE "public"."orders_status_enum_old" RENAME TO "orders_status_enum"`);
        await queryRunner.query(`CREATE TYPE "public"."order_status_history_status_enum_old" AS ENUM('ORDER_PLACED', 'PACKED', 'SHIPPED', 'OUT_FOR_DELIVERY', 'DELIVERED', 'CANCELLED')`);
        await queryRunner.query(`ALTER TABLE "order_status_history" ALTER COLUMN "status" TYPE "public"."order_status_history_status_enum_old" USING "status"::"text"::"public"."order_status_history_status_enum_old"`);
        await queryRunner.query(`DROP TYPE "public"."order_status_history_status_enum"`);
        await queryRunner.query(`ALTER TYPE "public"."order_status_history_status_enum_old" RENAME TO "order_status_history_status_enum"`);
        await queryRunner.query(`ALTER TABLE "orders" DROP COLUMN "payment_issue"`);
        await queryRunner.query(`ALTER TABLE "orders" DROP COLUMN "payment_confirmed_via"`);
        await queryRunner.query(`ALTER TABLE "orders" DROP COLUMN "paid_at"`);
        await queryRunner.query(`ALTER TABLE "orders" DROP COLUMN "gateway_payment_id"`);
        await queryRunner.query(`DROP INDEX "public"."uq_checkout_requests_scope_key"`);
        await queryRunner.query(`DROP TABLE "checkout_requests"`);
        await queryRunner.query(`DROP INDEX "public"."uq_payment_events_gateway_event"`);
        await queryRunner.query(`DROP INDEX "public"."idx_payment_events_order"`);
        await queryRunner.query(`DROP INDEX "public"."idx_payment_events_received"`);
        await queryRunner.query(`DROP TABLE "payment_events"`);
    }

}
