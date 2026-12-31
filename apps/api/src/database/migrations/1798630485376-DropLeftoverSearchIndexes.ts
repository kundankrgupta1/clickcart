import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Removes two trigram search indexes on products that no entity declares. They were added by
 * the multi-vertical search work (2026-12-25/26), which the owner had removed on 2026-12-28,
 * and were missed by that clean-up. Dropping an index loses no data.
 *
 * down() recreates them exactly as they were (it needs the pg_trgm extension).
 */
export class DropLeftoverSearchIndexes1798630485376 implements MigrationInterface {
  name = 'DropLeftoverSearchIndexes1798630485376';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX IF EXISTS "public"."idx_products_title_trgm"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "public"."idx_products_brand_trgm"`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE EXTENSION IF NOT EXISTS pg_trgm`);
    await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_products_title_trgm" ON "public"."products" USING gin (lower((title)::text) gin_trgm_ops)`);
    await queryRunner.query(`CREATE INDEX IF NOT EXISTS "idx_products_brand_trgm" ON "public"."products" USING gin (lower((brand)::text) gin_trgm_ops)`);
  }
}
