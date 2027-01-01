import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { sellableByVariant } from '../fulfillment/sellable-stock';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Cart, CartItem, ProductStatus, ProductVariant } from '../../database/entities';
import { BusinessSettingsService } from '../business/business-settings.service';
import { UpsertCartItemDto } from './dto/cart.dto';

@Injectable()
export class CartService {
  constructor(
    @InjectRepository(Cart)
    private readonly cartsRepo: Repository<Cart>,
    @InjectRepository(CartItem)
    private readonly cartItemsRepo: Repository<CartItem>,
    @InjectRepository(ProductVariant)
    private readonly variantsRepo: Repository<ProductVariant>,
    private readonly business: BusinessSettingsService,
  ) {}

  async getOrCreateCart(userId?: string, guestToken?: string): Promise<Cart> {
    if (!userId && !guestToken) {
      throw new BadRequestException('Either authenticated user or guestToken is required');
    }

    let cart = await this.cartsRepo.findOne({
      where: userId ? { userId } : { guestToken },
      relations: ['items', 'items.variant', 'items.variant.product', 'items.variant.product.images'],
    });

    if (!cart) {
      cart = await this.cartsRepo.save(
        this.cartsRepo.create({
          userId: userId ?? null,
          guestToken: userId ? null : guestToken ?? null,
          currency: 'INR',
        }),
      );
      cart.items = [];
    }

    // FR-BIZ-001: items of a switched-off vertical are hidden, not deleted; they come back if it is
    // switched on again. Checkout refuses them as well (OrdersService).
    const visible = new Set(await this.business.enabledCategoryIds());
    cart.items = (cart.items ?? []).filter((i) => visible.has(i.variant?.product?.categoryId));
    return cart;
  }

  async addOrUpdateItem(dto: UpsertCartItemDto, userId?: string) {
    const variant = await this.variantsRepo.findOne({ where: { id: dto.variantId }, relations: ['product'] });
    if (
      !variant ||
      !variant.isActive ||
      variant.product?.status !== ProductStatus.ACTIVE ||
      !(await this.business.isCategoryEnabled(variant.product.categoryId))
    ) {
      throw new NotFoundException('Product variant not found');
    }
    // Only stock in warehouses that can dispatch (owner decision 2027-01-01).
    const sellable = (await sellableByVariant(this.variantsRepo.manager, [variant.id])).get(variant.id);
    const available = Math.max(0, (sellable?.stock ?? 0) - (sellable?.reserved ?? 0));
    if (dto.quantity > available) {
      throw new BadRequestException(`Only ${available} unit(s) available in stock`);
    }

    const cart = await this.getOrCreateCart(userId, dto.guestToken);
    const existing = await this.cartItemsRepo.findOne({
      where: { cartId: cart.id, variantId: dto.variantId },
    });

    if (existing) {
      existing.quantity = dto.quantity;
      await this.cartItemsRepo.save(existing);
    } else {
      await this.cartItemsRepo.save(
        this.cartItemsRepo.create({
          cartId: cart.id,
          variantId: dto.variantId,
          quantity: dto.quantity,
        }),
      );
    }

    return this.getOrCreateCart(userId, dto.guestToken);
  }

  async removeItem(variantId: string, userId?: string, guestToken?: string) {
    const cart = await this.getOrCreateCart(userId, guestToken);
    await this.cartItemsRepo.delete({ cartId: cart.id, variantId });
    return this.getOrCreateCart(userId, guestToken);
  }
}
