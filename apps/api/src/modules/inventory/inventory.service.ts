import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { InventoryLog, ProductVariant } from '../../database/entities';

@Injectable()
export class InventoryService {
  constructor(
    @InjectRepository(ProductVariant)
    private readonly variantsRepo: Repository<ProductVariant>,
    @InjectRepository(InventoryLog)
    private readonly logsRepo: Repository<InventoryLog>,
  ) {}

  async getLowStockAlerts() {
    const variants = await this.variantsRepo
      .createQueryBuilder('variant')
      .leftJoinAndSelect('variant.product', 'product')
      .leftJoinAndSelect('product.category', 'category')
      .where('variant.isActive = TRUE')
      .andWhere('(variant.stockQuantity - variant.reservedQuantity) <= variant.lowStockThreshold')
      .orderBy('(variant.stockQuantity - variant.reservedQuantity)', 'ASC')
      .getMany();

    return variants.map((v) => ({
      variantId: v.id,
      sku: v.sku,
      attributes: v.attributes,
      stockQuantity: v.stockQuantity,
      reservedQuantity: v.reservedQuantity,
      availableQuantity: Math.max(0, v.stockQuantity - v.reservedQuantity),
      lowStockThreshold: v.lowStockThreshold,
      severity: v.stockQuantity - v.reservedQuantity <= 0 ? 'OUT_OF_STOCK' : 'LOW_STOCK',
      product: {
        id: v.product.id,
        title: v.product.title,
        slug: v.product.slug,
        brand: v.product.brand,
        categoryName: v.product.category?.name ?? '',
      },
    }));
  }

  async getRecentLogs(limit = 50) {
    return this.logsRepo.find({
      relations: ['variant', 'variant.product'],
      order: { createdAt: 'DESC' },
      take: limit,
    });
  }
}
