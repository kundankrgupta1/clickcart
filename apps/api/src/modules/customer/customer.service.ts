import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, In, Repository } from 'typeorm';
import * as bcrypt from 'bcryptjs';
import {
  Cart,
  Order,
  Product,
  ProductStatus,
  User,
  UserAddress,
  UserGiftCard,
  UserPaymentMethod,
  UserProductActivity,
  WishlistItem,
} from '../../database/entities';
import {
  ChangePasswordDto,
  CloseAccountDto,
  CreatePaymentMethodDto,
  IssueGiftCardDto,
  RedeemGiftCardDto,
  UpdateCustomerProfileDto,
  UpsertAddressDto,
} from './dto/customer.dto';

@Injectable()
export class CustomerService {
  constructor(
    private readonly dataSource: DataSource,
    @InjectRepository(User)
    private readonly usersRepo: Repository<User>,
    @InjectRepository(UserAddress)
    private readonly addressesRepo: Repository<UserAddress>,
    @InjectRepository(UserPaymentMethod)
    private readonly paymentsRepo: Repository<UserPaymentMethod>,
    @InjectRepository(UserGiftCard)
    private readonly giftCardsRepo: Repository<UserGiftCard>,
    @InjectRepository(UserProductActivity)
    private readonly activityRepo: Repository<UserProductActivity>,
    @InjectRepository(Order)
    private readonly ordersRepo: Repository<Order>,
    @InjectRepository(Product)
    private readonly productsRepo: Repository<Product>,
    @InjectRepository(WishlistItem)
    private readonly wishlistRepo: Repository<WishlistItem>,
  ) {}

  private async getActiveUserOrThrow(userId: string): Promise<User> {
    const user = await this.usersRepo.findOne({ where: { id: userId } });
    if (!user || !user.isActive) {
      throw new UnauthorizedException('Account not found or closed');
    }
    return user;
  }

  async getSummary(userId: string) {
    const user = await this.getActiveUserOrThrow(userId);
    const [ordersCount, addressesCount, paymentMethodsCount, giftCards, wishlistCount, activityCount] =
      await Promise.all([
        this.ordersRepo.count({ where: { userId } }),
        this.addressesRepo.count({ where: { userId } }),
        this.paymentsRepo.count({ where: { userId } }),
        this.giftCardsRepo.find({ where: { redeemedByUserId: userId, isActive: true } }),
        this.wishlistRepo.count({ where: { userId } }),
        this.activityRepo.count({ where: { userId } }),
      ]);

    const giftCardBalanceCents = giftCards
      .filter((gc) => gc.expiresAt > new Date())
      .reduce((sum, gc) => sum + gc.balanceCents, 0);

    return {
      user: {
        id: user.id,
        email: user.email,
        fullName: user.fullName,
        phone: user.phone,
        role: user.role,
        createdAt: user.createdAt,
      },
      stats: {
        ordersCount,
        addressesCount,
        paymentMethodsCount,
        giftCardBalanceCents,
        wishlistCount,
        activityCount,
      },
    };
  }

  async updateProfile(userId: string, dto: UpdateCustomerProfileDto) {
    const user = await this.getActiveUserOrThrow(userId);
    const nextEmail = dto.email ? dto.email.trim().toLowerCase() : user.email;
    if (nextEmail !== user.email) {
      const taken = await this.usersRepo.findOne({ where: { email: nextEmail } });
      if (taken && taken.id !== user.id) {
        throw new ConflictException('That email is already linked to another account');
      }
      user.email = nextEmail;
    }

    user.fullName = dto.fullName.trim();
    user.phone = dto.phone !== undefined ? dto.phone.trim() || null : user.phone;
    const saved = await this.usersRepo.save(user);

    return {
      id: saved.id,
      email: saved.email,
      fullName: saved.fullName,
      phone: saved.phone,
      role: saved.role,
    };
  }

  async changePassword(userId: string, dto: ChangePasswordDto) {
    const user = await this.usersRepo
      .createQueryBuilder('user')
      .addSelect('user.passwordHash')
      .where('user.id = :id', { id: userId })
      .getOne();

    if (!user || !user.isActive) {
      throw new UnauthorizedException('Account not found or closed');
    }

    const valid = await bcrypt.compare(dto.currentPassword, user.passwordHash);
    if (!valid) {
      throw new BadRequestException('Current password is incorrect');
    }
    if (dto.currentPassword === dto.newPassword) {
      throw new BadRequestException('New password must differ from current password');
    }

    user.passwordHash = await bcrypt.hash(dto.newPassword, 10);
    await this.usersRepo.save(user);
    return { updated: true };
  }

  async closeAccount(userId: string, dto: CloseAccountDto) {
    if (dto.confirmText.trim().toUpperCase() !== 'CLOSE') {
      throw new BadRequestException('Type CLOSE to confirm permanent account closure');
    }

    const user = await this.usersRepo
      .createQueryBuilder('user')
      .addSelect('user.passwordHash')
      .where('user.id = :id', { id: userId })
      .getOne();

    if (!user || !user.isActive) {
      throw new UnauthorizedException('Account is already closed');
    }

    const valid = await bcrypt.compare(dto.password, user.passwordHash);
    if (!valid) {
      throw new BadRequestException('Incorrect password — account closure aborted');
    }

    await this.dataSource.transaction(async (manager) => {
      await manager.delete(UserAddress, { userId });
      await manager.delete(UserPaymentMethod, { userId });
      await manager.delete(UserProductActivity, { userId });
      await manager.delete(WishlistItem, { userId });
      await manager.delete(Cart, { userId });
      await manager.update(
        UserGiftCard,
        { redeemedByUserId: userId },
        { isActive: false, balanceCents: 0 },
      );

      user.isActive = false;
      user.fullName = 'Closed Account';
      user.phone = null;
      user.email = `closed-${user.id}@closed.clickcart`;
      await manager.save(User, user);
    });

    return { closed: true };
  }

  // -------------------- ADDRESSES --------------------
  async listAddresses(userId: string) {
    await this.getActiveUserOrThrow(userId);
    return this.addressesRepo.find({
      where: { userId },
      order: { isDefault: 'DESC', createdAt: 'DESC' },
    });
  }

  async addAddress(userId: string, dto: UpsertAddressDto) {
    await this.getActiveUserOrThrow(userId);
    return this.dataSource.transaction(async (manager) => {
      const existingCount = await manager.count(UserAddress, { where: { userId } });
      const makeDefault = Boolean(dto.isDefault) || existingCount === 0;
      if (makeDefault) {
        await manager.update(UserAddress, { userId }, { isDefault: false });
      }
      const created = manager.create(UserAddress, {
        userId,
        label: dto.label?.trim() || 'Home',
        fullName: dto.fullName.trim(),
        phone: dto.phone.trim(),
        addressLine1: dto.addressLine1.trim(),
        addressLine2: dto.addressLine2?.trim() || null,
        city: dto.city.trim(),
        stateProvince: dto.stateProvince.trim(),
        postalCode: dto.postalCode?.trim() || null,
        countryCode: (dto.countryCode || 'IN').toUpperCase().slice(0, 2),
        isDefault: makeDefault,
      });
      return manager.save(UserAddress, created);
    });
  }

  async updateAddress(userId: string, addressId: string, dto: UpsertAddressDto) {
    await this.getActiveUserOrThrow(userId);
    return this.dataSource.transaction(async (manager) => {
      const addr = await manager.findOne(UserAddress, { where: { id: addressId, userId } });
      if (!addr) {
        throw new NotFoundException('Address not found');
      }
      if (dto.isDefault) {
        await manager.update(UserAddress, { userId }, { isDefault: false });
      }
      addr.label = dto.label?.trim() || addr.label;
      addr.fullName = dto.fullName.trim();
      addr.phone = dto.phone.trim();
      addr.addressLine1 = dto.addressLine1.trim();
      addr.addressLine2 = dto.addressLine2?.trim() || null;
      addr.city = dto.city.trim();
      addr.stateProvince = dto.stateProvince.trim();
      addr.postalCode = dto.postalCode?.trim() || null;
      addr.countryCode = (dto.countryCode || addr.countryCode).toUpperCase().slice(0, 2);
      if (dto.isDefault !== undefined) {
        addr.isDefault = dto.isDefault;
      }
      return manager.save(UserAddress, addr);
    });
  }

  async setDefaultAddress(userId: string, addressId: string) {
    await this.getActiveUserOrThrow(userId);
    return this.dataSource.transaction(async (manager) => {
      const addr = await manager.findOne(UserAddress, { where: { id: addressId, userId } });
      if (!addr) {
        throw new NotFoundException('Address not found');
      }
      await manager.update(UserAddress, { userId }, { isDefault: false });
      addr.isDefault = true;
      await manager.save(UserAddress, addr);
      return manager.find(UserAddress, {
        where: { userId },
        order: { isDefault: 'DESC', createdAt: 'DESC' },
      });
    });
  }

  async deleteAddress(userId: string, addressId: string) {
    await this.getActiveUserOrThrow(userId);
    return this.dataSource.transaction(async (manager) => {
      const addr = await manager.findOne(UserAddress, { where: { id: addressId, userId } });
      if (!addr) {
        throw new NotFoundException('Address not found');
      }
      await manager.delete(UserAddress, { id: addressId, userId });
      if (addr.isDefault) {
        const next = await manager.findOne(UserAddress, {
          where: { userId },
          order: { createdAt: 'DESC' },
        });
        if (next) {
          next.isDefault = true;
          await manager.save(UserAddress, next);
        }
      }
      return { deleted: true };
    });
  }

  // -------------------- SAVED PAYMENT OPTIONS --------------------
  async listPaymentMethods(userId: string) {
    await this.getActiveUserOrThrow(userId);
    return this.paymentsRepo.find({
      where: { userId },
      order: { isDefault: 'DESC', createdAt: 'DESC' },
    });
  }

  async addPaymentMethod(userId: string, dto: CreatePaymentMethodDto) {
    await this.getActiveUserOrThrow(userId);

    if (dto.type === 'CARD' && (!dto.last4 || !dto.cardBrand || !dto.expiryMonth || !dto.expiryYear)) {
      throw new BadRequestException('Card brand, last 4 digits, and expiry date are required for Card');
    }
    if (dto.type === 'UPI' && (!dto.upiId || !dto.upiId.includes('@'))) {
      throw new BadRequestException('Enter a valid UPI ID (e.g. name@okicici)');
    }
    if (dto.type === 'NETBANKING' && !dto.bankName?.trim()) {
      throw new BadRequestException('Bank name is required for NetBanking');
    }

    return this.dataSource.transaction(async (manager) => {
      const existingCount = await manager.count(UserPaymentMethod, { where: { userId } });
      const makeDefault = Boolean(dto.isDefault) || existingCount === 0;
      if (makeDefault) {
        await manager.update(UserPaymentMethod, { userId }, { isDefault: false });
      }
      const entity = manager.create(UserPaymentMethod, {
        userId,
        type: dto.type,
        label: dto.label.trim(),
        cardBrand: dto.type === 'CARD' ? dto.cardBrand?.trim() || null : null,
        last4: dto.type === 'CARD' ? dto.last4?.trim() || null : null,
        expiryMonth: dto.type === 'CARD' ? dto.expiryMonth ?? null : null,
        expiryYear: dto.type === 'CARD' ? dto.expiryYear ?? null : null,
        cardholderName: dto.type === 'CARD' ? dto.cardholderName?.trim() || null : null,
        upiId: dto.type === 'UPI' ? dto.upiId?.trim().toLowerCase() || null : null,
        bankName: dto.type === 'NETBANKING' ? dto.bankName?.trim() || null : null,
        isDefault: makeDefault,
      });
      return manager.save(UserPaymentMethod, entity);
    });
  }

  async setDefaultPaymentMethod(userId: string, methodId: string) {
    await this.getActiveUserOrThrow(userId);
    return this.dataSource.transaction(async (manager) => {
      const method = await manager.findOne(UserPaymentMethod, { where: { id: methodId, userId } });
      if (!method) {
        throw new NotFoundException('Payment option not found');
      }
      await manager.update(UserPaymentMethod, { userId }, { isDefault: false });
      method.isDefault = true;
      await manager.save(UserPaymentMethod, method);
      return manager.find(UserPaymentMethod, {
        where: { userId },
        order: { isDefault: 'DESC', createdAt: 'DESC' },
      });
    });
  }

  async deletePaymentMethod(userId: string, methodId: string) {
    await this.getActiveUserOrThrow(userId);
    return this.dataSource.transaction(async (manager) => {
      const method = await manager.findOne(UserPaymentMethod, { where: { id: methodId, userId } });
      if (!method) {
        throw new NotFoundException('Payment option not found');
      }
      await manager.delete(UserPaymentMethod, { id: methodId, userId });
      if (method.isDefault) {
        const next = await manager.findOne(UserPaymentMethod, {
          where: { userId },
          order: { createdAt: 'DESC' },
        });
        if (next) {
          next.isDefault = true;
          await manager.save(UserPaymentMethod, next);
        }
      }
      return { deleted: true };
    });
  }

  // -------------------- GIFT CARDS --------------------
  async listGiftCards(userId: string) {
    await this.getActiveUserOrThrow(userId);
    const cards = await this.giftCardsRepo.find({
      where: { redeemedByUserId: userId },
      order: { createdAt: 'DESC' },
    });
    const now = new Date();
    const totalBalanceCents = cards
      .filter((c) => c.isActive && c.expiresAt > now)
      .reduce((sum, c) => sum + c.balanceCents, 0);

    return { totalBalanceCents, cards };
  }

  async redeemGiftCard(userId: string, dto: RedeemGiftCardDto) {
    await this.getActiveUserOrThrow(userId);
    const normalized = dto.code.trim().toUpperCase();
    const card = await this.giftCardsRepo.findOne({ where: { code: normalized } });
    if (!card || !card.isActive) {
      throw new NotFoundException('Gift card code not found or inactive');
    }
    if (card.expiresAt <= new Date()) {
      throw new BadRequestException('This gift card has expired');
    }
    if (card.balanceCents <= 0) {
      throw new BadRequestException('Gift card balance is already exhausted');
    }
    if (card.redeemedByUserId === userId) {
      throw new BadRequestException('This gift card is already added to your wallet');
    }
    if (card.redeemedByUserId && card.redeemedByUserId !== userId) {
      throw new ConflictException('This gift card has already been redeemed by another account');
    }

    card.redeemedByUserId = userId;
    card.redeemedAt = new Date();
    await this.giftCardsRepo.save(card);
    return this.listGiftCards(userId);
  }

  async issueGiftCard(userId: string, dto: IssueGiftCardDto) {
    await this.getActiveUserOrThrow(userId);
    const randomCode = `CC-GIFT-${Math.random().toString(36).substring(2, 6).toUpperCase()}-${Math.random()
      .toString(36)
      .substring(2, 6)
      .toUpperCase()}`;
    const amountCents = dto.amountInr * 100;
    const expiresAt = new Date();
    expiresAt.setFullYear(expiresAt.getFullYear() + 1);

    const autoRedeem = dto.autoRedeem ?? true;
    const card = await this.giftCardsRepo.save(
      this.giftCardsRepo.create({
        code: randomCode,
        originalAmountCents: amountCents,
        balanceCents: amountCents,
        currency: 'INR',
        note: dto.note?.trim() || 'Clickcart E-Gift Card',
        redeemedByUserId: autoRedeem ? userId : null,
        redeemedAt: autoRedeem ? new Date() : null,
        expiresAt,
        isActive: true,
      }),
    );

    const wallet = await this.listGiftCards(userId);
    return { issuedCard: card, ...wallet };
  }

  // -------------------- BUY AGAIN (LAST 3 ORDERS ONLY) --------------------
  async getBuyAgainSuggestions(userId: string) {
    await this.getActiveUserOrThrow(userId);
    const recentOrders = await this.ordersRepo.find({
      where: { userId },
      relations: ['items'],
      order: { createdAt: 'DESC' },
      take: 3,
    });

    if (recentOrders.length === 0) {
      return [];
    }

    const metaByProductId = new Map<
      string,
      { lastOrderedAt: Date; lastOrderNumber: string; orderNumbers: Set<string> }
    >();

    for (const order of recentOrders) {
      for (const item of order.items || []) {
        if (!item.productId) continue;
        const existing = metaByProductId.get(item.productId);
        if (!existing) {
          metaByProductId.set(item.productId, {
            lastOrderedAt: order.createdAt,
            lastOrderNumber: order.orderNumber,
            orderNumbers: new Set([order.orderNumber]),
          });
        } else {
          existing.orderNumbers.add(order.orderNumber);
        }
      }
    }

    const productIds = Array.from(metaByProductId.keys());
    if (productIds.length === 0) {
      return [];
    }

    const products = await this.productsRepo.find({
      where: { id: In(productIds), status: ProductStatus.ACTIVE },
      relations: ['category', 'images', 'variants'],
    });
    const productMap = new Map(products.map((p) => [p.id, p]));

    return productIds
      .map((id) => {
        const product = productMap.get(id);
        const meta = metaByProductId.get(id)!;
        if (!product) return null;
        return {
          product,
          lastOrderedAt: meta.lastOrderedAt,
          lastOrderNumber: meta.lastOrderNumber,
          timesOrderedInLast3: meta.orderNumbers.size,
        };
      })
      .filter((entry): entry is NonNullable<typeof entry> => entry !== null);
  }

  // -------------------- RECENT ACTIVITIES (MOST VISITED PRODUCTS) --------------------
  async recordProductView(userId: string, productId: string) {
    await this.getActiveUserOrThrow(userId);
    const product = await this.productsRepo.findOne({ where: { id: productId } });
    if (!product) {
      throw new NotFoundException('Product not found');
    }

    let activity = await this.activityRepo.findOne({ where: { userId, productId } });
    if (activity) {
      activity.visitCount += 1;
      activity.lastVisitedAt = new Date();
    } else {
      activity = this.activityRepo.create({
        userId,
        productId,
        visitCount: 1,
        lastVisitedAt: new Date(),
      });
    }
    return this.activityRepo.save(activity);
  }

  async getRecentActivities(userId: string) {
    await this.getActiveUserOrThrow(userId);
    const rows = await this.activityRepo.find({
      where: { userId },
      relations: [
        'product',
        'product.category',
        'product.images',
        'product.variants',
      ],
      order: { visitCount: 'DESC', lastVisitedAt: 'DESC' },
      take: 12,
    });

    return rows
      .filter((r) => r.product && r.product.status === ProductStatus.ACTIVE)
      .map((r) => ({
        id: r.id,
        visitCount: r.visitCount,
        lastVisitedAt: r.lastVisitedAt,
        product: r.product,
      }));
  }

  async clearRecentActivities(userId: string) {
    await this.getActiveUserOrThrow(userId);
    await this.activityRepo.delete({ userId });
    return { cleared: true };
  }
}
