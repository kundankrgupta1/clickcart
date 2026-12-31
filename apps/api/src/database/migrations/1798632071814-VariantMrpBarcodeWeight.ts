import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Phase 1 SKU management (FR-SKU-002, FR-SKU-003). Additive; checked on 2026-12-30 that no
 * existing row breaks the new rules (no duplicate combinations, all prices > 0).
 *
 * - mrp_cents, barcode, weight_grams: per-SKU overrides, all optional (NULL = use the product's).
 * - uq_product_variants_combination: a product cannot have two SKUs with the same options.
 * - uq_product_variants_barcode: a barcode belongs to one SKU.
 * - checks: price > 0, MRP (when set) >= price, weight (when set) > 0.
 *
 * down() removes them; any per-SKU MRP, barcode or weight entered since is lost.
 */
export class VariantMrpBarcodeWeight1798632071814 implements MigrationInterface {
  name = 'VariantMrpBarcodeWeight1798632071814';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "product_variants" ADD "mrp_cents" integer`);
    await queryRunner.query(`ALTER TABLE "product_variants" ADD "barcode" character varying(64)`);
    await queryRunner.query(`ALTER TABLE "product_variants" ADD "weight_grams" integer`);
    await queryRunner.query(`CREATE UNIQUE INDEX "uq_product_variants_barcode" ON "product_variants" ("barcode") WHERE "barcode" IS NOT NULL`);
    await queryRunner.query(`CREATE UNIQUE INDEX "uq_product_variants_combination" ON "product_variants" ("product_id", "attributes") `);
    await queryRunner.query(`ALTER TABLE "product_variants" ADD CONSTRAINT "chk_product_variants_weight" CHECK ("weight_grams" IS NULL OR "weight_grams" > 0)`);
    await queryRunner.query(`ALTER TABLE "product_variants" ADD CONSTRAINT "chk_product_variants_mrp" CHECK ("mrp_cents" IS NULL OR "mrp_cents" >= "price_cents")`);
    await queryRunner.query(`ALTER TABLE "product_variants" ADD CONSTRAINT "chk_product_variants_price_positive" CHECK ("price_cents" > 0)`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "product_variants" DROP CONSTRAINT "chk_product_variants_price_positive"`);
    await queryRunner.query(`ALTER TABLE "product_variants" DROP CONSTRAINT "chk_product_variants_mrp"`);
    await queryRunner.query(`ALTER TABLE "product_variants" DROP CONSTRAINT "chk_product_variants_weight"`);
    await queryRunner.query(`DROP INDEX "public"."uq_product_variants_combination"`);
    await queryRunner.query(`DROP INDEX "public"."uq_product_variants_barcode"`);
    await queryRunner.query(`ALTER TABLE "product_variants" DROP COLUMN "weight_grams"`);
    await queryRunner.query(`ALTER TABLE "product_variants" DROP COLUMN "barcode"`);
    await queryRunner.query(`ALTER TABLE "product_variants" DROP COLUMN "mrp_cents"`);
  }
}
