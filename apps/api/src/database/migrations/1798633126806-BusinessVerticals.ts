import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * FR-BIZ-001 business verticals (master brief section 5). Additive; no existing row changes
 * except the new categories.vertical value.
 *
 * - categories.vertical: which vertical a root category represents. Backfilled for the five
 *   current root categories by slug; the retired Toys, Shoes and Bags stay NULL.
 * - business_settings: one row. All five verticals start enabled, so the storefront looks the
 *   same as before; onboarding_completed_at stays NULL until an admin confirms the choice.
 *
 * down() drops both; the enabled-vertical choice is lost, catalogue data is untouched.
 */
export class BusinessVerticals1798633126806 implements MigrationInterface {
  name = 'BusinessVerticals1798633126806';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "business_settings" ("id" smallint NOT NULL DEFAULT '1', "enabled_verticals" text array NOT NULL, "onboarding_completed_at" TIMESTAMP WITH TIME ZONE, "updated_by_admin_id" uuid, "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "chk_business_settings_one_vertical" CHECK (cardinality("enabled_verticals") >= 1), CONSTRAINT "chk_business_settings_single_row" CHECK ("id" = 1), CONSTRAINT "PK_be550d64549bda4778cf6f9e0df" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(`ALTER TABLE "categories" ADD "vertical" character varying(30)`);
    await queryRunner.query(`CREATE UNIQUE INDEX "uq_categories_vertical" ON "categories" ("vertical") WHERE "vertical" IS NOT NULL`);

    await queryRunner.query(`
      UPDATE "categories" c SET "vertical" = m.vertical
      FROM (VALUES ('clothing', 'fashion'), ('electronics', 'electronics'), ('cosmetics', 'beauty'),
                   ('home-decor', 'home-decor'), ('books', 'books')) AS m(slug, vertical)
      WHERE c.slug = m.slug`);
    await queryRunner.query(
      `INSERT INTO "business_settings" ("id", "enabled_verticals") VALUES (1, ARRAY['fashion','electronics','beauty','home-decor','books'])`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "public"."uq_categories_vertical"`);
    await queryRunner.query(`ALTER TABLE "categories" DROP COLUMN "vertical"`);
    await queryRunner.query(`DROP TABLE "business_settings"`);
  }
}
