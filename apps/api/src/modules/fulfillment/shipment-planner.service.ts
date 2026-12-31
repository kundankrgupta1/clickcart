import { BadRequestException, Injectable } from '@nestjs/common';
import { DataSource, EntityManager, In } from 'typeorm';
import { Product, ProductVariant, Warehouse, WarehouseHoliday, WarehouseInventory } from '../../database/entities';
import { estimateDeliveryWindow, windowLabel } from './delivery-estimator';
import { FREE_SHIPPING_THRESHOLD_CENTS } from './fulfillment.constants';
import { LogisticsSettingsService } from './logistics/logistics-settings.service';
import { DeliveryEstimate, ServiceabilityService } from './serviceability.service';
import { addDays, indiaClock } from './warehouse-calendar';
import { allocateLines, AllocationCandidate } from './utils/allocation.util';
import { isValidIndianPincode } from './utils/pincode.util';
import { shipmentChargeableWeightKg } from './utils/weight.util';
import {
  isCategorySupported,
  rankWarehouses,
  WarehouseSelectorService,
} from './warehouse-selector.service';

export interface PlanItemInput {
  variantId?: string;
  productId?: string;
  quantity: number;
}

export interface PlannedLine {
  variant: ProductVariant & { product: Product };
  quantity: number;
  inventoryId: string;
  warehouseId: string;
}

export interface PlannedShipment {
  warehouse: Pick<Warehouse, 'id' | 'name' | 'code' | 'city' | 'state' | 'pincode'>;
  distanceKm: number;
  lines: PlannedLine[];
  chargeableWeightKg: number;
  weightSlabKg: number;
  courierName: string | null;
  serviceable: boolean;
  codAvailable: boolean;
  /** Courier rate for this parcel before the free-shipping rule. */
  rateCents: number;
  estimate: DeliveryEstimate | null;
}

export interface UnavailableLine {
  variantId: string | null;
  productId: string | null;
  productTitle: string | null;
  sku: string | null;
  requestedQty: number;
  availableQty: number;
  /** NO_DELIVERY_DATE: served, but the warehouse calendar gives no dispatch day within 60 days. */
  reason: 'NOT_FOUND' | 'OUT_OF_STOCK_FOR_LOCATION' | 'NOT_SERVICEABLE' | 'NO_DELIVERY_DATE';
}

export interface DeliveryPlan {
  deliveryPincode: string;
  deliverable: boolean;
  shipments: PlannedShipment[];
  unavailable: UnavailableLine[];
  subtotalCents: number;
  /** Sum of courier rates across shipments. */
  rawShippingCents: number;
  /** What the customer pays (0 when the free-shipping threshold is met). */
  shippingCents: number;
  freeShippingApplied: boolean;
  codAvailable: boolean;
  /** When the LAST parcel arrives. */
  estimate: DeliveryEstimate | null;
  message: string;
}

type LoadedVariant = ProductVariant & { product: Product };

/**
 * Turns (delivery PIN, cart lines) into a warehouse-routed, priced and dated plan.
 * Used read-only for estimates and, inside the checkout transaction with `lock: true`,
 * as the source of truth for reservations.
 */
@Injectable()
export class ShipmentPlannerService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly selector: WarehouseSelectorService,
    private readonly serviceability: ServiceabilityService,
    private readonly logistics: LogisticsSettingsService,
  ) {}

  async plan(
    deliveryPincode: string,
    items: PlanItemInput[],
    opts: { manager?: EntityManager; lock?: boolean } = {},
  ): Promise<DeliveryPlan> {
    if (!isValidIndianPincode(deliveryPincode)) {
      throw new BadRequestException('Enter a valid 6-digit Indian PIN code');
    }
    if (!items.length) {
      throw new BadRequestException('At least one item is required');
    }
    const manager = opts.manager ?? this.dataSource.manager;
    const unavailable: UnavailableLine[] = [];

    // 1. Resolve variants (an item may name only a product).
    if (items.some((i) => !i.variantId && !i.productId)) {
      // Also guards the query below: an empty `where` array would match every variant.
      throw new BadRequestException('Each item needs a variantId or productId');
    }
    const variantIds = items.filter((i) => i.variantId).map((i) => i.variantId!);
    const productOnlyIds = items.filter((i) => !i.variantId).map((i) => i.productId!);
    const variants = (await manager.find(ProductVariant, {
      where: [
        ...(variantIds.length ? [{ id: In(variantIds), isActive: true }] : []),
        ...(productOnlyIds.length ? [{ productId: In(productOnlyIds), isActive: true }] : []),
      ],
      relations: ['product'],
    })) as LoadedVariant[];

    const stockRows = await this.selector.loadSellableStock(
      [...new Set(variants.map((v) => v.id))],
      { manager, lock: opts.lock },
    );
    const variantById = new Map(variants.map((v) => [v.id, v]));
    const rowsForVariant = (v: LoadedVariant) =>
      stockRows.filter(
        (r) => r.variantId === v.id && isCategorySupported(r.warehouse, v.product.categoryId),
      );
    const sellable = (rows: WarehouseInventory[]) =>
      rows.reduce((s, r) => s + (r.stockQty - r.reservedQty), 0);

    // 2. Normalise to one line per variant (merging duplicates).
    const qtyByVariant = new Map<string, number>();
    for (const item of items) {
      let variant: LoadedVariant | undefined;
      if (item.variantId) {
        variant = variantById.get(item.variantId);
      } else if (item.productId) {
        // No variant chosen: use the product's variant with the most sellable stock.
        variant = variants
          .filter((v) => v.productId === item.productId)
          .sort((a, b) => sellable(rowsForVariant(b)) - sellable(rowsForVariant(a)))[0];
      }
      if (!variant) {
        unavailable.push({
          variantId: item.variantId ?? null,
          productId: item.productId ?? null,
          productTitle: null,
          sku: null,
          requestedQty: item.quantity,
          availableQty: 0,
          reason: 'NOT_FOUND',
        });
        continue;
      }
      qtyByVariant.set(variant.id, (qtyByVariant.get(variant.id) ?? 0) + item.quantity);
    }

    // 3. Rank warehouses once for this PIN code, then allocate.
    const warehouses = [...new Map(stockRows.map((r) => [r.warehouseId, r.warehouse])).values()];
    const ranking = rankWarehouses(deliveryPincode, warehouses);
    const rankOf = new Map(ranking.map((r, i) => [r.warehouse.id, i]));
    const distanceOf = new Map(ranking.map((r) => [r.warehouse.id, r.distanceKm]));

    const lines = [...qtyByVariant.entries()].map(([variantId, quantity]) => ({
      key: variantId,
      quantity,
      candidates: rowsForVariant(variantById.get(variantId)!).map<AllocationCandidate>((r) => ({
        inventoryId: r.id,
        warehouseId: r.warehouseId,
        available: r.stockQty - r.reservedQty,
        rank: rankOf.get(r.warehouseId) ?? Number.MAX_SAFE_INTEGER,
      })),
    }));
    const { allocations, shortfalls } = allocateLines(lines);

    for (const s of shortfalls) {
      const v = variantById.get(s.key)!;
      unavailable.push({
        variantId: v.id,
        productId: v.productId,
        productTitle: v.product.title,
        sku: v.sku,
        requestedQty: s.requested,
        availableQty: s.available,
        reason: 'OUT_OF_STOCK_FOR_LOCATION',
      });
    }

    // 4. Group into per-warehouse shipments.
    const byWarehouse = new Map<string, PlannedLine[]>();
    for (const [variantId, parts] of allocations) {
      for (const part of parts) {
        const list = byWarehouse.get(part.warehouseId) ?? [];
        list.push({
          variant: variantById.get(variantId)!,
          quantity: part.quantity,
          inventoryId: part.inventoryId,
          warehouseId: part.warehouseId,
        });
        byWarehouse.set(part.warehouseId, list);
      }
    }

    // 5. Quote each shipment: serviceability and rate, then the delivery window from the
    //    warehouse calendar (FR-DEL-001), then the COD override.
    const now = new Date();
    const settings = await this.logistics.get();
    const usedWarehouseIds = ranking.filter((r) => byWarehouse.has(r.warehouse.id)).map((r) => r.warehouse.id);
    const today = indiaClock(now).date;
    const holidayRows = usedWarehouseIds.length
      ? await manager
          .createQueryBuilder(WarehouseHoliday, 'h')
          .where('h.warehouseId IN (:...ids)', { ids: usedWarehouseIds })
          .andWhere('h.date BETWEEN :from AND :to', { from: today, to: addDays(today, 90) })
          .getMany()
      : [];
    const shipments: PlannedShipment[] = [];
    for (const r of ranking) {
      const shipmentLines = byWarehouse.get(r.warehouse.id);
      if (!shipmentLines) continue;
      const products = shipmentLines.map((l) => l.variant.product);
      const chargeableWeightKg = shipmentChargeableWeightKg(
        shipmentLines.map((l) => ({ ...l.variant.product, quantity: l.quantity })),
      );
      const quote = await this.serviceability.quoteRoute(
        r.warehouse.pincode,
        deliveryPincode,
        chargeableWeightKg,
      );
      const productPrepDays = Math.max(...products.map((p) => p.minPrepDays ?? 1));
      const q = quote.isServiceable ? quote.quote : null;
      const window = q
        ? estimateDeliveryWindow({
            at: now,
            calendar: {
              workingDays: r.warehouse.workingDays,
              orderCutoff: r.warehouse.orderCutoff,
              prepDays: r.warehouse.prepDays,
              holidays: holidayRows.filter((h) => h.warehouseId === r.warehouse.id).map((h) => h.date),
            },
            productPrepDays,
            pickupDays: settings.pickupDays,
            courierDays: settings.courierDeliveryDays,
            transitDaysMin: q.transitDaysMin,
            transitDaysMax: q.transitDaysMax,
            bufferDays: settings.deliveryBufferDays,
          })
        : null;
      const estimate: DeliveryEstimate | null =
        q && window
          ? {
              minDays: window.minDays,
              maxDays: window.maxDays,
              label: windowLabel(window),
              earliestDate: window.deliveryStartDate,
              latestDate: window.deliveryEndDate,
              dispatchDate: window.dispatchDate,
              source: quote.source,
              provider: quote.providerCode,
              ruleRef: q.ruleRef ?? null,
              calculatedAt: now.toISOString(),
              isEstimate: true,
            }
          : null;

      shipments.push({
        warehouse: {
          id: r.warehouse.id,
          name: r.warehouse.name,
          code: r.warehouse.code,
          city: r.warehouse.city,
          state: r.warehouse.state,
          pincode: r.warehouse.pincode,
        },
        distanceKm: r.distanceKm,
        lines: shipmentLines,
        chargeableWeightKg,
        weightSlabKg: quote.weightSlabKg,
        courierName: q?.courierName ?? null,
        serviceable: Boolean(q),
        codAvailable: q
          ? ServiceabilityService.resolveCod(q.codAvailable, products.map((p) => p.codAllowed))
          : false,
        rateCents: q?.rateCents ?? 0,
        estimate,
      });

      if (!q || !window) {
        for (const l of shipmentLines) {
          unavailable.push({
            variantId: l.variant.id,
            productId: l.variant.productId,
            productTitle: l.variant.product.title,
            sku: l.variant.sku,
            requestedQty: l.quantity,
            availableQty: 0,
            reason: q ? 'NO_DELIVERY_DATE' : 'NOT_SERVICEABLE',
          });
        }
      }
    }

    return this.summarise(deliveryPincode, shipments, unavailable);
  }

  private summarise(
    deliveryPincode: string,
    shipments: PlannedShipment[],
    unavailable: UnavailableLine[],
  ): DeliveryPlan {
    const deliverable = unavailable.length === 0 && shipments.length > 0;
    const subtotalCents = shipments.reduce(
      (s, sh) => s + sh.lines.reduce((ls, l) => ls + l.variant.priceCents * l.quantity, 0),
      0,
    );
    const rawShippingCents = shipments.reduce((s, sh) => s + sh.rateCents, 0);
    const freeShippingApplied = subtotalCents >= FREE_SHIPPING_THRESHOLD_CENTS;

    const estimates = shipments.map((s) => s.estimate).filter((e): e is DeliveryEstimate => Boolean(e));
    // The order's window ends when its last parcel arrives. A fallback answer anywhere marks the whole estimate.
    const later = (a: string, b: string) => (a > b ? a : b);
    const estimate: DeliveryEstimate | null = estimates.length
      ? estimates.reduce((acc, e) => ({
          ...acc,
          minDays: Math.max(acc.minDays, e.minDays),
          maxDays: Math.max(acc.maxDays, e.maxDays),
          label: '',
          earliestDate: later(acc.earliestDate, e.earliestDate),
          latestDate: later(acc.latestDate, e.latestDate),
          dispatchDate: later(acc.dispatchDate, e.dispatchDate),
          source: acc.source === 'FALLBACK' || e.source === 'FALLBACK' ? 'FALLBACK' : acc.source,
          ruleRef: acc.ruleRef === e.ruleRef ? acc.ruleRef : null,
        }))
      : null;
    if (estimate) {
      estimate.label =
        estimate.minDays === estimate.maxDays
          ? `${estimate.minDays} days`
          : `${estimate.minDays}-${estimate.maxDays} days`;
    }

    let message: string;
    if (deliverable && estimate) {
      message =
        shipments.length > 1
          ? `Arrives in ${shipments.length} packages, all within ${estimate.label}`
          : `Delivery in ${estimate.label}`;
    } else if (unavailable.some((u) => u.reason === 'NO_DELIVERY_DATE')) {
      message = 'We cannot give a delivery date right now: the warehouse is closed for a long period';
    } else if (unavailable.some((u) => u.reason === 'NOT_SERVICEABLE')) {
      message = `We don't deliver to ${deliveryPincode} yet`;
    } else if (unavailable.some((u) => u.reason === 'OUT_OF_STOCK_FOR_LOCATION')) {
      message = `Out of stock for your location (${deliveryPincode})`;
    } else {
      message = 'This item is no longer available';
    }

    return {
      deliveryPincode,
      deliverable,
      shipments,
      unavailable,
      subtotalCents,
      rawShippingCents,
      shippingCents: freeShippingApplied ? 0 : rawShippingCents,
      freeShippingApplied,
      codAvailable: deliverable && shipments.every((s) => s.codAvailable),
      estimate,
      message,
    };
  }
}
