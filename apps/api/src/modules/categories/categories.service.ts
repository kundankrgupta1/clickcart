import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Category, Subcategory } from '../../database/entities';
import { CORE_CATEGORIES } from './category-schemas';

@Injectable()
export class CategoriesService {
  constructor(
    @InjectRepository(Category)
    private readonly categoryRepo: Repository<Category>,
    @InjectRepository(Subcategory)
    private readonly subcategoryRepo: Repository<Subcategory>,
  ) {}

  async findAll(): Promise<Category[]> {
    return this.categoryRepo.find({
      where: { isActive: true },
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
    if (!category) {
      throw new NotFoundException(`Category "${slug}" not found`);
    }
    return category;
  }

  async ensureCoreCategories(): Promise<Category[]> {
    const results: Category[] = [];
    for (const def of CORE_CATEGORIES) {
      let existing = await this.categoryRepo.findOne({ where: { slug: def.slug } });
      if (!existing) {
        existing = this.categoryRepo.create({
          name: def.name,
          slug: def.slug,
          description: def.description,
          iconName: def.iconName,
          displayOrder: def.displayOrder,
          attributeSchema: def.attributeSchema,
          isActive: true,
        });
      } else {
        existing.attributeSchema = def.attributeSchema;
        existing.description = def.description;
        existing.iconName = def.iconName;
        existing.displayOrder = def.displayOrder;
      }
      const savedCategory = await this.categoryRepo.save(existing);

      for (const subDef of def.subcategories) {
        let sub = await this.subcategoryRepo.findOne({ where: { slug: subDef.slug } });
        if (!sub) {
          sub = this.subcategoryRepo.create({
            categoryId: savedCategory.id,
            name: subDef.name,
            slug: subDef.slug,
            description: subDef.description,
            displayOrder: subDef.displayOrder,
            attributeSchema: subDef.attributeSchema,
            isActive: true,
          });
        } else {
          sub.categoryId = savedCategory.id;
          sub.name = subDef.name;
          sub.description = subDef.description;
          sub.displayOrder = subDef.displayOrder;
          sub.attributeSchema = subDef.attributeSchema;
        }
        await this.subcategoryRepo.save(sub);
      }

      results.push(savedCategory);
    }
    return results;
  }
}
