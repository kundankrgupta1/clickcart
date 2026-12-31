import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * FR-MER-001 collections and FR-STF-001 landing pages (master brief §8, §9). Additive: four new
 * tables; no existing row changes.
 *
 * - collections, collection_products: manual (picked products, in order) or automatic (rule jsonb).
 *   Deleting a product only removes it from collections.
 * - storefront_pages: HOME, one VERTICAL page per business vertical, and dated CAMPAIGN pages.
 * - storefront_sections: predefined layouts with jsonb settings. A sponsored section must name
 *   its sponsor (chk_storefront_sections_sponsor).
 * - Starter content: four automatic collections, a draft homepage and published vertical pages.
 *
 * down() drops the four tables and their types. Collections, pages and sections created since
 * are lost; products, categories and orders are untouched.
 */
export class CollectionsAndStorefront1798635024343 implements MigrationInterface {
  name = 'CollectionsAndStorefront1798635024343';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE TYPE "public"."collection_mode" AS ENUM('MANUAL', 'AUTOMATIC')`);
    await queryRunner.query(`CREATE TYPE "public"."publish_status" AS ENUM('DRAFT', 'PUBLISHED')`);
    await queryRunner.query(`CREATE TYPE "public"."storefront_section_layout" AS ENUM('HERO_SLIDER', 'FULL_BANNER', 'PROMO_CARDS_2', 'PROMO_CARDS_3', 'CATEGORY_TILES', 'COLLECTION_CARDS', 'PRODUCT_GRID', 'PRODUCT_CAROUSEL', 'BRAND_SPOTLIGHT', 'CAMPAIGN_SHOWCASE')`);
    await queryRunner.query(`CREATE TYPE "public"."storefront_page_kind" AS ENUM('HOME', 'VERTICAL', 'CAMPAIGN')`);

    await queryRunner.query(`CREATE TABLE "collections" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "name" character varying(120) NOT NULL, "slug" character varying(140) NOT NULL, "description" text, "image_url" text, "image_r2_key" character varying(512), "mode" "public"."collection_mode" NOT NULL DEFAULT 'MANUAL', "verticals" text array NOT NULL DEFAULT '{}', "rule" jsonb NOT NULL DEFAULT '{}'::jsonb, "product_limit" integer NOT NULL DEFAULT '24', "status" "public"."publish_status" NOT NULL DEFAULT 'DRAFT', "starts_at" TIMESTAMP WITH TIME ZONE, "ends_at" TIMESTAMP WITH TIME ZONE, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "UQ_99d0d14f9f23b45d2c6648c4b57" UNIQUE ("slug"), CONSTRAINT "PK_21c00b1ebbd41ba1354242c5c4e" PRIMARY KEY ("id"))`);
    await queryRunner.query(`CREATE TABLE "collection_products" ("collection_id" uuid NOT NULL, "product_id" uuid NOT NULL, "sort_order" integer NOT NULL DEFAULT '0', CONSTRAINT "PK_cf6d25a1f53ebdf9c1c79ef2ef7" PRIMARY KEY ("collection_id", "product_id"))`);
    await queryRunner.query(`CREATE INDEX "idx_collection_products_product" ON "collection_products" ("product_id") `);
    await queryRunner.query(`CREATE TABLE "storefront_pages" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "slug" character varying(140) NOT NULL, "kind" "public"."storefront_page_kind" NOT NULL, "vertical" character varying(30), "title" character varying(160) NOT NULL, "summary" text, "image_url" text, "image_r2_key" character varying(512), "status" "public"."publish_status" NOT NULL DEFAULT 'DRAFT', "starts_at" TIMESTAMP WITH TIME ZONE, "ends_at" TIMESTAMP WITH TIME ZONE, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "UQ_17afe8543f479c78933168f25c4" UNIQUE ("slug"), CONSTRAINT "PK_e015b1a956ef20b6ebade890140" PRIMARY KEY ("id"))`);
    await queryRunner.query(`CREATE TABLE "storefront_sections" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "page_id" uuid NOT NULL, "layout" "public"."storefront_section_layout" NOT NULL, "title" character varying(160), "subtitle" character varying(300), "config" jsonb NOT NULL DEFAULT '{}'::jsonb, "sort_order" integer NOT NULL DEFAULT '0', "is_active" boolean NOT NULL DEFAULT true, "starts_at" TIMESTAMP WITH TIME ZONE, "ends_at" TIMESTAMP WITH TIME ZONE, "is_sponsored" boolean NOT NULL DEFAULT false, "sponsor_name" character varying(120), "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "chk_storefront_sections_sponsor" CHECK (NOT "is_sponsored" OR "sponsor_name" IS NOT NULL), CONSTRAINT "PK_246a3c938c64f4d3c5ce2e7bdf6" PRIMARY KEY ("id"))`);
    await queryRunner.query(`CREATE INDEX "idx_storefront_sections_page" ON "storefront_sections" ("page_id", "sort_order") `);
    await queryRunner.query(`ALTER TABLE "collection_products" ADD CONSTRAINT "FK_e87d3f6a1fa89a197975d3fc527" FOREIGN KEY ("collection_id") REFERENCES "collections"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
    await queryRunner.query(`ALTER TABLE "collection_products" ADD CONSTRAINT "FK_862459bc848778744e0370048de" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
    await queryRunner.query(`ALTER TABLE "storefront_sections" ADD CONSTRAINT "FK_8590fa2ae20e01a074a9653c9b8" FOREIGN KEY ("page_id") REFERENCES "storefront_pages"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);

    // Starter content, all editable in admin. The collections are automatic and use real data
    // only: Best Sellers ranks by units in paid orders and shows nothing until something sells.
    await queryRunner.query(`INSERT INTO "collections" ("name", "slug", "description", "mode", "rule", "product_limit", "status") VALUES
      ('New Arrivals', 'new-arrivals', 'The latest additions to the store.', 'AUTOMATIC', '{"sort":"NEWEST"}', 24, 'PUBLISHED'),
      ('Best Sellers', 'best-sellers', 'Ranked by units sold in paid orders.', 'AUTOMATIC', '{"sort":"BEST_SELLING"}', 24, 'PUBLISHED'),
      ('Top Rated', 'top-rated', 'Highest customer ratings first.', 'AUTOMATIC', '{"sort":"RATING"}', 24, 'PUBLISHED'),
      ('Under ₹999', 'under-999', 'Everything at ₹999 or less.', 'AUTOMATIC', '{"maxPriceCents":99900,"sort":"PRICE_ASC"}', 24, 'PUBLISHED')`);

    // The homepage starts as a DRAFT, so today's homepage stays until an admin publishes this one.
    // Vertical pages are new addresses (/fashion, /electronics, ...), so they start published.
    await queryRunner.query(`INSERT INTO "storefront_pages" ("slug", "kind", "vertical", "title", "status") VALUES
      ('home', 'HOME', NULL, 'Homepage', 'DRAFT'),
      ('fashion', 'VERTICAL', 'fashion', 'Fashion & Clothing', 'PUBLISHED'),
      ('electronics', 'VERTICAL', 'electronics', 'Electronics', 'PUBLISHED'),
      ('beauty', 'VERTICAL', 'beauty', 'Beauty & Cosmetics', 'PUBLISHED'),
      ('home-decor', 'VERTICAL', 'home-decor', 'Home & Décor', 'PUBLISHED'),
      ('books', 'VERTICAL', 'books', 'Books', 'PUBLISHED')`);

    await queryRunner.query(`
      INSERT INTO "storefront_sections" ("page_id", "layout", "title", "config", "sort_order")
      SELECT p.id, s.layout::storefront_section_layout, s.title,
             CASE WHEN s.collection IS NULL THEN s.config
                  ELSE jsonb_build_object('collectionId', (SELECT c.id FROM collections c WHERE c.slug = s.collection), 'limit', s.lim) END,
             s.ord
      FROM storefront_pages p
      JOIN (VALUES
        ('HOME', 'HERO_SLIDER', NULL, '{"useHeroBanners":true}'::jsonb, NULL, NULL::int, 0),
        ('HOME', 'CATEGORY_TILES', 'Shop by department', '{}'::jsonb, NULL, NULL, 1),
        ('HOME', 'PRODUCT_CAROUSEL', 'New arrivals', NULL, 'new-arrivals', 12, 2),
        ('HOME', 'PRODUCT_GRID', 'Best sellers', NULL, 'best-sellers', 8, 3),
        ('HOME', 'CAMPAIGN_SHOWCASE', 'Festivals and campaigns', '{}'::jsonb, NULL, NULL, 4),
        ('HOME', 'PRODUCT_CAROUSEL', 'Under ₹999', NULL, 'under-999', 12, 5),
        ('VERTICAL', 'CATEGORY_TILES', 'Shop by category', '{}'::jsonb, NULL, NULL, 0),
        ('VERTICAL', 'PRODUCT_CAROUSEL', 'New arrivals', NULL, 'new-arrivals', 12, 1),
        ('VERTICAL', 'PRODUCT_GRID', 'Best sellers', NULL, 'best-sellers', 8, 2),
        ('VERTICAL', 'PRODUCT_CAROUSEL', 'Top rated', NULL, 'top-rated', 12, 3),
        ('VERTICAL', 'CAMPAIGN_SHOWCASE', 'Festivals and campaigns', '{}'::jsonb, NULL, NULL, 4),
        ('VERTICAL', 'PRODUCT_GRID', 'Under ₹999', NULL, 'under-999', 8, 5)
      ) AS s(kind, layout, title, config, collection, lim, ord) ON s.kind = p.kind::text`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "storefront_sections" DROP CONSTRAINT "FK_8590fa2ae20e01a074a9653c9b8"`);
    await queryRunner.query(`ALTER TABLE "collection_products" DROP CONSTRAINT "FK_862459bc848778744e0370048de"`);
    await queryRunner.query(`ALTER TABLE "collection_products" DROP CONSTRAINT "FK_e87d3f6a1fa89a197975d3fc527"`);
    await queryRunner.query(`DROP INDEX "public"."idx_storefront_sections_page"`);
    await queryRunner.query(`DROP TABLE "storefront_sections"`);
    await queryRunner.query(`DROP TABLE "storefront_pages"`);
    await queryRunner.query(`DROP INDEX "public"."idx_collection_products_product"`);
    await queryRunner.query(`DROP TABLE "collection_products"`);
    await queryRunner.query(`DROP TABLE "collections"`);
    await queryRunner.query(`DROP TYPE "public"."storefront_page_kind"`);
    await queryRunner.query(`DROP TYPE "public"."storefront_section_layout"`);
    await queryRunner.query(`DROP TYPE "public"."publish_status"`);
    await queryRunner.query(`DROP TYPE "public"."collection_mode"`);
  }
}
