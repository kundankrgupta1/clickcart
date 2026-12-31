import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Product, WishlistItem } from '../../database/entities';
import { BusinessSettingsService } from '../business/business-settings.service';

@Injectable()
export class WishlistService {
  constructor(
    @InjectRepository(WishlistItem)
    private readonly wishlistRepo: Repository<WishlistItem>,
    @InjectRepository(Product)
    private readonly productsRepo: Repository<Product>,
    private readonly business: BusinessSettingsService,
  ) {}

  async list(userId?: string, guestToken?: string) {
    if (!userId && !guestToken) {
      return [];
    }

    const rows = await this.wishlistRepo.find({
      where: userId ? { userId } : { guestToken },
      relations: [
        'product',
        'product.category',
        'product.images',
        'product.variants',
      ],
      order: { createdAt: 'DESC' },
    });

    // FR-BIZ-001: saved items of a switched-off vertical are kept but not shown.
    const visible = new Set(await this.business.enabledCategoryIds());
    return rows.map((r) => r.product).filter((p) => p && visible.has(p.categoryId));
  }

  async toggle(productId: string, userId?: string, guestToken?: string) {
    if (!userId && !guestToken) {
      throw new BadRequestException('Either authenticated user or guestToken is required');
    }

    const product = await this.productsRepo.findOne({ where: { id: productId } });
    if (!product) {
      throw new NotFoundException('Product not found');
    }

    const where = userId ? { userId, productId } : { guestToken, productId };
    const existing = await this.wishlistRepo.findOne({ where });

    let saved: boolean;
    if (!existing) await this.business.assertProductVisible(product);
    if (existing) {
      await this.wishlistRepo.delete(existing.id);
      saved = false;
    } else {
      await this.wishlistRepo.save(
        this.wishlistRepo.create({
          userId: userId ?? null,
          guestToken: userId ? null : guestToken ?? null,
          productId,
        }),
      );
      saved = true;
    }

    const items = await this.list(userId, guestToken);
    return { saved, items };
  }

  async remove(productId: string, userId?: string, guestToken?: string) {
    if (!userId && !guestToken) {
      throw new BadRequestException('Either authenticated user or guestToken is required');
    }
    await this.wishlistRepo.delete(userId ? { userId, productId } : { guestToken, productId });
    return this.list(userId, guestToken);
  }

  async mergeGuestToUser(userId: string, guestToken: string) {
    if (!guestToken) return this.list(userId);
    const guestRows = await this.wishlistRepo.find({ where: { guestToken } });
    for (const row of guestRows) {
      const exists = await this.wishlistRepo.findOne({
        where: { userId, productId: row.productId },
      });
      if (!exists) {
        await this.wishlistRepo.save(
          this.wishlistRepo.create({ userId, guestToken: null, productId: row.productId }),
        );
      }
      await this.wishlistRepo.delete(row.id);
    }
    return this.list(userId);
  }
}
