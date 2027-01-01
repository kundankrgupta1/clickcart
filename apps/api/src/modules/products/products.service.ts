import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { SELLABLE_PRODUCT_SQL } from '../fulfillment/sellable-stock';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, QueryFailedError, Repository } from 'typeorm';
import {
  Category,
  CategoryAttributeField,
  Product,
  ProductImage,
  ProductQuestion,
  ProductReview,
  ProductStatus,
  ProductVariant,
  Subcategory,
} from '../../database/entities';
import {
  CreateProductDto,
  CreateQuestionDto,
  CreateReviewDto,
  ProductQueryDto,
  UpdateProductDto,
  VariantCombinationsDto,
} from './dto/product.dto';
import { BusinessSettingsService } from '../business/business-settings.service';
import { applyAttributeFilters, listingAttributes, listingFacets, parseFilters } from './catalogue-filters';
import {
  checkProductPrice,
  checkSpecifications,
  checkVariants,
  generateCombinations,
} from './catalogue-rules';

/** Readable message for unique-index violations on products and SKUs. */
function rethrowUnique(err: unknown): never {
  if (err instanceof QueryFailedError && (err as QueryFailedError & { code?: string }).code === '23505') {
    const c = String((err as QueryFailedError & { constraint?: string }).constraint ?? (err as Error).message);
    if (c.includes('combination')) throw new ConflictException('Two SKUs of this product have the same options; each combination can be sold only once');
    if (c.includes('barcode')) throw new ConflictException('That barcode is already used by another SKU');
    if (/sku/i.test(c) || /UQ_/.test(c)) throw new ConflictException('That SKU code is already used by another product');
    throw new ConflictException('This would create a duplicate record');
  }
  throw err;
}

@Injectable()
export class ProductsService {
  constructor(
    private readonly dataSource: DataSource,
    @InjectRepository(Product)
    private readonly productsRepo: Repository<Product>,
    @InjectRepository(Category)
    private readonly categoriesRepo: Repository<Category>,
    @InjectRepository(Subcategory)
    private readonly subcategoriesRepo: Repository<Subcategory>,
    @InjectRepository(ProductReview)
    private readonly reviewsRepo: Repository<ProductReview>,
    @InjectRepository(ProductQuestion)
    private readonly questionsRepo: Repository<ProductQuestion>,
    private readonly business: BusinessSettingsService,
  ) {}

  async search(query: ProductQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 24;
    const qb = this.productsRepo
      .createQueryBuilder('product')
      .leftJoinAndSelect('product.category', 'category')
      .leftJoinAndSelect('product.subcategory', 'subcategory')
      .leftJoinAndSelect('product.images', 'images')
      .leftJoinAndSelect('product.variants', 'variants')
      .where('product.status = :status', { status: ProductStatus.ACTIVE })
      // FR-BIZ-001: only products of enabled business verticals.
      .andWhere('product.categoryId IN (:...verticalCategoryIds)', { verticalCategoryIds: await this.visibleCategoryIds() });

    if (query.q && query.q.trim()) {
      const term = `%${query.q.trim().toLowerCase()}%`;
      qb.andWhere(
        '(LOWER(product.title) LIKE :term OR LOWER(product.brand) LIKE :term OR LOWER(product.shortDescription) LIKE :term OR LOWER(category.name) LIKE :term OR LOWER(subcategory.name) LIKE :term)',
        { term },
      );
    }

    if (query.category && query.category.trim()) {
      qb.andWhere('category.slug = :catSlug', { catSlug: query.category.trim() });
    }

    if (query.subcategory && query.subcategory.trim()) {
      qb.andWhere('subcategory.slug = :subSlug', { subSlug: query.subcategory.trim() });
    }

    if (query.brand && query.brand.trim()) {
      qb.andWhere('LOWER(product.brand) = :brand', {
        brand: query.brand.trim().toLowerCase(),
      });
    }

    if (query.ids && query.ids.trim()) {
      const idList = query.ids
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      if (idList.length > 0) {
        qb.andWhere('product.id IN (:...idList)', { idList });
      }
    }

    const attributeFilters = parseFilters(query.filters);
    if (Object.keys(attributeFilters).length) {
      const scope = await this.listingScope(query.category, query.subcategory);
      applyAttributeFilters(qb, listingAttributes(scope.category, scope.subcategory), attributeFilters);
    }

    if (query.minPrice !== undefined) {
      qb.andWhere('product.basePriceCents >= :minPrice', { minPrice: query.minPrice });
    }

    if (query.maxPrice !== undefined) {
      qb.andWhere('product.basePriceCents <= :maxPrice', { maxPrice: query.maxPrice });
    }

    if (query.minRating !== undefined) {
      qb.andWhere('CAST(product.avgRating AS DECIMAL) >= :minRating', {
        minRating: query.minRating,
      });
    }

    if (query.inStock === 'true') {
      // Only stock in warehouses that can dispatch (owner decision 2027-01-01).
      qb.andWhere(SELLABLE_PRODUCT_SQL('product'));
    }

    switch (query.sort) {
      case 'price_asc':
        qb.orderBy('product.basePriceCents', 'ASC');
        break;
      case 'price_desc':
        qb.orderBy('product.basePriceCents', 'DESC');
        break;
      case 'rating':
        qb.orderBy('product.avgRating', 'DESC').addOrderBy('product.reviewCount', 'DESC');
        break;
      case 'newest':
        qb.orderBy('product.createdAt', 'DESC');
        break;
      default:
        qb.orderBy('product.isFeatured', 'DESC').addOrderBy('product.avgRating', 'DESC');
    }

    qb.skip((page - 1) * limit).take(limit);
    const [items, total] = await qb.getManyAndCount();

    return {
      items,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  /** FR-CAT-003: the attribute filters for a category / subcategory listing, with values in stock. */
  async listingFilters(categorySlug?: string, subcategorySlug?: string) {
    const scope = await this.listingScope(categorySlug, subcategorySlug);
    return listingFacets(this.dataSource, listingAttributes(scope.category, scope.subcategory), {
      categoryId: scope.category.id,
      subcategoryId: scope.subcategory?.id ?? null,
    });
  }

  private async listingScope(categorySlug?: string, subcategorySlug?: string) {
    if (!categorySlug?.trim()) throw new BadRequestException('Attribute filters need a category');
    const category = await this.categoriesRepo.findOne({
      where: { slug: categorySlug.trim() },
      relations: ['subcategories'],
    });
    if (!category || !(await this.business.isCategoryEnabled(category.id))) {
      throw new NotFoundException(`Category "${categorySlug}" not found`);
    }
    let subcategory: Subcategory | null = null;
    if (subcategorySlug?.trim()) {
      subcategory = category.subcategories.find((s) => s.slug === subcategorySlug.trim()) ?? null;
      if (!subcategory) throw new NotFoundException(`Subcategory "${subcategorySlug}" not found in ${category.name}`);
    }
    return { category, subcategory };
  }

  /** Never empty, so `IN (:...ids)` stays valid SQL even when nothing is visible. */
  private async visibleCategoryIds(): Promise<string[]> {
    const ids = await this.business.enabledCategoryIds();
    return ids.length ? ids : ['00000000-0000-0000-0000-000000000000'];
  }

  async suggestions(q: string) {
    const trimmed = q?.trim().toLowerCase();
    if (!trimmed) {
      return [];
    }
    const items = await this.productsRepo
      .createQueryBuilder('product')
      .leftJoinAndSelect('product.category', 'category')
      .leftJoinAndSelect('product.images', 'images')
      .where('product.status = :status', { status: ProductStatus.ACTIVE })
      .andWhere('product.categoryId IN (:...verticalCategoryIds)', { verticalCategoryIds: await this.visibleCategoryIds() })
      .andWhere(
        '(LOWER(product.title) LIKE :term OR LOWER(product.brand) LIKE :term OR LOWER(category.name) LIKE :term)',
        { term: `%${trimmed}%` },
      )
      .orderBy('product.isFeatured', 'DESC')
      .take(6)
      .getMany();

    return items.map((p) => ({
      id: p.id,
      title: p.title,
      slug: p.slug,
      brand: p.brand,
      categoryName: p.category?.name ?? '',
      categorySlug: p.category?.slug ?? '',
      basePriceCents: p.basePriceCents,
      imageUrl: p.images?.find((i) => i.isPrimary)?.url ?? p.images?.[0]?.url ?? null,
    }));
  }

  async findBySlug(slug: string) {
    const product = await this.productsRepo.findOne({
      where: { slug },
      relations: ['category', 'subcategory', 'images', 'variants', 'reviews', 'questions'],
      order: {
        images: { sortOrder: 'ASC' },
        reviews: { createdAt: 'DESC' },
        questions: { createdAt: 'DESC' },
      },
    });
    // Archived and draft products, and products of switched-off verticals, are not public.
    if (!product || product.status !== ProductStatus.ACTIVE || !(await this.business.isCategoryEnabled(product.categoryId))) {
      throw new NotFoundException(`Product "${slug}" not found`);
    }
    return product;
  }

  async findAllAdmin() {
    return this.productsRepo.find({
      relations: ['category', 'subcategory', 'images', 'variants'],
      order: { updatedAt: 'DESC' },
    });
  }

  async findByIdAdmin(id: string) {
    const product = await this.productsRepo.findOne({
      where: { id },
      relations: ['category', 'subcategory', 'images', 'variants'],
    });
    if (!product) {
      throw new NotFoundException('Product not found');
    }
    return product;
  }

  async create(dto: CreateProductDto) {
    const category = await this.categoriesRepo.findOne({ where: { id: dto.categoryId } });
    if (!category) {
      throw new BadRequestException('Invalid categoryId');
    }
    await this.business.assertCategoryManageable(category.id);

    let subcategory: Subcategory | null = null;
    if (dto.subcategoryId) {
      subcategory = await this.subcategoriesRepo.findOne({ where: { id: dto.subcategoryId } });
      if (!subcategory || subcategory.categoryId !== category.id) {
        throw new BadRequestException('Invalid subcategoryId for the selected category');
      }
    }

    const activeSchema = subcategory?.attributeSchema?.length ? subcategory.attributeSchema : category.attributeSchema ?? [];
    const schemaOwnerName = subcategory ? `${category.name} → ${subcategory.name}` : category.name;
    this.assertCatalogueRules(schemaOwnerName, activeSchema, dto);
    this.assertHsn(dto);
    this.assertGstSlab(dto.status ?? ProductStatus.ACTIVE, dto.gstRateBps ?? null);

    const slug = this.slugify(dto.slug || `${dto.brand}-${dto.title}`);

    return this.dataSource.transaction(async (manager) => {
      const uniqueSlug = await this.ensureUniqueSlug(manager, slug);

      const product = manager.create(Product, {
        categoryId: category.id,
        subcategoryId: subcategory?.id ?? null,
        title: dto.title.trim(),
        slug: uniqueSlug,
        brand: dto.brand.trim(),
        shortDescription: dto.shortDescription.trim(),
        description: dto.description.trim(),
        basePriceCents: dto.basePriceCents,
        compareAtCents: dto.compareAtCents ?? null,
        currency: 'INR',
        status: dto.status ?? ProductStatus.ACTIVE,
        specifications: dto.specifications ?? {},
        highlights: dto.highlights ?? [],
        whatsInTheBox: dto.whatsInTheBox ?? [],
        aPlusContent: dto.aPlusContent ?? [],
        returnPolicyDays: dto.returnPolicyDays ?? 7,
        warrantySummary: dto.warrantySummary ?? null,
        hsnCode: dto.hsnCode?.trim() || null,
        gstRateBps: dto.gstRateBps ?? null,
        isFeatured: dto.isFeatured ?? false,
        ...this.shippingProfile(dto),
      });
      const savedProduct = await manager.save(Product, product);

      if (dto.images && dto.images.length > 0) {
        const images = dto.images.map((img, idx) =>
          manager.create(ProductImage, {
            productId: savedProduct.id,
            r2Key: img.r2Key,
            url: img.url,
            altText: img.altText || savedProduct.title,
            sortOrder: img.sortOrder ?? idx,
            isPrimary: img.isPrimary ?? idx === 0,
          }),
        );
        await manager.save(ProductImage, images);
      }

      for (const variantDto of dto.variants) {
        const variant = manager.create(ProductVariant, {
          productId: savedProduct.id,
          sku: variantDto.sku.trim().toUpperCase(),
          attributes: variantDto.attributes ?? {},
          priceCents: variantDto.priceCents,
          ...this.skuOverrides(variantDto),
          // Stock is owned by warehouses: new SKUs start at 0 and are received in the WMS.
          stockQuantity: 0,
          reservedQuantity: 0,
          lowStockThreshold: variantDto.lowStockThreshold ?? 10,
          isActive: variantDto.isActive ?? true,
        });
        await manager.save(ProductVariant, variant);
      }

      return manager.findOne(Product, {
        where: { id: savedProduct.id },
        relations: ['category', 'subcategory', 'images', 'variants'],
      });
    }).catch(rethrowUnique);
  }

  async update(id: string, dto: UpdateProductDto) {
    const existing = await this.productsRepo.findOne({
      where: { id },
      relations: ['variants', 'images'],
    });
    if (!existing) {
      throw new NotFoundException('Product not found');
    }

    const category = await this.categoriesRepo.findOne({ where: { id: dto.categoryId } });
    if (!category) {
      throw new BadRequestException('Invalid categoryId');
    }
    // A product can stay where it is (for example to archive it), but not move into a vertical that is off.
    if (category.id !== existing.categoryId) await this.business.assertCategoryManageable(category.id);

    let subcategory: Subcategory | null = null;
    if (dto.subcategoryId) {
      subcategory = await this.subcategoriesRepo.findOne({ where: { id: dto.subcategoryId } });
      if (!subcategory || subcategory.categoryId !== category.id) {
        throw new BadRequestException('Invalid subcategoryId for the selected category');
      }
    }

    const activeSchema = subcategory?.attributeSchema?.length ? subcategory.attributeSchema : category.attributeSchema ?? [];
    const schemaOwnerName = subcategory ? `${category.name} → ${subcategory.name}` : category.name;
    this.assertCatalogueRules(schemaOwnerName, activeSchema, dto);
    this.assertHsn(dto);
    this.assertGstSlab(dto.status ?? existing.status, dto.gstRateBps === undefined ? existing.gstRateBps : dto.gstRateBps);

    return this.dataSource.transaction(async (manager) => {
      await manager.update(Product, id, {
        categoryId: category.id,
        subcategoryId: subcategory?.id ?? null,
        title: dto.title.trim(),
        brand: dto.brand.trim(),
        shortDescription: dto.shortDescription.trim(),
        description: dto.description.trim(),
        basePriceCents: dto.basePriceCents,
        compareAtCents: dto.compareAtCents ?? null,
        currency: 'INR',
        status: dto.status ?? existing.status,
        specifications: dto.specifications ?? {},
        highlights: dto.highlights ?? [],
        whatsInTheBox: dto.whatsInTheBox ?? [],
        aPlusContent: dto.aPlusContent ?? [],
        returnPolicyDays: dto.returnPolicyDays ?? existing.returnPolicyDays,
        warrantySummary: dto.warrantySummary ?? null,
        hsnCode: dto.hsnCode === undefined ? existing.hsnCode : dto.hsnCode?.trim() || null,
        gstRateBps: dto.gstRateBps === undefined ? existing.gstRateBps : dto.gstRateBps,
        isFeatured: dto.isFeatured ?? false,
        ...this.shippingProfile(dto, existing),
      });

      if (dto.images) {
        await manager.delete(ProductImage, { productId: id });
        if (dto.images.length > 0) {
          const newImages = dto.images.map((img, idx) =>
            manager.create(ProductImage, {
              productId: id,
              r2Key: img.r2Key,
              url: img.url,
              altText: img.altText || dto.title,
              sortOrder: img.sortOrder ?? idx,
              isPrimary: img.isPrimary ?? idx === 0,
            }),
          );
          await manager.save(ProductImage, newImages);
        }
      }

      const keptIds = new Set<string>();
      for (const variantDto of dto.variants) {
        const normalizedSku = variantDto.sku.trim().toUpperCase();
        const existingVariant = existing.variants.find(
          (v) => v.id === variantDto.id || v.sku === normalizedSku,
        );
        if (existingVariant) {
          keptIds.add(existingVariant.id);
          // Stock fields are intentionally not updated: warehouses own stock (WMS).
          await manager.update(ProductVariant, existingVariant.id, {
            sku: normalizedSku,
            attributes: variantDto.attributes ?? {},
            priceCents: variantDto.priceCents,
            ...this.skuOverrides(variantDto),
            lowStockThreshold: variantDto.lowStockThreshold ?? 10,
            isActive: variantDto.isActive ?? true,
          });
        } else {
          const created = await manager.save(
            ProductVariant,
            manager.create(ProductVariant, {
              productId: id,
              sku: normalizedSku,
              attributes: variantDto.attributes ?? {},
              priceCents: variantDto.priceCents,
              ...this.skuOverrides(variantDto),
              stockQuantity: 0,
              lowStockThreshold: variantDto.lowStockThreshold ?? 10,
              isActive: variantDto.isActive ?? true,
            }),
          );
          keptIds.add(created.id);
        }
      }

      for (const oldVar of existing.variants) {
        if (!keptIds.has(oldVar.id)) {
          // Deleting would cascade away warehouse stock rows for units physically on shelves.
          if (oldVar.stockQuantity > 0 || oldVar.reservedQuantity > 0) {
            throw new BadRequestException(
              `${oldVar.sku} still has ${oldVar.stockQuantity} units in warehouses; deactivate it instead of removing it`,
            );
          }
          // A SKU with stock movements or past orders keeps its history: deactivate, don't delete
          // (deleting would cascade away inventory_logs).
          const [hist] = await manager.query(
            `SELECT EXISTS (SELECT 1 FROM inventory_logs WHERE variant_id = $1)
                 OR EXISTS (SELECT 1 FROM order_items WHERE variant_id = $1) AS used`,
            [oldVar.id],
          );
          if (hist?.used) await manager.update(ProductVariant, oldVar.id, { isActive: false });
          else await manager.delete(ProductVariant, oldVar.id);
        }
      }

      return manager.findOne(Product, {
        where: { id },
        relations: ['category', 'subcategory', 'images', 'variants'],
      });
    }).catch(rethrowUnique);
  }

  async remove(id: string) {
    const existing = await this.productsRepo.findOne({ where: { id }, relations: ['variants'] });
    if (!existing) {
      throw new NotFoundException('Product not found');
    }
    // Deleting cascades to warehouse stock rows; refuse while units are physically held.
    const units = existing.variants.reduce((sum, v) => sum + v.stockQuantity, 0);
    if (units > 0) {
      throw new BadRequestException(
        `This product still has ${units} units in warehouses. Archive it (status ARCHIVED) instead of deleting it.`,
      );
    }
    await this.productsRepo.delete(id);
    return { deleted: true, id };
  }

  async addReview(slug: string, dto: CreateReviewDto, userId?: string) {
    const product = await this.productsRepo.findOne({ where: { slug, status: ProductStatus.ACTIVE } });
    await this.business.assertProductVisible(product);
    if (!product) {
      throw new NotFoundException('Product not found');
    }

    const review = await this.reviewsRepo.save(
      this.reviewsRepo.create({
        productId: product.id,
        userId: userId ?? null,
        authorName: dto.authorName.trim(),
        rating: dto.rating,
        title: dto.title.trim(),
        comment: dto.comment.trim(),
        isVerifiedBuyer: Boolean(userId),
      }),
    );

    const stats = await this.reviewsRepo
      .createQueryBuilder('r')
      .select('AVG(r.rating)', 'avg')
      .addSelect('COUNT(r.id)', 'cnt')
      .where('r.productId = :productId', { productId: product.id })
      .getRawOne<{ avg: string; cnt: string }>();

    await this.productsRepo.update(product.id, {
      avgRating: Number(stats?.avg ?? dto.rating).toFixed(2),
      reviewCount: Number(stats?.cnt ?? 1),
    });

    return review;
  }

  async addQuestion(slug: string, dto: CreateQuestionDto) {
    const product = await this.productsRepo.findOne({ where: { slug, status: ProductStatus.ACTIVE } });
    await this.business.assertProductVisible(product);
    if (!product) {
      throw new NotFoundException('Product not found');
    }

    return this.questionsRepo.save(
      this.questionsRepo.create({
        productId: product.id,
        askedBy: dto.askedBy.trim(),
        question: dto.question.trim(),
      }),
    );
  }

  /** FR-CAT-002, FR-SKU-002/003: all problems at once, so the admin can fix them in one go. */
  private assertCatalogueRules(ownerName: string, schema: CategoryAttributeField[], dto: CreateProductDto) {
    const problems = [
      ...checkProductPrice(dto.basePriceCents, dto.compareAtCents),
      ...checkSpecifications(schema, dto.specifications),
      ...checkVariants(schema, dto.variants ?? []),
    ];
    if (problems.length) {
      throw new BadRequestException(problems.map((p) => `${ownerName}: ${p}`));
    }
  }

  private skuOverrides(v: { mrpCents?: number | null; barcode?: string | null; weightGrams?: number | null; hsnCode?: string | null; hsnOverrideReason?: string | null }) {
    return {
      mrpCents: v.mrpCents ?? null,
      barcode: v.barcode?.trim() || null,
      weightGrams: v.weightGrams ?? null,
      // Left out by a client that does not know about HSN overrides: keep what is saved.
      ...(v.hsnCode !== undefined
        ? { hsnCode: v.hsnCode?.trim() || null, hsnOverrideReason: v.hsnCode?.trim() ? v.hsnOverrideReason?.trim() || null : null }
        : {}),
    };
  }

  /**
   * FR-TAX-001 (owner decision 2026-12-31): HSN/SAC is free text checked only for its format (the
   * DTO checks 4, 6 or 8 digits); the HSN master is no longer consulted. A SKU override needs a reason.
   */
  private assertHsn(dto: { variants?: Array<{ sku?: string; hsnCode?: string | null; hsnOverrideReason?: string | null }> }) {
    const problems = (dto.variants ?? [])
      .filter((v) => v.hsnCode?.trim() && !v.hsnOverrideReason?.trim())
      .map((v) => `SKU ${v.sku ?? ''}: say why it has its own HSN/SAC code.`);
    if (problems.length) throw new BadRequestException(problems);
  }

  /** FR-TAX-001: an ACTIVE product needs a GST slab, because its tax is worked out from it. Drafts may wait. */
  private assertGstSlab(status: ProductStatus, gstRateBps: number | null) {
    if (status === ProductStatus.ACTIVE && gstRateBps == null) {
      throw new BadRequestException('Choose a GST slab (0%, 5%, 12%, 18% or 28%) before making the product active, or save it as a draft.');
    }
  }

  /** FR-SKU-001: combinations for the chosen option values; existing ones are marked. Saves nothing. */
  async previewCombinations(dto: VariantCombinationsDto) {
    const category = await this.categoriesRepo.findOne({ where: { id: dto.categoryId } });
    if (!category) throw new BadRequestException('Invalid categoryId');
    let schema = category.attributeSchema ?? [];
    if (dto.subcategoryId) {
      const sub = await this.subcategoriesRepo.findOne({ where: { id: dto.subcategoryId } });
      if (!sub || sub.categoryId !== category.id) throw new BadRequestException('Invalid subcategoryId for the selected category');
      if (sub.attributeSchema?.length) schema = sub.attributeSchema;
    }
    const existing = dto.productId
      ? await this.dataSource.getRepository(ProductVariant).find({ where: { productId: dto.productId } })
      : [];
    const { combinations, problems } = generateCombinations(
      schema,
      dto.values ?? {},
      existing.map((v) => ({ sku: v.sku, attributes: v.attributes })),
      dto.skuPrefix || category.slug.slice(0, 6),
    );
    if (problems.length) throw new BadRequestException(problems);
    // A suggested code may already belong to another product: make each suggestion unique.
    const taken = new Set(
      (await this.dataSource.getRepository(ProductVariant).find({ select: { sku: true } })).map((v) => v.sku.toUpperCase()),
    );
    for (const c of combinations) {
      if (c.exists) continue;
      let sku = c.sku;
      for (let n = 2; taken.has(sku); n++) sku = `${c.sku}-${n}`;
      taken.add(sku);
      c.sku = sku;
    }
    return { combinations };
  }

  private slugify(input: string): string {
    return input
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 200);
  }

  private async ensureUniqueSlug(manager: DataSource['manager'], baseSlug: string): Promise<string> {
    let candidate = baseSlug;
    let suffix = 1;
    while (await manager.findOne(Product, { where: { slug: candidate } })) {
      candidate = `${baseSlug}-${suffix++}`;
    }
    return candidate;
  }

  /** Shipping, payment and return-policy columns from the DTO; on update, unspecified fields keep their value. */
  private shippingProfile(dto: CreateProductDto, existing?: Product) {
    return {
      deadWeightGrams: dto.deadWeightGrams ?? existing?.deadWeightGrams ?? 500,
      lengthCm: dto.lengthCm ?? existing?.lengthCm ?? 20,
      breadthCm: dto.breadthCm ?? existing?.breadthCm ?? 15,
      heightCm: dto.heightCm ?? existing?.heightCm ?? 5,
      isFragile: dto.isFragile ?? existing?.isFragile ?? false,
      // Owner decision 2027-01-01: COD off and returns + replacement on unless the admin says otherwise.
      codAllowed: dto.codAllowed ?? existing?.codAllowed ?? false,
      returnable: dto.returnable ?? existing?.returnable ?? true,
      replaceable: dto.replaceable ?? existing?.replaceable ?? true,
      minPrepDays: dto.minPrepDays ?? existing?.minPrepDays ?? 1,
    };
  }
}
