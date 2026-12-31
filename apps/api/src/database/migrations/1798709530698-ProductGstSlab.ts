import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Owner decision 2026-12-31: GST is set per product (HSN/SAC text + GST slab), not by HSN rules.
 * Adds products.gst_rate_bps (0/5/12/18/28 %), makes HSN free text (format-checked, no FK to the
 * HSN master) and adds certificate details to gst_registrations. Backfills each product's slab from
 * the verified rule its HSN code had, when that gives one rate for all of its SKUs; otherwise the
 * slab is left empty for the admin. The HSN master and rules stay in place (no data is deleted).
 */
export class ProductGstSlab1798709530698 implements MigrationInterface {
  name = 'ProductGstSlab1798709530698';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "product_variants" DROP CONSTRAINT "fk_product_variants_hsn"`);
    await queryRunner.query(`ALTER TABLE "products" DROP CONSTRAINT "fk_products_hsn"`);
    await queryRunner.query(`ALTER TABLE "gst_registrations" ADD "constitution" character varying(60)`);
    await queryRunner.query(`ALTER TABLE "gst_registrations" ADD "state_jurisdiction" character varying(255)`);
    await queryRunner.query(`ALTER TABLE "gst_registrations" ADD "central_jurisdiction" character varying(255)`);
    await queryRunner.query(`ALTER TABLE "products" ADD "gst_rate_bps" smallint`);
    await queryRunner.query(
      `ALTER TABLE "products" ADD CONSTRAINT "chk_products_hsn_format" CHECK ("hsn_code" IS NULL OR "hsn_code" ~ '^([0-9]{4}|[0-9]{6}|[0-9]{8})$')`,
    );
    await queryRunner.query(
      `ALTER TABLE "products" ADD CONSTRAINT "chk_products_gst_slab" CHECK ("gst_rate_bps" IS NULL OR "gst_rate_bps" IN (0, 500, 1200, 1800, 2800))`,
    );
    await this.backfill(queryRunner);
  }

  /** Slab from the verified rules of the product's HSN code, when every SKU falls in the same rule. */
  private async backfill(queryRunner: QueryRunner): Promise<void> {
    const rules: Array<{ hsn_code: string; rate_bps: number; min: string | null; max: string | null }> = await queryRunner.query(
      `SELECT hsn_code, rate_bps, min_value_exclusive_cents AS min, max_value_inclusive_cents AS max FROM tax_rules
        WHERE status = 'VERIFIED' AND (effective_to IS NULL OR effective_to >= CURRENT_DATE)
          AND rate_bps IN (0, 500, 1200, 1800, 2800)`,
    );
    const products: Array<{ id: string; hsn_code: string; prices: number[] }> = await queryRunner.query(
      `SELECT p.id, p.hsn_code, array_agg(v.price_cents) AS prices
         FROM products p JOIN product_variants v ON v.product_id = p.id
        WHERE p.hsn_code IS NOT NULL AND p.gst_rate_bps IS NULL
        GROUP BY p.id, p.hsn_code`,
    );
    for (const p of products) {
      // Taxable value per unit from the GST-inclusive price: price x 10000 / (10000 + rate).
      const fits = (r: (typeof rules)[number]) =>
        p.prices.every((price) => {
          const scaled = Number(price) * 10000;
          const above = r.min == null || scaled > Number(r.min) * (10000 + r.rate_bps);
          const within = r.max == null || scaled <= Number(r.max) * (10000 + r.rate_bps);
          return above && within;
        });
      const rates = [...new Set(rules.filter((r) => r.hsn_code === p.hsn_code && fits(r)).map((r) => r.rate_bps))];
      if (rates.length === 1) {
        await queryRunner.query(`UPDATE products SET gst_rate_bps = $1 WHERE id = $2`, [rates[0], p.id]);
      }
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "products" DROP CONSTRAINT "chk_products_gst_slab"`);
    await queryRunner.query(`ALTER TABLE "products" DROP CONSTRAINT "chk_products_hsn_format"`);
    await queryRunner.query(`ALTER TABLE "products" DROP COLUMN "gst_rate_bps"`);
    await queryRunner.query(`ALTER TABLE "gst_registrations" DROP COLUMN "central_jurisdiction"`);
    await queryRunner.query(`ALTER TABLE "gst_registrations" DROP COLUMN "state_jurisdiction"`);
    await queryRunner.query(`ALTER TABLE "gst_registrations" DROP COLUMN "constitution"`);
    // Fails if a product now has an HSN code that is not in the HSN master.
    await queryRunner.query(
      `ALTER TABLE "products" ADD CONSTRAINT "fk_products_hsn" FOREIGN KEY ("hsn_code") REFERENCES "hsn_codes"("code") ON DELETE RESTRICT ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "product_variants" ADD CONSTRAINT "fk_product_variants_hsn" FOREIGN KEY ("hsn_code") REFERENCES "hsn_codes"("code") ON DELETE RESTRICT ON UPDATE NO ACTION`,
    );
  }
}
