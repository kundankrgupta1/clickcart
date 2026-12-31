import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, In, Repository } from 'typeorm';
import {
  Category,
  OrderShipment,
  Warehouse,
  WarehouseInventory,
} from '../../database/entities';
import { CreateWarehouseDto, UpdateWarehouseDto, WarehouseStockQueryDto } from './dto/fulfillment.dto';

/** Admin management of warehouses and per-warehouse stock. */
@Injectable()
export class WarehousesService {
  constructor(
    private readonly dataSource: DataSource,
    @InjectRepository(Warehouse)
    private readonly warehousesRepo: Repository<Warehouse>,
    @InjectRepository(WarehouseInventory)
    private readonly inventoryRepo: Repository<WarehouseInventory>,
  ) {}

  // ---------------------------------------------------------------- warehouses

  async findAll() {
    const warehouses = await this.warehousesRepo.find({ order: { priority: 'ASC', name: 'ASC' } });
    const totals: Array<{ warehouse_id: string; skus: string; stock: string; reserved: string }> =
      await this.dataSource.query(
        `SELECT warehouse_id, COUNT(*) FILTER (WHERE stock_qty > 0) AS skus,
                COALESCE(SUM(stock_qty), 0) AS stock, COALESCE(SUM(reserved_qty), 0) AS reserved
           FROM warehouse_inventory GROUP BY warehouse_id`,
      );
    const byId = new Map(totals.map((t) => [t.warehouse_id, t]));
    return warehouses.map((w) => {
      const t = byId.get(w.id);
      return {
        ...w,
        stats: {
          skuCount: Number(t?.skus ?? 0),
          stockQty: Number(t?.stock ?? 0),
          reservedQty: Number(t?.reserved ?? 0),
        },
      };
    });
  }

  async findOne(id: string) {
    const w = await this.warehousesRepo.findOne({ where: { id } });
    if (!w) throw new NotFoundException('Warehouse not found');
    return w;
  }

  async create(dto: CreateWarehouseDto) {
    await this.assertCodeFree(dto.code);
    await this.assertCategoriesExist(dto.supportedCategories);
    return this.warehousesRepo.save(
      this.warehousesRepo.create({
        name: dto.name.trim(),
        code: dto.code,
        addressLine: dto.addressLine?.trim() || null,
        city: dto.city.trim(),
        state: dto.state.trim(),
        pincode: dto.pincode,
        latitude: dto.latitude != null ? String(dto.latitude) : null,
        longitude: dto.longitude != null ? String(dto.longitude) : null,
        priority: dto.priority ?? 100,
        isActive: dto.isActive ?? true,
        supportedCategories: dto.supportedCategories ?? [],
      }),
    );
  }

  async update(id: string, dto: UpdateWarehouseDto) {
    const w = await this.findOne(id);
    if (dto.code && dto.code !== w.code) await this.assertCodeFree(dto.code);
    await this.assertCategoriesExist(dto.supportedCategories);

    if (dto.name !== undefined) w.name = dto.name.trim();
    if (dto.code !== undefined) w.code = dto.code;
    if (dto.addressLine !== undefined) w.addressLine = dto.addressLine?.trim() || null;
    if (dto.city !== undefined) w.city = dto.city.trim();
    if (dto.state !== undefined) w.state = dto.state.trim();
    if (dto.pincode !== undefined) w.pincode = dto.pincode;
    if (dto.latitude !== undefined) w.latitude = dto.latitude != null ? String(dto.latitude) : null;
    if (dto.longitude !== undefined) w.longitude = dto.longitude != null ? String(dto.longitude) : null;
    if (dto.priority !== undefined) w.priority = dto.priority;
    if (dto.isActive !== undefined) w.isActive = dto.isActive;
    if (dto.supportedCategories !== undefined) w.supportedCategories = dto.supportedCategories;
    return this.warehousesRepo.save(w);
  }

  /**
   * Hard delete only when the warehouse holds no stock and never shipped anything.
   * Otherwise deactivate it (isActive=false) so routing skips it but history stays intact.
   */
  async remove(id: string) {
    await this.findOne(id);
    const [{ stock }] = await this.dataSource.query(
      'SELECT COALESCE(SUM(stock_qty), 0)::int AS stock FROM warehouse_inventory WHERE warehouse_id = $1',
      [id],
    );
    if (stock > 0) {
      throw new ConflictException(
        `This warehouse still holds ${stock} units. Move or zero its stock first, or deactivate it instead.`,
      );
    }
    const shipments = await this.dataSource.getRepository(OrderShipment).count({ where: { warehouseId: id } });
    if (shipments > 0) {
      throw new ConflictException('This warehouse has order shipments on record. Deactivate it instead of deleting.');
    }
    await this.warehousesRepo.delete(id);
    return { deleted: true };
  }

  // ---------------------------------------------------------------- stock

  async listStock(query: WarehouseStockQueryDto) {
    const qb = this.inventoryRepo
      .createQueryBuilder('inv')
      .innerJoinAndSelect('inv.warehouse', 'w')
      .innerJoinAndSelect('inv.variant', 'v')
      .innerJoinAndSelect('inv.product', 'p')
      .orderBy('p.title', 'ASC')
      .addOrderBy('v.sku', 'ASC')
      .addOrderBy('w.priority', 'ASC')
      .take(query.limit ?? 100)
      .skip(query.offset ?? 0);
    if (query.warehouseId) qb.andWhere('inv.warehouseId = :warehouseId', { warehouseId: query.warehouseId });
    if (query.productId) qb.andWhere('inv.productId = :productId', { productId: query.productId });
    if (query.variantId) qb.andWhere('inv.variantId = :variantId', { variantId: query.variantId });
    if (query.q?.trim()) {
      qb.andWhere('(v.sku ILIKE :q OR p.title ILIKE :q)', { q: `%${query.q.trim().replace(/[%_]/g, '\\$&')}%` });
    }
    const [rows, total] = await qb.getManyAndCount();
    return {
      total,
      items: rows.map((r) => ({
        id: r.id,
        warehouseId: r.warehouseId,
        warehouseCode: r.warehouse.code,
        warehouseName: r.warehouse.name,
        variantId: r.variantId,
        sku: r.variant.sku,
        attributes: r.variant.attributes,
        productId: r.productId,
        productTitle: r.product.title,
        stockQty: r.stockQty,
        reservedQty: r.reservedQty,
        availableQty: r.stockQty - r.reservedQty,
        shelfLocation: r.shelfLocation,
        updatedAt: r.updatedAt,
      })),
    };
  }

  // ---------------------------------------------------------------- helpers

  private async assertCodeFree(code: string) {
    if (await this.warehousesRepo.exists({ where: { code } })) {
      throw new ConflictException(`Warehouse code ${code} is already in use`);
    }
  }

  private async assertCategoriesExist(ids?: string[]) {
    if (!ids?.length) return;
    const found = await this.dataSource.getRepository(Category).count({ where: { id: In(ids) } });
    if (found !== new Set(ids).size) {
      throw new BadRequestException('supportedCategories contains an unknown category id');
    }
  }
}
