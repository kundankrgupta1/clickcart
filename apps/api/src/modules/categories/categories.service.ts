import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { Category, CategoryAttributeField, Subcategory } from '../../database/entities';
import { checkAttributeDefinitions } from '../products/catalogue-rules';
import { syncCoreCategories } from './sync-core-categories';
import { BusinessSettingsService } from '../business/business-settings.service';

@Injectable()
export class CategoriesService {
  constructor(
    @InjectRepository(Category)
    private readonly categoryRepo: Repository<Category>,
    @InjectRepository(Subcategory)
    private readonly subcategoryRepo: Repository<Subcategory>,
    private readonly business: BusinessSettingsService,
  ) {}

  /** Storefront navigation: active categories of enabled business verticals (FR-BIZ-001). */
  async findAll(): Promise<Category[]> {
    const ids = await this.business.enabledCategoryIds();
    if (!ids.length) return [];
    return this.categoryRepo.find({
      where: { isActive: true, id: In(ids) },
      relations: ['subcategories'],
      order: {
        displayOrder: 'ASC',
        name: 'ASC',
        subcategories: { displayOrder: 'ASC', name: 'ASC' },
      },
    });
  }

  async findBySlug(slug: string): Promise<Category> {
    const category = await this.categoryRepo.findOne({
      where: { slug },
      relations: ['subcategories'],
      order: {
        subcategories: { displayOrder: 'ASC', name: 'ASC' },
      },
    });
    if (!category || !(await this.business.isCategoryEnabled(category.id))) {
      throw new NotFoundException(`Category "${slug}" not found`);
    }
    return category;
  }

  async ensureCoreCategories(): Promise<Category[]> {
    const { categoryBySlug } = await syncCoreCategories(this.categoryRepo.manager);
    return [...categoryBySlug.values()];
  }

  async findAllAdmin(): Promise<Category[]> {
    return this.categoryRepo.find({
      relations: ['subcategories'],
      order: { displayOrder: 'ASC', name: 'ASC', subcategories: { displayOrder: 'ASC', name: 'ASC' } },
    });
  }

  /**
   * FR-CAT-001: replace the attribute list of one category or subcategory. Only known fields are
   * kept. Products keep their stored values; new rules apply the next time a product is saved.
   */
  async updateAttributes(kind: 'category' | 'subcategory', id: string, input: CategoryAttributeField[]) {
    const clean: CategoryAttributeField[] = (Array.isArray(input) ? input : []).map((f) => {
      const out: CategoryAttributeField = {
        key: String(f?.key ?? '').trim(),
        label: String(f?.label ?? '').trim(),
        type: f?.type,
      };
      if (Array.isArray(f?.options) && f.options.length) out.options = f.options.map((o) => String(o).trim());
      for (const k of ['required', 'variantAxis'] as const) if (f?.[k]) out[k] = true;
      if (typeof f?.filterable === 'boolean') out.filterable = f.filterable;
      if (f?.active === false) out.active = false;
      for (const k of ['placeholder', 'group', 'unit'] as const) if (typeof f?.[k] === 'string' && f[k]!.trim()) out[k] = f[k]!.trim();
      return out;
    });
    const problems = checkAttributeDefinitions(clean);
    if (problems.length) throw new BadRequestException(problems);

    const row =
      kind === 'category'
        ? await this.categoryRepo.findOne({ where: { id } })
        : await this.subcategoryRepo.findOne({ where: { id } });
    if (!row) throw new NotFoundException(kind === 'category' ? 'Category not found' : 'Subcategory not found');

    const inUse = await this.removalsInUse(kind, id, row.attributeSchema ?? [], clean);
    if (inUse.length) throw new BadRequestException(inUse);

    if (kind === 'category') await this.categoryRepo.update(id, { attributeSchema: clean });
    else await this.subcategoryRepo.update(id, { attributeSchema: clean });
    return this.findAllAdmin();
  }

  /**
   * Removing an attribute, or an allowed value, that products still use would make those products
   * fail validation on their next save. Refuse it and point to retiring (active: false) instead.
   */
  private async removalsInUse(
    kind: 'category' | 'subcategory',
    id: string,
    before: CategoryAttributeField[],
    after: CategoryAttributeField[],
  ): Promise<string[]> {
    const col = kind === 'category' ? 'category_id' : 'subcategory_id';
    const db = this.categoryRepo.manager;
    const used = async (key: string, value?: string): Promise<number> => {
      const match =
        value === undefined
          ? `(p.specifications ? $2 OR EXISTS (SELECT 1 FROM product_variants v WHERE v.product_id = p.id AND v.attributes ? $2))`
          : `(p.specifications ->> $2 = $3
              OR (jsonb_typeof(p.specifications -> $2) = 'array' AND p.specifications -> $2 ? $3)
              OR EXISTS (SELECT 1 FROM product_variants v WHERE v.product_id = p.id AND v.attributes ->> $2 = $3))`;
      const [res] = await db.query(
        `SELECT count(*)::int AS n FROM products p WHERE p.${col} = $1 AND ${match}`,
        value === undefined ? [id, key] : [id, key, value],
      );
      return res?.n ?? 0;
    };

    const problems: string[] = [];
    const afterByKey = new Map(after.map((f) => [f.key, f]));
    for (const old of before) {
      const now = afterByKey.get(old.key);
      if (!now) {
        const n = await used(old.key);
        if (n) problems.push(`${old.label}: ${n} product(s) have a value for it; untick Active to retire it instead of removing it`);
        continue;
      }
      if (!old.options?.length || !now.options?.length) continue;
      for (const opt of old.options.filter((o) => !now.options!.includes(o))) {
        const n = await used(old.key, opt);
        if (n) problems.push(`${old.label}: "${opt}" is used by ${n} product(s), so it cannot be removed`);
      }
    }
    return problems;
  }
}
