import { BadRequestException, Injectable } from '@nestjs/common';
import { DataSource, EntityManager, In } from 'typeorm';
import { Category, Product, ProductVariant, Subcategory, Warehouse } from '../../database/entities';
import { InventoryChangeType, ProductStatus } from '../../database/entities/enums';
import { BusinessSettingsService } from '../business/business-settings.service';
import { WarehouseStockService } from '../fulfillment/warehouse-stock.service';
import { CategoryRef, ImportPlan, planImport, PlannedProduct, shortDescriptionOf } from './import-rules';
import { ProductImportDto } from './product-import.dto';

export interface CreatedProduct {
  productId: string;
  title: string;
  status: 'ACTIVE' | 'DRAFT';
  skus: string[];
  units: number;
}

/**
 * FR-CAT-IMPORT: bulk product import. `validate` saves nothing; `commit` checks again and creates
 * each product in its own transaction, so one failing product never undoes the others. Stock goes
 * into the chosen warehouse through WarehouseStockService (one ledger row per SKU, reference
 * product_import), like any other receipt.
 */
@Injectable()
export class ProductImportService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly business: BusinessSettingsService,
    private readonly stock: WarehouseStockService,
  ) {}

  async validate(dto: ProductImportDto): Promise<ImportPlan & { warehouse: { id: string; code: string; name: string } | null }> {
    const warehouse = await this.warehouse(dto.warehouseId);
    const plan = await this.plan(dto, this.dataSource.manager);
    return { ...plan, warehouse };
  }

  async commit(dto: ProductImportDto, adminId: string | null) {
    const warehouse = await this.warehouse(dto.warehouseId);
    const plan = await this.plan(dto, this.dataSource.manager);
    const created: CreatedProduct[] = [];
    for (const product of plan.products) {
      try {
        created.push(await this.dataSource.transaction((m) => this.createProduct(m, product, warehouse?.id ?? null, adminId)));
      } catch (e) {
        const message = e instanceof Error ? e.message : String(e);
        for (const row of product.rows) {
          const r = plan.rows.find((x) => x.rowNumber === row.rowNumber)!;
          r.status = 'ERROR';
          r.errors.push(`Not imported: ${uniqueMessage(message)}`);
        }
      }
    }
    const imported = new Set(created.flatMap((c) => c.skus));
    const validRows = plan.rows.filter((r) => r.status === 'OK').length;
    return {
      ...plan,
      warehouse,
      created,
      summary: {
        ...plan.summary,
        validRows,
        errorRows: plan.rows.length - validRows,
        products: created.length,
        active: created.filter((c) => c.status === 'ACTIVE').length,
        drafts: created.filter((c) => c.status === 'DRAFT').length,
        units: created.reduce((n, c) => n + c.units, 0),
        skus: imported.size,
      },
    };
  }

  /** Blank import template columns, in order, with one example row (also served to the admin). */
  template() {
    return {
      columns: ['Product Title', 'Category', 'Brand', 'SKU', 'Selling Price (GST-inclusive)', 'MRP', 'Stock Quantity', 'HSN/SAC Code', 'GST Slab', 'Description', 'Attributes'],
      example: ['Cotton Crew-Neck T-Shirt', 'Clothing', 'Acme Wear', 'ACME-TEE-BLK-M', '599', '899', '25', '6109', '5%', '100% cotton, regular fit.', 'Size: M; Colour: Black'],
    };
  }

  private async warehouse(id: string | undefined) {
    if (!id) return null;
    const w = await this.dataSource.getRepository(Warehouse).findOne({ where: { id } });
    if (!w) throw new BadRequestException('Warehouse not found');
    if (!w.isActive) throw new BadRequestException(`${w.code} is not active`);
    return { id: w.id, code: w.code, name: w.name };
  }

  private async plan(dto: ProductImportDto, m: EntityManager): Promise<ImportPlan> {
    const [categories, subcategories] = await Promise.all([m.find(Category), m.find(Subcategory)]);
    const refs: CategoryRef[] = await Promise.all(
      categories.map(async (c) => ({
        id: c.id,
        name: c.name,
        slug: c.slug,
        enabled: await this.business.isCategoryEnabled(c.id),
        attributeSchema: c.attributeSchema ?? [],
        subcategories: subcategories
          .filter((s) => s.categoryId === c.id)
          .map((s) => ({ id: s.id, name: s.name, slug: s.slug, attributeSchema: s.attributeSchema ?? [] })),
      })),
    );
    const skus = [...new Set(dto.rows.map((r) => (r.sku ?? '').trim().toUpperCase()).filter(Boolean))];
    const existing = skus.length
      ? await m.getRepository(ProductVariant).find({ select: ['sku'], where: { sku: In(skus) } })
      : [];
    return planImport(dto.rows, refs, new Set(existing.map((v) => v.sku.toUpperCase())), {
      warehouseChosen: Boolean(dto.warehouseId),
      publishComplete: dto.publishComplete ?? true,
    });
  }

  private async createProduct(m: EntityManager, p: PlannedProduct, warehouseId: string | null, adminId: string | null): Promise<CreatedProduct> {
    const product = await m.save(
      Product,
      m.create(Product, {
        categoryId: p.categoryId,
        subcategoryId: p.subcategoryId,
        title: p.title,
        slug: await uniqueSlug(m, `${p.brand}-${p.title}`),
        brand: p.brand,
        shortDescription: shortDescriptionOf(p.description, p.title),
        description: p.description,
        basePriceCents: p.basePriceCents,
        compareAtCents: p.compareAtCents,
        currency: 'INR',
        status: p.status === 'ACTIVE' ? ProductStatus.ACTIVE : ProductStatus.DRAFT,
        specifications: p.specifications,
        highlights: [],
        whatsInTheBox: [],
        aPlusContent: [],
        returnPolicyDays: 7,
        returnable: true,
        replaceable: true,
        warrantySummary: null,
        hsnCode: p.hsnCode,
        gstRateBps: p.gstRateBps,
        isFeatured: false,
        // Shipping profile defaults, as for a product created in the editor; review per product.
        deadWeightGrams: 500,
        lengthCm: 20,
        breadthCm: 15,
        heightCm: 5,
        isFragile: false,
        codAllowed: false,
        minPrepDays: 1,
      }),
    );
    let units = 0;
    for (const row of p.rows) {
      const variant = await m.save(
        ProductVariant,
        m.create(ProductVariant, {
          productId: product.id,
          sku: row.sku,
          attributes: row.variantAttributes,
          priceCents: row.priceCents,
          mrpCents: row.mrpCents,
          stockQuantity: 0,
          reservedQuantity: 0,
          lowStockThreshold: 10,
          isActive: true,
        }),
      );
      if (row.stockQty > 0 && warehouseId) {
        await this.stock.adjust(m, warehouseId, variant.id, row.stockQty, {
          reason: `Bulk product import, row ${row.rowNumber}`,
          actorAdminId: adminId,
          referenceType: 'product_import',
          referenceId: product.id,
          changeType: InventoryChangeType.RESTOCK,
        });
        units += row.stockQty;
      }
    }
    return { productId: product.id, title: p.title, status: p.status, skus: p.rows.map((r) => r.sku), units };
  }
}

async function uniqueSlug(m: EntityManager, input: string) {
  const base = input.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 200) || 'product';
  let candidate = base;
  for (let i = 1; await m.findOne(Product, { where: { slug: candidate }, select: ['id'] }); i++) candidate = `${base}-${i}`;
  return candidate;
}

/** A unique-key clash from a SKU saved by someone else meanwhile reads better as plain words. */
function uniqueMessage(message: string) {
  if (/duplicate key/i.test(message) && /sku/i.test(message)) return 'one of its SKUs was saved by someone else meanwhile';
  return message;
}
