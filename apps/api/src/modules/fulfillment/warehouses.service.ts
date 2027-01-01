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
  GstRegistration,
  OrderShipment,
  StockTransfer,
  Warehouse,
  WarehouseHoliday,
  WarehouseInventory,
} from '../../database/entities';
import { stateCodeFor, stateName } from '../taxation/gst-states';
import { CreateWarehouseDto, UpdateWarehouseDto, WarehouseHolidayDto, WarehouseStockQueryDto } from './dto/fulfillment.dto';
import { dispatchableWarehouseIds } from '../invoicing/dispatch-eligibility';
import { calendarProblems, dispatchReadyDate, indiaClock, processingStartDate } from './warehouse-calendar';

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
    const totals: Array<Record<string, string>> =
      await this.dataSource.query(
        `SELECT warehouse_id, COUNT(*) FILTER (WHERE stock_qty > 0) AS skus,
                COALESCE(SUM(stock_qty), 0) AS stock, COALESCE(SUM(reserved_qty), 0) AS reserved,
                COALESCE(SUM(damaged_qty), 0) AS damaged, COALESCE(SUM(quarantined_qty), 0) AS quarantined,
                COALESCE(SUM(in_transit_qty), 0) AS in_transit
           FROM warehouse_inventory GROUP BY warehouse_id`,
      );
    const byId = new Map(totals.map((t) => [t.warehouse_id, t]));
    const dispatchable = await dispatchableWarehouseIds(this.dataSource.manager);
    return warehouses.map((w) => {
      const t = byId.get(w.id);
      return {
        ...w,
        // Owner decision 2027-01-01: no GSTIN, no dispatch and no sales from this warehouse.
        canDispatch: dispatchable.has(w.id),
        dispatchBlockReason: dispatchable.has(w.id)
          ? null
          : !w.isActive
            ? 'Warehouse is deactivated'
            : w.gstRegistrationId
              ? 'Its GST registration is not active'
              : 'No GST registration linked: its stock cannot be sold or dispatched',
        stats: {
          skuCount: Number(t?.skus ?? 0),
          stockQty: Number(t?.stock ?? 0),
          reservedQty: Number(t?.reserved ?? 0),
          damagedQty: Number(t?.damaged ?? 0),
          quarantinedQty: Number(t?.quarantined ?? 0),
          inTransitQty: Number(t?.in_transit ?? 0),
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
    this.assertCalendar(dto);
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
        stateCode: stateCodeFor(dto.state),
        ...(dto.opensAt ? { opensAt: dto.opensAt } : {}),
        ...(dto.closesAt ? { closesAt: dto.closesAt } : {}),
        ...(dto.orderCutoff ? { orderCutoff: dto.orderCutoff } : {}),
        ...(dto.workingDays ? { workingDays: [...dto.workingDays].sort() } : {}),
        ...(dto.prepDays !== undefined ? { prepDays: dto.prepDays } : {}),
        dailyCapacity: dto.dailyCapacity ?? null,
        logisticsProviders: dto.logisticsProviders ?? [],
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
    if (dto.opensAt !== undefined) w.opensAt = dto.opensAt;
    if (dto.closesAt !== undefined) w.closesAt = dto.closesAt;
    if (dto.orderCutoff !== undefined) w.orderCutoff = dto.orderCutoff;
    if (dto.workingDays !== undefined) w.workingDays = [...dto.workingDays].sort();
    if (dto.prepDays !== undefined) w.prepDays = dto.prepDays;
    if (dto.dailyCapacity !== undefined) w.dailyCapacity = dto.dailyCapacity ?? null;
    if (dto.logisticsProviders !== undefined) w.logisticsProviders = dto.logisticsProviders;
    this.assertCalendar(w);

    w.stateCode = stateCodeFor(w.state);
    if (dto.state !== undefined && w.gstRegistrationId) {
      // A warehouse supplies under the GSTIN of its own state: moving it breaks the link.
      const reg = await this.dataSource.getRepository(GstRegistration).findOne({ where: { id: w.gstRegistrationId } });
      if (reg && reg.stateCode !== w.stateCode) {
        throw new BadRequestException(
          `This warehouse is linked to GSTIN ${reg.gstin} (${stateName(reg.stateCode)}). Unlink it in GST & Tax before moving it to ${w.state}.`,
        );
      }
    }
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
    const [{ held }] = await this.dataSource.query(
      'SELECT COALESCE(SUM(damaged_qty + quarantined_qty + in_transit_qty), 0)::int AS held FROM warehouse_inventory WHERE warehouse_id = $1',
      [id],
    );
    if (held > 0) {
      throw new ConflictException(`This warehouse still has ${held} damaged, quarantined or in-transit units. Deactivate it instead.`);
    }
    const transfers = await this.dataSource
      .getRepository(StockTransfer)
      .count({ where: [{ sourceWarehouseId: id }, { destinationWarehouseId: id }] });
    if (transfers > 0) {
      throw new ConflictException('This warehouse has stock transfers on record. Deactivate it instead of deleting.');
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
        damagedQty: r.damagedQty,
        quarantinedQty: r.quarantinedQty,
        inTransitQty: r.inTransitQty,
        shelfLocation: r.shelfLocation,
        updatedAt: r.updatedAt,
      })),
    };
  }

  // ---------------------------------------------------------------- calendar (FR-WHS-001)

  async listHolidays(warehouseId: string) {
    await this.findOne(warehouseId);
    return this.dataSource.getRepository(WarehouseHoliday).find({ where: { warehouseId }, order: { date: 'ASC' } });
  }

  async addHoliday(warehouseId: string, dto: WarehouseHolidayDto) {
    await this.findOne(warehouseId);
    if (Number.isNaN(Date.parse(`${dto.date}T00:00:00Z`))) throw new BadRequestException('Not a valid date');
    const repo = this.dataSource.getRepository(WarehouseHoliday);
    if (await repo.exists({ where: { warehouseId, date: dto.date } })) {
      throw new ConflictException(`${dto.date} is already a holiday for this warehouse`);
    }
    return repo.save(repo.create({ warehouseId, date: dto.date, reason: dto.reason }));
  }

  async removeHoliday(warehouseId: string, holidayId: string) {
    const res = await this.dataSource.getRepository(WarehouseHoliday).delete({ id: holidayId, warehouseId });
    if (!res.affected) throw new NotFoundException('Holiday not found');
    return { deleted: true };
  }

  /** When an order placed now (or at `at`) starts processing and is ready for the courier. */
  async calendarPreview(warehouseId: string, at?: string) {
    const w = await this.findOne(warehouseId);
    const when = at && !Number.isNaN(Date.parse(at)) ? new Date(at) : new Date();
    const today = indiaClock(when).date;
    const holidays: Array<{ date: string }> = await this.dataSource.query(
      `SELECT to_char(date, 'YYYY-MM-DD') AS date FROM warehouse_holidays WHERE warehouse_id = $1 AND date >= $2::date`,
      [warehouseId, today],
    );
    const cal = { ...w, holidays: holidays.map((h) => h.date) };
    return {
      at: when.toISOString(),
      indiaDate: today,
      processingStartDate: processingStartDate(cal, when),
      dispatchReadyDate: dispatchReadyDate(cal, when),
    };
  }

  private assertCalendar(c: { opensAt?: string; closesAt?: string; orderCutoff?: string; workingDays?: number[]; prepDays?: number }) {
    const problems = calendarProblems(c);
    if (problems.length) throw new BadRequestException(problems.join('. '));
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
