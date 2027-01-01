import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Phase 7 invoices (FR-INVC-001). Additive only:
 * - invoices, invoice_lines: one GST tax invoice per dispatched parcel, stored exactly as issued;
 * - document_series: gap-free counters per series and financial year;
 * - orders.buyer_gstin / buyer_business_name: optional B2B details from checkout;
 * - business_settings: invoice prefix, jurisdiction, footer, e-invoicing switch, signature image.
 * Backfill (owner decision 2027-01-01): prefix KE, jurisdiction from the registered address city.
 * No invoice is created for parcels dispatched before this migration.
 */
export class InvoicesPhase71798797255176 implements MigrationInterface {
  name = 'InvoicesPhase71798797255176';

  public async up(q: QueryRunner): Promise<void> {
    await q.query(`CREATE TABLE "invoices" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "invoice_number" character varying(16) NOT NULL, "financial_year" character(5) NOT NULL, "invoice_date" TIMESTAMP WITH TIME ZONE NOT NULL, "status" character varying(12) NOT NULL DEFAULT 'ISSUED', "order_id" uuid NOT NULL, "shipment_id" uuid NOT NULL, "warehouse_id" uuid NOT NULL, "gst_registration_id" uuid NOT NULL, "seller" jsonb NOT NULL, "bill_to" jsonb NOT NULL, "ship_to" jsonb NOT NULL, "is_b2b" boolean NOT NULL DEFAULT false, "place_of_supply_code" character(2) NOT NULL, "intra_state" boolean NOT NULL, "reverse_charge" boolean NOT NULL DEFAULT false, "taxable_cents" integer NOT NULL, "cgst_cents" integer NOT NULL DEFAULT '0', "sgst_cents" integer NOT NULL DEFAULT '0', "utgst_cents" integer NOT NULL DEFAULT '0', "igst_cents" integer NOT NULL DEFAULT '0', "cess_cents" integer NOT NULL DEFAULT '0', "total_cents" integer NOT NULL, "warnings" jsonb NOT NULL DEFAULT '[]'::jsonb, "order_number" character varying(32) NOT NULL, "order_date" TIMESTAMP WITH TIME ZONE NOT NULL, "courier_name" character varying(100), "awb_number" character varying(120), "irn_status" character varying(16) NOT NULL DEFAULT 'NOT_APPLICABLE', "irn" character(64), "irn_ack_no" character varying(20), "irn_ack_date" TIMESTAMP WITH TIME ZONE, "irn_signed_qr" text, "irn_entered_by_admin_id" uuid, "irn_entered_at" TIMESTAMP WITH TIME ZONE, "issued_by_admin_id" uuid, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "UQ_d8f8d3788694e1b3f96c42c36fb" UNIQUE ("invoice_number"), CONSTRAINT "UQ_27a45b29d611d98978013a4ffc9" UNIQUE ("shipment_id"), CONSTRAINT "UQ_3a32f3d014787420db108b94033" UNIQUE ("irn"), CONSTRAINT "chk_invoices_status" CHECK ("status" IN ('ISSUED','CANCELLED')), CONSTRAINT "chk_invoices_irn_status" CHECK ("irn_status" IN ('NOT_APPLICABLE','PENDING','REGISTERED','CANCELLED')), CONSTRAINT "PK_668cef7c22a427fd822cc1be3ce" PRIMARY KEY ("id"))`);
    await q.query(`CREATE INDEX "idx_invoices_order" ON "invoices" ("order_id") `);
    await q.query(`CREATE INDEX "idx_invoices_date" ON "invoices" ("invoice_date") `);
    await q.query(`CREATE TABLE "invoice_lines" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "invoice_id" uuid NOT NULL, "line_no" smallint NOT NULL, "kind" character varying(10) NOT NULL, "order_item_id" uuid, "description" character varying(300) NOT NULL, "sku" character varying(80), "hsn_code" character varying(8), "quantity" integer NOT NULL, "unit_price_cents" integer NOT NULL, "discount_cents" integer NOT NULL DEFAULT '0', "taxable_cents" integer NOT NULL, "rate_bps" integer NOT NULL, "rate_basis" character varying(16) NOT NULL, "cgst_cents" integer NOT NULL DEFAULT '0', "sgst_cents" integer NOT NULL DEFAULT '0', "utgst_cents" integer NOT NULL DEFAULT '0', "igst_cents" integer NOT NULL DEFAULT '0', "cess_cents" integer NOT NULL DEFAULT '0', "total_cents" integer NOT NULL, CONSTRAINT "chk_invoice_lines_kind" CHECK ("kind" IN ('GOODS','SHIPPING')), CONSTRAINT "PK_3d18eb48142b916f581f0c21a65" PRIMARY KEY ("id"))`);
    await q.query(`CREATE UNIQUE INDEX "idx_invoice_lines_invoice" ON "invoice_lines" ("invoice_id", "line_no") `);
    await q.query(`CREATE TABLE "document_series" ("series" character varying(20) NOT NULL, "financial_year" character(5) NOT NULL, "last_number" integer NOT NULL DEFAULT '0', CONSTRAINT "PK_8b2a2ee5fe93e7e3d941d7dc180" PRIMARY KEY ("series", "financial_year"))`);
    await q.query(`ALTER TABLE "orders" ADD "buyer_gstin" character(15)`);
    await q.query(`ALTER TABLE "orders" ADD "buyer_business_name" character varying(200)`);
    await q.query(`ALTER TABLE "business_settings" ADD "invoice_prefix" character varying(6) NOT NULL DEFAULT 'INV'`);
    await q.query(`ALTER TABLE "business_settings" ADD "invoice_jurisdiction" character varying(80)`);
    await q.query(`ALTER TABLE "business_settings" ADD "invoice_footer" character varying(600)`);
    await q.query(`ALTER TABLE "business_settings" ADD "e_invoicing_enabled" boolean NOT NULL DEFAULT false`);
    await q.query(`ALTER TABLE "business_settings" ADD "invoice_signature" bytea`);
    await q.query(`ALTER TABLE "business_settings" ADD "invoice_signature_mime" character varying(20)`);
    await q.query(`ALTER TABLE "business_settings" ADD "invoice_signature_updated_at" TIMESTAMP WITH TIME ZONE`);
    await q.query(`ALTER TABLE "invoices" ADD CONSTRAINT "fk_invoices_order" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`);
    await q.query(`ALTER TABLE "invoices" ADD CONSTRAINT "fk_invoices_shipment" FOREIGN KEY ("shipment_id") REFERENCES "order_shipments"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`);
    await q.query(`ALTER TABLE "invoice_lines" ADD CONSTRAINT "fk_invoice_lines_invoice" FOREIGN KEY ("invoice_id") REFERENCES "invoices"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);

    // Owner decision 2027-01-01: KE/26-27/00001, Subject to Gopalganj jurisdiction.
    await q.query(`UPDATE "business_settings" SET "invoice_prefix" = 'KE' WHERE "id" = 1 AND "registered_at" IS NOT NULL`);
    await q.query(
      `UPDATE "business_settings" SET "invoice_jurisdiction" = "registered_address"->>'city'
        WHERE "id" = 1 AND "invoice_jurisdiction" IS NULL AND COALESCE("registered_address"->>'city', '') <> ''`,
    );
  }

  public async down(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE "invoice_lines" DROP CONSTRAINT "fk_invoice_lines_invoice"`);
    await q.query(`ALTER TABLE "invoices" DROP CONSTRAINT "fk_invoices_shipment"`);
    await q.query(`ALTER TABLE "invoices" DROP CONSTRAINT "fk_invoices_order"`);
    await q.query(`ALTER TABLE "business_settings" DROP COLUMN "invoice_signature_updated_at"`);
    await q.query(`ALTER TABLE "business_settings" DROP COLUMN "invoice_signature_mime"`);
    await q.query(`ALTER TABLE "business_settings" DROP COLUMN "invoice_signature"`);
    await q.query(`ALTER TABLE "business_settings" DROP COLUMN "e_invoicing_enabled"`);
    await q.query(`ALTER TABLE "business_settings" DROP COLUMN "invoice_footer"`);
    await q.query(`ALTER TABLE "business_settings" DROP COLUMN "invoice_jurisdiction"`);
    await q.query(`ALTER TABLE "business_settings" DROP COLUMN "invoice_prefix"`);
    await q.query(`ALTER TABLE "orders" DROP COLUMN "buyer_business_name"`);
    await q.query(`ALTER TABLE "orders" DROP COLUMN "buyer_gstin"`);
    await q.query(`DROP TABLE "document_series"`);
    await q.query(`DROP INDEX "public"."idx_invoice_lines_invoice"`);
    await q.query(`DROP TABLE "invoice_lines"`);
    await q.query(`DROP INDEX "public"."idx_invoices_date"`);
    await q.query(`DROP INDEX "public"."idx_invoices_order"`);
    await q.query(`DROP TABLE "invoices"`);
  }
}
