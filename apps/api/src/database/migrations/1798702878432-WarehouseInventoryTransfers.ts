import { MigrationInterface, QueryRunner } from "typeorm";

/**
 * Phase 4: warehouse calendar and GST state code, damaged / quarantined / in-transit stock,
 * per-bucket movement ledger, idempotent stock operations, inter-warehouse transfers.
 * Additive only. New inventory change types are added in place (Postgres cannot drop enum
 * values, so down() rebuilds the old type and fails if any movement already uses a new one).
 */
export class WarehouseInventoryTransfers1798702878432 implements MigrationInterface {
    name = 'WarehouseInventoryTransfers1798702878432'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TABLE "warehouse_holidays" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "warehouse_id" uuid NOT NULL, "date" date NOT NULL, "reason" character varying(120) NOT NULL, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_35030788dca1e623f76332364f8" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE UNIQUE INDEX "uq_warehouse_holidays_day" ON "warehouse_holidays" ("warehouse_id", "date") `);
        await queryRunner.query(`CREATE TYPE "public"."stock_transfer_status" AS ENUM('REQUESTED', 'APPROVED', 'REJECTED', 'CANCELLED', 'IN_TRANSIT', 'PARTIALLY_RECEIVED', 'RECEIVED', 'CLOSED')`);
        await queryRunner.query(`CREATE TYPE "public"."transfer_tax_treatment" AS ENUM('SAME_REGISTRATION', 'DISTINCT_REGISTRATIONS', 'NOT_DETERMINED')`);
        await queryRunner.query(`CREATE TYPE "public"."transfer_document_type" AS ENUM('DELIVERY_CHALLAN', 'TAX_INVOICE')`);
        await queryRunner.query(`CREATE TABLE "stock_transfers" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "transfer_number" character varying(24) NOT NULL, "source_warehouse_id" uuid NOT NULL, "destination_warehouse_id" uuid NOT NULL, "status" "public"."stock_transfer_status" NOT NULL DEFAULT 'REQUESTED', "reason" character varying(500), "tax_treatment" "public"."transfer_tax_treatment", "source_gst_registration_id" uuid, "destination_gst_registration_id" uuid, "document_type" "public"."transfer_document_type", "document_number" character varying(40), "eway_bill_number" character varying(20), "tax_acknowledged_by" character varying(160), "carrier_name" character varying(120), "carrier_reference" character varying(60), "declared_value_cents" bigint, "has_discrepancy" boolean NOT NULL DEFAULT false, "requested_by_admin_id" uuid, "approved_by_admin_id" uuid, "approved_at" TIMESTAMP WITH TIME ZONE, "dispatched_at" TIMESTAMP WITH TIME ZONE, "received_at" TIMESTAMP WITH TIME ZONE, "closed_at" TIMESTAMP WITH TIME ZONE, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "UQ_e6943db71fc295dca9bbe16b85c" UNIQUE ("transfer_number"), CONSTRAINT "chk_stock_transfers_distinct" CHECK ("source_warehouse_id" <> "destination_warehouse_id"), CONSTRAINT "PK_ef738a3a4a578c7f1802c1bb50a" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE INDEX "idx_stock_transfers_status" ON "stock_transfers" ("status") `);
        await queryRunner.query(`CREATE TABLE "stock_transfer_items" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "transfer_id" uuid NOT NULL, "variant_id" uuid NOT NULL, "requested_qty" integer NOT NULL, "dispatched_qty" integer NOT NULL DEFAULT '0', "received_qty" integer NOT NULL DEFAULT '0', "damaged_qty" integer NOT NULL DEFAULT '0', "short_qty" integer NOT NULL DEFAULT '0', "unit_value_cents" integer, CONSTRAINT "chk_stock_transfer_items_qty" CHECK ("requested_qty" > 0 AND "dispatched_qty" >= 0 AND "dispatched_qty" <= "requested_qty" AND "received_qty" >= 0 AND "damaged_qty" >= 0 AND "short_qty" >= 0 AND "received_qty" + "damaged_qty" + "short_qty" <= "dispatched_qty"), CONSTRAINT "PK_8acee6121ab8a5135dc84495588" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE UNIQUE INDEX "uq_stock_transfer_items_variant" ON "stock_transfer_items" ("transfer_id", "variant_id") `);
        await queryRunner.query(`CREATE TABLE "stock_transfer_events" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "transfer_id" uuid NOT NULL, "event" character varying(40) NOT NULL, "actor_admin_id" uuid, "actor_name" character varying(160), "note" character varying(500), "details" jsonb, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_c5490ec74961fb1ac9085538124" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE INDEX "idx_stock_transfer_events_transfer" ON "stock_transfer_events" ("transfer_id", "created_at") `);
        await queryRunner.query(`CREATE TABLE "stock_operations" ("idempotency_key" character varying(120) NOT NULL, "operation" character varying(60) NOT NULL, "request_hash" character(64) NOT NULL, "result" jsonb, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_fe2fa1e347b898e35359a814276" PRIMARY KEY ("idempotency_key"))`);
        await queryRunner.query(`ALTER TABLE "warehouse_inventory" ADD "damaged_qty" integer NOT NULL DEFAULT '0'`);
        await queryRunner.query(`ALTER TABLE "warehouse_inventory" ADD "quarantined_qty" integer NOT NULL DEFAULT '0'`);
        await queryRunner.query(`ALTER TABLE "warehouse_inventory" ADD "in_transit_qty" integer NOT NULL DEFAULT '0'`);
        await queryRunner.query(`ALTER TABLE "warehouses" ADD "state_code" character(2)`);
        await queryRunner.query(`ALTER TABLE "warehouses" ADD "opens_at" TIME NOT NULL DEFAULT '09:00'`);
        await queryRunner.query(`ALTER TABLE "warehouses" ADD "closes_at" TIME NOT NULL DEFAULT '19:00'`);
        await queryRunner.query(`ALTER TABLE "warehouses" ADD "working_days" smallint array NOT NULL DEFAULT '{1,2,3,4,5,6}'`);
        await queryRunner.query(`ALTER TABLE "warehouses" ADD "order_cutoff" TIME NOT NULL DEFAULT '14:00'`);
        await queryRunner.query(`ALTER TABLE "warehouses" ADD "prep_days" smallint NOT NULL DEFAULT '1'`);
        await queryRunner.query(`ALTER TABLE "warehouses" ADD "daily_capacity" integer`);
        await queryRunner.query(`ALTER TABLE "warehouses" ADD "logistics_providers" text array NOT NULL DEFAULT '{}'`);
        await queryRunner.query(`ALTER TABLE "inventory_logs" ADD "reserved_delta" integer NOT NULL DEFAULT '0'`);
        await queryRunner.query(`ALTER TABLE "inventory_logs" ADD "damaged_delta" integer NOT NULL DEFAULT '0'`);
        await queryRunner.query(`ALTER TABLE "inventory_logs" ADD "quarantined_delta" integer NOT NULL DEFAULT '0'`);
        await queryRunner.query(`ALTER TABLE "inventory_logs" ADD "in_transit_delta" integer NOT NULL DEFAULT '0'`);
        await queryRunner.query(`ALTER TABLE "inventory_logs" ADD "reference_type" character varying(30)`);
        await queryRunner.query(`ALTER TABLE "inventory_logs" ADD "reference_id" character varying(120)`);
        await queryRunner.query(`ALTER TYPE "public"."inventory_logs_change_type_enum" ADD VALUE IF NOT EXISTS 'OPENING_BALANCE'`);
        await queryRunner.query(`ALTER TYPE "public"."inventory_logs_change_type_enum" ADD VALUE IF NOT EXISTS 'MARKED_DAMAGED'`);
        await queryRunner.query(`ALTER TYPE "public"."inventory_logs_change_type_enum" ADD VALUE IF NOT EXISTS 'QUARANTINED'`);
        await queryRunner.query(`ALTER TYPE "public"."inventory_logs_change_type_enum" ADD VALUE IF NOT EXISTS 'QUARANTINE_RELEASED'`);
        await queryRunner.query(`ALTER TYPE "public"."inventory_logs_change_type_enum" ADD VALUE IF NOT EXISTS 'WRITTEN_OFF'`);
        await queryRunner.query(`ALTER TYPE "public"."inventory_logs_change_type_enum" ADD VALUE IF NOT EXISTS 'RETURN_RECEIVED'`);
        await queryRunner.query(`ALTER TYPE "public"."inventory_logs_change_type_enum" ADD VALUE IF NOT EXISTS 'TRANSFER_RESERVED'`);
        await queryRunner.query(`ALTER TYPE "public"."inventory_logs_change_type_enum" ADD VALUE IF NOT EXISTS 'TRANSFER_RELEASED'`);
        await queryRunner.query(`ALTER TYPE "public"."inventory_logs_change_type_enum" ADD VALUE IF NOT EXISTS 'TRANSFER_OUT'`);
        await queryRunner.query(`ALTER TYPE "public"."inventory_logs_change_type_enum" ADD VALUE IF NOT EXISTS 'TRANSFER_IN'`);
        await queryRunner.query(`ALTER TYPE "public"."inventory_logs_change_type_enum" ADD VALUE IF NOT EXISTS 'TRANSFER_DISCREPANCY'`);
        await queryRunner.query(`ALTER TABLE "warehouse_inventory" ADD CONSTRAINT "chk_warehouse_inventory_buckets" CHECK ("damaged_qty" >= 0 AND "quarantined_qty" >= 0 AND "in_transit_qty" >= 0)`);
        await queryRunner.query(`ALTER TABLE "warehouse_holidays" ADD CONSTRAINT "fk_warehouse_holidays_warehouse" FOREIGN KEY ("warehouse_id") REFERENCES "warehouses"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "stock_transfers" ADD CONSTRAINT "fk_stock_transfers_source" FOREIGN KEY ("source_warehouse_id") REFERENCES "warehouses"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "stock_transfers" ADD CONSTRAINT "fk_stock_transfers_destination" FOREIGN KEY ("destination_warehouse_id") REFERENCES "warehouses"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "stock_transfers" ADD CONSTRAINT "fk_stock_transfers_source_gst" FOREIGN KEY ("source_gst_registration_id") REFERENCES "gst_registrations"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "stock_transfers" ADD CONSTRAINT "fk_stock_transfers_destination_gst" FOREIGN KEY ("destination_gst_registration_id") REFERENCES "gst_registrations"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "stock_transfers" ADD CONSTRAINT "fk_stock_transfers_requested_by" FOREIGN KEY ("requested_by_admin_id") REFERENCES "admins"("id") ON DELETE SET NULL ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "stock_transfers" ADD CONSTRAINT "fk_stock_transfers_approved_by" FOREIGN KEY ("approved_by_admin_id") REFERENCES "admins"("id") ON DELETE SET NULL ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "stock_transfer_items" ADD CONSTRAINT "fk_stock_transfer_items_transfer" FOREIGN KEY ("transfer_id") REFERENCES "stock_transfers"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "stock_transfer_items" ADD CONSTRAINT "fk_stock_transfer_items_variant" FOREIGN KEY ("variant_id") REFERENCES "product_variants"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "stock_transfer_events" ADD CONSTRAINT "fk_stock_transfer_events_transfer" FOREIGN KEY ("transfer_id") REFERENCES "stock_transfers"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "stock_transfer_events" ADD CONSTRAINT "fk_stock_transfer_events_actor" FOREIGN KEY ("actor_admin_id") REFERENCES "admins"("id") ON DELETE SET NULL ON UPDATE NO ACTION`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "stock_transfer_events" DROP CONSTRAINT "fk_stock_transfer_events_actor"`);
        await queryRunner.query(`ALTER TABLE "stock_transfer_events" DROP CONSTRAINT "fk_stock_transfer_events_transfer"`);
        await queryRunner.query(`ALTER TABLE "stock_transfer_items" DROP CONSTRAINT "fk_stock_transfer_items_variant"`);
        await queryRunner.query(`ALTER TABLE "stock_transfer_items" DROP CONSTRAINT "fk_stock_transfer_items_transfer"`);
        await queryRunner.query(`ALTER TABLE "stock_transfers" DROP CONSTRAINT "fk_stock_transfers_approved_by"`);
        await queryRunner.query(`ALTER TABLE "stock_transfers" DROP CONSTRAINT "fk_stock_transfers_requested_by"`);
        await queryRunner.query(`ALTER TABLE "stock_transfers" DROP CONSTRAINT "fk_stock_transfers_destination_gst"`);
        await queryRunner.query(`ALTER TABLE "stock_transfers" DROP CONSTRAINT "fk_stock_transfers_source_gst"`);
        await queryRunner.query(`ALTER TABLE "stock_transfers" DROP CONSTRAINT "fk_stock_transfers_destination"`);
        await queryRunner.query(`ALTER TABLE "stock_transfers" DROP CONSTRAINT "fk_stock_transfers_source"`);
        await queryRunner.query(`ALTER TABLE "warehouse_holidays" DROP CONSTRAINT "fk_warehouse_holidays_warehouse"`);
        await queryRunner.query(`ALTER TABLE "warehouse_inventory" DROP CONSTRAINT "chk_warehouse_inventory_buckets"`);
        await queryRunner.query(`CREATE TYPE "public"."inventory_logs_change_type_enum_old" AS ENUM('INITIAL_STOCK', 'MANUAL_ADJUSTMENT', 'ORDER_CANCELLED', 'ORDER_FULFILLED', 'ORDER_RESERVED', 'RESTOCK')`);
        await queryRunner.query(`ALTER TABLE "inventory_logs" ALTER COLUMN "change_type" TYPE "public"."inventory_logs_change_type_enum_old" USING "change_type"::"text"::"public"."inventory_logs_change_type_enum_old"`);
        await queryRunner.query(`DROP TYPE "public"."inventory_logs_change_type_enum"`);
        await queryRunner.query(`ALTER TYPE "public"."inventory_logs_change_type_enum_old" RENAME TO "inventory_logs_change_type_enum"`);
        await queryRunner.query(`ALTER TABLE "inventory_logs" DROP COLUMN "reference_id"`);
        await queryRunner.query(`ALTER TABLE "inventory_logs" DROP COLUMN "reference_type"`);
        await queryRunner.query(`ALTER TABLE "inventory_logs" DROP COLUMN "in_transit_delta"`);
        await queryRunner.query(`ALTER TABLE "inventory_logs" DROP COLUMN "quarantined_delta"`);
        await queryRunner.query(`ALTER TABLE "inventory_logs" DROP COLUMN "damaged_delta"`);
        await queryRunner.query(`ALTER TABLE "inventory_logs" DROP COLUMN "reserved_delta"`);
        await queryRunner.query(`ALTER TABLE "warehouses" DROP COLUMN "logistics_providers"`);
        await queryRunner.query(`ALTER TABLE "warehouses" DROP COLUMN "daily_capacity"`);
        await queryRunner.query(`ALTER TABLE "warehouses" DROP COLUMN "prep_days"`);
        await queryRunner.query(`ALTER TABLE "warehouses" DROP COLUMN "order_cutoff"`);
        await queryRunner.query(`ALTER TABLE "warehouses" DROP COLUMN "working_days"`);
        await queryRunner.query(`ALTER TABLE "warehouses" DROP COLUMN "closes_at"`);
        await queryRunner.query(`ALTER TABLE "warehouses" DROP COLUMN "opens_at"`);
        await queryRunner.query(`ALTER TABLE "warehouses" DROP COLUMN "state_code"`);
        await queryRunner.query(`ALTER TABLE "warehouse_inventory" DROP COLUMN "in_transit_qty"`);
        await queryRunner.query(`ALTER TABLE "warehouse_inventory" DROP COLUMN "quarantined_qty"`);
        await queryRunner.query(`ALTER TABLE "warehouse_inventory" DROP COLUMN "damaged_qty"`);
        await queryRunner.query(`DROP TABLE "stock_operations"`);
        await queryRunner.query(`DROP INDEX "public"."idx_stock_transfer_events_transfer"`);
        await queryRunner.query(`DROP TABLE "stock_transfer_events"`);
        await queryRunner.query(`DROP INDEX "public"."uq_stock_transfer_items_variant"`);
        await queryRunner.query(`DROP TABLE "stock_transfer_items"`);
        await queryRunner.query(`DROP INDEX "public"."idx_stock_transfers_status"`);
        await queryRunner.query(`DROP TABLE "stock_transfers"`);
        await queryRunner.query(`DROP TYPE "public"."transfer_document_type"`);
        await queryRunner.query(`DROP TYPE "public"."transfer_tax_treatment"`);
        await queryRunner.query(`DROP TYPE "public"."stock_transfer_status"`);
        await queryRunner.query(`DROP INDEX "public"."uq_warehouse_holidays_day"`);
        await queryRunner.query(`DROP TABLE "warehouse_holidays"`);
    }

}
