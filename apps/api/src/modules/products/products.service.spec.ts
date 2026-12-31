import { BadRequestException } from '@nestjs/common';
import { ProductsService } from './products.service';
import { CORE_CATEGORIES } from '../categories/category-schemas';

describe('ProductsService dynamic category & subcategory specification validation', () => {
  const booksDef = CORE_CATEGORIES.find((c) => c.slug === 'books')!;
  const clothingDef = CORE_CATEGORIES.find((c) => c.slug === 'clothing')!;
  const sareesDef = clothingDef.subcategories.find((s) => s.slug === 'sarees')!;

  const mockDataSource = {
    transaction: jest.fn((fn) =>
      fn({
        findOne: jest.fn().mockResolvedValue(null),
        create: jest.fn((_e, data) => data),
        save: jest.fn(async (_e, data) => ({ id: 'saved-1', ...data })),
      }),
    ),
  } as any;
  const mockRepo = { findOne: jest.fn(), createQueryBuilder: jest.fn() } as any;
  // Every vertical switched on (FR-BIZ-001 is tested in business-settings.spec.ts).
  const enabledVerticals = { assertCategoryManageable: jest.fn().mockResolvedValue(undefined) } as any;


  it('rejects Books product missing required ISBN / Author / Pages', async () => {
    const categoriesRepo = {
      findOne: jest.fn().mockResolvedValue({ id: 'cat-books', ...booksDef }),
    } as any;
    const subcategoriesRepo = { findOne: jest.fn() } as any;
    const service = new ProductsService(
      mockDataSource,
      mockRepo,
      categoriesRepo,
      subcategoriesRepo,
      mockRepo,
      mockRepo,
      enabledVerticals,
    );

    await expect(
      service.create({
        categoryId: 'cat-books',
        title: 'Clean Code',
        brand: 'Prentice Hall',
        shortDescription: 'Software craftsmanship',
        description: 'Full description',
        basePriceCents: 149900,
        specifications: { author: 'Robert C. Martin' },
        variants: [{ sku: 'BK-01', attributes: { format: 'Hardcover' }, priceCents: 149900, stockQuantity: 10 }],
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('validates Saree product using Saree subcategory schema without XS/M/L size', async () => {
    const categoriesRepo = {
      findOne: jest.fn().mockResolvedValue({ id: 'cat-clothing', ...clothingDef }),
    } as any;
    const subcategoriesRepo = {
      findOne: jest.fn().mockResolvedValue({
        id: 'sub-sarees',
        categoryId: 'cat-clothing',
        ...sareesDef,
      }),
    } as any;
    const service = new ProductsService(
      mockDataSource,
      mockRepo,
      categoriesRepo,
      subcategoriesRepo,
      mockRepo,
      mockRepo,
      enabledVerticals,
    );

    await expect(
      service.create({
        categoryId: 'cat-clothing',
        subcategoryId: 'sub-sarees',
        title: 'Embellished Sequinned Saree',
        brand: 'Sangria',
        shortDescription: 'Sequinned georgette saree with unstitched blouse piece',
        description: 'Full description',
        basePriceCents: 249900,
        gstRateBps: 500,
        specifications: {
          fabric: 'Georgette',
          blousePiece: 'Included (Unstitched 0.8m)',
          ornamentation: 'Sequinned',
          occasion: 'Festive & Wedding',
          careInstructions: 'Dry Clean Only',
        },
        variants: [
          {
            sku: 'SAR-BLK-FS',
            attributes: { color: 'Black', size: 'Free Size (5.5m + 0.8m Blouse)' },
            priceCents: 249900,
            stockQuantity: 15,
          },
        ],
      }),
    ).resolves.toBeDefined();

    // FR-TAX-001: an ACTIVE product needs a GST slab; a draft may be saved without one.
    const saree = (over: Record<string, unknown>) => ({
      categoryId: 'cat-clothing',
      subcategoryId: 'sub-sarees',
      title: 'Plain Saree',
      brand: 'Sangria',
      shortDescription: 'Saree',
      description: 'Full description',
      basePriceCents: 99900,
      specifications: { fabric: 'Georgette', blousePiece: 'Included (Unstitched 0.8m)', ornamentation: 'Sequinned', occasion: 'Festive & Wedding', careInstructions: 'Dry Clean Only' },
      variants: [{ sku: 'SAR-PLN-FS', attributes: { color: 'Black', size: 'Free Size (5.5m + 0.8m Blouse)' }, priceCents: 99900 }],
      ...over,
    }) as any;
    await expect(service.create(saree({}))).rejects.toThrow(/Choose a GST slab/);
    await expect(service.create(saree({ status: 'DRAFT' }))).resolves.toBeDefined();
  });
});
