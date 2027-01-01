import { Injectable } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { Warehouse, WarehouseInventory } from '../../database/entities';
import { estimateDistanceKm, GeoPoint } from './utils/pincode.util';
import { DISPATCHABLE_WAREHOUSE_SQL } from '../invoicing/dispatch-eligibility';

export interface RankedWarehouse {
  warehouse: Warehouse;
  distanceKm: number;
}

export function warehouseGeoPoint(w: Pick<Warehouse, 'latitude' | 'longitude'>): GeoPoint | null {
  if (w.latitude === null || w.longitude === null) return null;
  const lat = Number(w.latitude);
  const lng = Number(w.longitude);
  return Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : null;
}

export function isCategorySupported(w: Pick<Warehouse, 'supportedCategories'>, categoryId: string): boolean {
  return !w.supportedCategories?.length || w.supportedCategories.includes(categoryId);
}

/**
 * Rank warehouses for a delivery PIN code: nearest first (Haversine on warehouse lat/lng
 * when set, else PIN-prefix approximation), then `priority` (lower wins), then code.
 */
export function rankWarehouses(deliveryPincode: string, warehouses: Warehouse[]): RankedWarehouse[] {
  return warehouses
    .map((warehouse) => ({
      warehouse,
      distanceKm: Math.round(
        estimateDistanceKm(warehouse.pincode, deliveryPincode, warehouseGeoPoint(warehouse)),
      ),
    }))
    .sort(
      (a, b) =>
        a.distanceKm - b.distanceKm ||
        a.warehouse.priority - b.warehouse.priority ||
        a.warehouse.code.localeCompare(b.warehouse.code),
    );
}

/**
 * Loads sellable stock rows (active warehouse, available > 0) for the given SKUs.
 * With `lock`, rows are locked `FOR UPDATE OF inv` in id order so concurrent checkouts
 * serialise on the same stock instead of overselling (and cannot deadlock each other).
 */
@Injectable()
export class WarehouseSelectorService {
  constructor(private readonly dataSource: DataSource) {}

  async loadSellableStock(
    variantIds: string[],
    opts: { manager?: EntityManager; lock?: boolean } = {},
  ): Promise<WarehouseInventory[]> {
    if (variantIds.length === 0) return [];
    const manager = opts.manager ?? this.dataSource.manager;
    const qb = manager
      .createQueryBuilder(WarehouseInventory, 'inv')
      .innerJoinAndSelect('inv.warehouse', 'w')
      .where('inv.variantId IN (:...variantIds)', { variantIds })
      .andWhere('w.isActive = TRUE')
      // Owner decision 2027-01-01: sell only from warehouses that can dispatch (GSTIN linked).
      .andWhere(DISPATCHABLE_WAREHOUSE_SQL('w'))
      .andWhere('inv.stockQty - inv.reservedQty > 0')
      .orderBy('inv.id', 'ASC');
    if (opts.lock) {
      qb.setLock('pessimistic_write', undefined, ['inv']);
    }
    return qb.getMany();
  }

  async listActiveWarehouses(manager?: EntityManager): Promise<Warehouse[]> {
    return (manager ?? this.dataSource.manager).find(Warehouse, { where: { isActive: true } });
  }
}
