import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * GST-inclusive pricing (owner decision B2, 2026-12-30). Additive only.
 *
 * orders.prices_include_tax: false for existing orders, which had GST added on top, so their
 * stored totals keep their original meaning; checkout sets true from now on.
 * orders.discount_cents, order_items.discount_cents / tax_cents / tax_rate_bps: per-line snapshot
 * of discount and of the GST included in what the customer paid (needed for invoices and refunds).
 *
 * down() drops the five columns; the GST breakdown of orders placed after this migration is lost.
 */
export class GstInclusiveOrderSnapshot1798631748853 implements MigrationInterface {
  name = 'GstInclusiveOrderSnapshot1798631748853';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "order_items" ADD "discount_cents" integer NOT NULL DEFAULT '0'`);
    await queryRunner.query(`ALTER TABLE "order_items" ADD "tax_cents" integer NOT NULL DEFAULT '0'`);
    await queryRunner.query(`ALTER TABLE "order_items" ADD "tax_rate_bps" integer`);
    await queryRunner.query(`ALTER TABLE "orders" ADD "discount_cents" integer NOT NULL DEFAULT '0'`);
    await queryRunner.query(`ALTER TABLE "orders" ADD "prices_include_tax" boolean NOT NULL DEFAULT false`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "orders" DROP COLUMN "prices_include_tax"`);
    await queryRunner.query(`ALTER TABLE "orders" DROP COLUMN "discount_cents"`);
    await queryRunner.query(`ALTER TABLE "order_items" DROP COLUMN "tax_rate_bps"`);
    await queryRunner.query(`ALTER TABLE "order_items" DROP COLUMN "tax_cents"`);
    await queryRunner.query(`ALTER TABLE "order_items" DROP COLUMN "discount_cents"`);
  }
}
