import { EntityManager, In, Not } from 'typeorm';
import { verticalForCategorySlug } from '../business/verticals';
import { Category } from '../../database/entities/category.entity';
import { Subcategory } from '../../database/entities/subcategory.entity';
import { Product } from '../../database/entities/product.entity';
import { ProductStatus } from '../../database/entities/enums';
import { CORE_CATEGORIES } from './category-schemas';

/** Old category slugs that were renamed: the existing row (and its products) is moved to the new slug. */
export const RENAMED_CATEGORY_SLUGS: Record<string, string> = {
  'home-kitchen': 'home-decor',
};

export interface CoreCategorySyncResult {
  categoryBySlug: Map<string, Category>;
  subcategoryBySlug: Map<string, Subcategory>;
  retiredCategorySlugs: string[];
  archivedProducts: number;
}

/**
 * Makes the categories table match CORE_CATEGORIES:
 * - renames legacy slugs (e.g. home-kitchen -> home-decor) in place,
 * - creates/updates every core category and subcategory,
 * - deactivates any other category and its subcategories, and archives their products.
 * Nothing is deleted, so a retired category can be brought back by re-adding it to CORE_CATEGORIES.
 */
export async function syncCoreCategories(manager: EntityManager): Promise<CoreCategorySyncResult> {
  const categoryRepo = manager.getRepository(Category);
  const subcategoryRepo = manager.getRepository(Subcategory);
  const productRepo = manager.getRepository(Product);

  for (const [oldSlug, newSlug] of Object.entries(RENAMED_CATEGORY_SLUGS)) {
    const legacy = await categoryRepo.findOne({ where: { slug: oldSlug } });
    if (!legacy) continue;
    const target = await categoryRepo.findOne({ where: { slug: newSlug } });
    if (target) {
      // Both exist: move products and subcategories onto the new row; the old one is retired below.
      await productRepo.update({ categoryId: legacy.id }, { categoryId: target.id });
      await subcategoryRepo.update({ categoryId: legacy.id }, { categoryId: target.id });
    } else {
      const def = CORE_CATEGORIES.find((c) => c.slug === newSlug);
      legacy.slug = newSlug;
      if (def) legacy.name = def.name;
      await categoryRepo.save(legacy);
    }
  }

  const categoryBySlug = new Map<string, Category>();
  const subcategoryBySlug = new Map<string, Subcategory>();

  for (const def of CORE_CATEGORIES) {
    let cat = await categoryRepo.findOne({ where: { slug: def.slug } });
    if (!cat) {
      cat = categoryRepo.create({ slug: def.slug });
    }
    cat.name = def.name;
    cat.description = def.description;
    cat.iconName = def.iconName;
    cat.displayOrder = def.displayOrder;
    // Admins edit attributes in the admin panel (FR-CAT-001): only fill them in for new or empty rows.
    if (!cat.attributeSchema?.length) cat.attributeSchema = def.attributeSchema;
    // FR-BIZ-001: each core category represents one business vertical.
    if (!cat.vertical) cat.vertical = verticalForCategorySlug(def.slug);
    cat.isActive = true;
    const savedCat = await categoryRepo.save(cat);
    categoryBySlug.set(savedCat.slug, savedCat);

    for (const subDef of def.subcategories) {
      let sub = await subcategoryRepo.findOne({ where: { slug: subDef.slug } });
      if (!sub) {
        sub = subcategoryRepo.create({ slug: subDef.slug });
      }
      sub.categoryId = savedCat.id;
      sub.name = subDef.name;
      sub.description = subDef.description;
      sub.displayOrder = subDef.displayOrder;
      if (!sub.attributeSchema?.length) sub.attributeSchema = subDef.attributeSchema;
      sub.isActive = true;
      const savedSub = await subcategoryRepo.save(sub);
      subcategoryBySlug.set(savedSub.slug, savedSub);
    }
  }

  const coreSlugs = CORE_CATEGORIES.map((c) => c.slug);
  const retired = await categoryRepo.find({ where: { slug: Not(In(coreSlugs)) } });
  let archivedProducts = 0;
  if (retired.length) {
    const retiredIds = retired.map((c) => c.id);
    await categoryRepo.update({ id: In(retiredIds) }, { isActive: false });
    await subcategoryRepo.update({ categoryId: In(retiredIds) }, { isActive: false });
    const res = await productRepo.update(
      { categoryId: In(retiredIds), status: Not(ProductStatus.ARCHIVED) },
      { status: ProductStatus.ARCHIVED },
    );
    archivedProducts = res.affected ?? 0;
  }

  return {
    categoryBySlug,
    subcategoryBySlug,
    retiredCategorySlugs: retired.map((c) => c.slug),
    archivedProducts,
  };
}
