import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import {
  Category,
  CategoryAttributeField,
  InventoryChangeType,
  InventoryLog,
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
} from './dto/product.dto';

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
      .where('product.status = :status', { status: ProductStatus.ACTIVE });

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
      qb.andWhere(
        'EXISTS (SELECT 1 FROM product_variants pv WHERE pv.product_id = product.id AND pv.is_active = TRUE AND pv.stock_quantity > pv.reserved_quantity)',
      );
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
    if (!product) {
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

  async create(dto: CreateProductDto, actorUserId?: string) {
    const category = await this.categoriesRepo.findOne({ where: { id: dto.categoryId } });
    if (!category) {
      throw new BadRequestException('Invalid categoryId');
    }

    let subcategory: Subcategory | null = null;
    if (dto.subcategoryId) {
      subcategory = await this.subcategoriesRepo.findOne({ where: { id: dto.subcategoryId } });
      if (!subcategory || subcategory.categoryId !== category.id) {
        throw new BadRequestException('Invalid subcategoryId for the selected category');
      }
    }

    const activeSchema = subcategory?.attributeSchema ?? category.attributeSchema;
    const schemaOwnerName = subcategory ? `${category.name} → ${subcategory.name}` : category.name;
    this.validateDynamicSpecifications(schemaOwnerName, activeSchema, dto.specifications);

    if (!dto.variants || dto.variants.length === 0) {
      throw new BadRequestException('At least one product variant / SKU is required');
    }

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
        returnPolicyDays: dto.returnPolicyDays ?? 30,
        warrantySummary: dto.warrantySummary ?? null,
        isFeatured: dto.isFeatured ?? false,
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
          stockQuantity: variantDto.stockQuantity,
          reservedQuantity: 0,
          lowStockThreshold: variantDto.lowStockThreshold ?? 10,
          isActive: variantDto.isActive ?? true,
        });
        const savedVariant = await manager.save(ProductVariant, variant);

        await manager.save(
          InventoryLog,
          manager.create(InventoryLog, {
            variantId: savedVariant.id,
            changeType: InventoryChangeType.INITIAL_STOCK,
            delta: savedVariant.stockQuantity,
            previousStock: 0,
            newStock: savedVariant.stockQuantity,
            reason: 'Initial SKU creation',
            actorUserId: actorUserId ?? null,
          }),
        );
      }

      return manager.findOne(Product, {
        where: { id: savedProduct.id },
        relations: ['category', 'subcategory', 'images', 'variants'],
      });
    });
  }

  async update(id: string, dto: UpdateProductDto, actorUserId?: string) {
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

    let subcategory: Subcategory | null = null;
    if (dto.subcategoryId) {
      subcategory = await this.subcategoriesRepo.findOne({ where: { id: dto.subcategoryId } });
      if (!subcategory || subcategory.categoryId !== category.id) {
        throw new BadRequestException('Invalid subcategoryId for the selected category');
      }
    }

    const activeSchema = subcategory?.attributeSchema ?? category.attributeSchema;
    const schemaOwnerName = subcategory ? `${category.name} → ${subcategory.name}` : category.name;
    this.validateDynamicSpecifications(schemaOwnerName, activeSchema, dto.specifications);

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
        returnPolicyDays: dto.returnPolicyDays ?? 30,
        warrantySummary: dto.warrantySummary ?? null,
        isFeatured: dto.isFeatured ?? false,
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
          const previousStock = existingVariant.stockQuantity;
          const nextStock = variantDto.stockQuantity;
          await manager.update(ProductVariant, existingVariant.id, {
            sku: normalizedSku,
            attributes: variantDto.attributes ?? {},
            priceCents: variantDto.priceCents,
            stockQuantity: nextStock,
            lowStockThreshold: variantDto.lowStockThreshold ?? 10,
            isActive: variantDto.isActive ?? true,
          });
          if (previousStock !== nextStock) {
            await manager.save(
              InventoryLog,
              manager.create(InventoryLog, {
                variantId: existingVariant.id,
                changeType: InventoryChangeType.MANUAL_ADJUSTMENT,
                delta: nextStock - previousStock,
                previousStock,
                newStock: nextStock,
                reason: 'Updated from product editor',
                actorUserId: actorUserId ?? null,
              }),
            );
          }
        } else {
          const created = await manager.save(
            ProductVariant,
            manager.create(ProductVariant, {
              productId: id,
              sku: normalizedSku,
              attributes: variantDto.attributes ?? {},
              priceCents: variantDto.priceCents,
              stockQuantity: variantDto.stockQuantity,
              lowStockThreshold: variantDto.lowStockThreshold ?? 10,
              isActive: variantDto.isActive ?? true,
            }),
          );
          keptIds.add(created.id);
          await manager.save(
            InventoryLog,
            manager.create(InventoryLog, {
              variantId: created.id,
              changeType: InventoryChangeType.INITIAL_STOCK,
              delta: created.stockQuantity,
              previousStock: 0,
              newStock: created.stockQuantity,
              reason: 'New variant added',
              actorUserId: actorUserId ?? null,
            }),
          );
        }
      }

      for (const oldVar of existing.variants) {
        if (!keptIds.has(oldVar.id)) {
          await manager.delete(ProductVariant, oldVar.id);
        }
      }

      return manager.findOne(Product, {
        where: { id },
        relations: ['category', 'subcategory', 'images', 'variants'],
      });
    });
  }

  async remove(id: string) {
    const existing = await this.productsRepo.findOne({ where: { id } });
    if (!existing) {
      throw new NotFoundException('Product not found');
    }
    await this.productsRepo.delete(id);
    return { deleted: true, id };
  }

  async addReview(slug: string, dto: CreateReviewDto, userId?: string) {
    const product = await this.productsRepo.findOne({ where: { slug } });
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
    const product = await this.productsRepo.findOne({ where: { slug } });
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

  private validateDynamicSpecifications(
    ownerName: string,
    schema: CategoryAttributeField[],
    specs: Record<string, unknown>,
  ) {
    const missingRequired: string[] = [];
    for (const field of schema) {
      if (field.variantAxis) continue;
      if (field.required) {
        const val = specs?.[field.key];
        if (val === undefined || val === null || String(val).trim() === '') {
          missingRequired.push(field.label);
        }
      }
    }
    if (missingRequired.length > 0) {
      throw new BadRequestException(
        `Missing required specifications for ${ownerName}: ${missingRequired.join(', ')}`,
      );
    }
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
}
