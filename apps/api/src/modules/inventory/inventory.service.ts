import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import {
  InventoryChangeType,
  InventoryLog,
  ProductVariant,
} from '../../database/entities';
import { RestockVariantDto } from './dto/inventory.dto';

@Injectable()
export class InventoryService {
  constructor(
    private readonly dataSource: DataSource,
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

  async restockVariant(dto: RestockVariantDto, actorUserId?: string) {
    return this.dataSource.transaction(async (manager) => {
      const variant = await manager.findOne(ProductVariant, {
        where: { id: dto.variantId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!variant) {
        throw new NotFoundException('Product variant not found');
      }

      const previousStock = variant.stockQuantity;
      variant.stockQuantity += dto.addedQuantity;
      const saved = await manager.save(ProductVariant, variant);

      await manager.save(
        InventoryLog,
        manager.create(InventoryLog, {
          variantId: saved.id,
          changeType: InventoryChangeType.RESTOCK,
          delta: dto.addedQuantity,
          previousStock,
          newStock: saved.stockQuantity,
          reason: dto.reason || 'Admin manual restock',
          actorUserId: actorUserId ?? null,
        }),
      );

      return saved;
    });
  }

  async getRecentLogs(limit = 50) {
    return this.logsRepo.find({
      relations: ['variant', 'variant.product'],
      order: { createdAt: 'DESC' },
      take: limit,
    });
  }
}
