import { OrderStatus, ShipmentStatus, Warehouse } from '../../database/entities';
import { ZoneRateCardProvider } from './logistics/zone-rate-card.provider';
import { ServiceabilityCacheService } from './cache/serviceability-cache.service';
import { ServiceabilityService } from './serviceability.service';
import { ShipmentLifecycleService } from './shipment-lifecycle.service';
import { allocateLines } from './utils/allocation.util';
import {
  estimateDistanceKm,
  isValidIndianPincode,
  resolveShippingZone,
} from './utils/pincode.util';
import {
  chargeableWeightKg,
  shipmentChargeableWeightKg,
  toWeightSlabKg,
  volumetricWeightKg,
} from './utils/weight.util';
import { rankWarehouses } from './warehouse-selector.service';

const wh = (id: string, pincode: string, priority = 100, lat?: number, lng?: number) =>
  ({
    id,
    code: id.toUpperCase(),
    pincode,
    priority,
    latitude: lat !== undefined ? String(lat) : null,
    longitude: lng !== undefined ? String(lng) : null,
    supportedCategories: [],
  }) as unknown as Warehouse;

describe('weight utils', () => {
  it('computes volumetric weight as L×B×H / 5000', () => {
    expect(volumetricWeightKg(40, 30, 20)).toBe(4.8);
  });

  it('charges the greater of dead and volumetric weight', () => {
    // Pillow: light but bulky → volumetric wins.
    expect(chargeableWeightKg({ deadWeightGrams: 600, lengthCm: 50, breadthCm: 40, heightCm: 15 })).toBe(6);
    // Book: dense → dead weight wins.
    expect(chargeableWeightKg({ deadWeightGrams: 900, lengthCm: 24, breadthCm: 16, heightCm: 4 })).toBe(0.9);
  });

  it('sums units per shipment', () => {
    expect(
      shipmentChargeableWeightKg([
        { deadWeightGrams: 900, lengthCm: 24, breadthCm: 16, heightCm: 4, quantity: 2 },
        { deadWeightGrams: 200, lengthCm: 10, breadthCm: 10, heightCm: 10, quantity: 1 },
      ]),
    ).toBe(2);
  });

  it('rounds up to 0.5 kg slabs with a one-slab minimum', () => {
    expect(toWeightSlabKg(0.05)).toBe(0.5);
    expect(toWeightSlabKg(0.5)).toBe(0.5);
    expect(toWeightSlabKg(0.51)).toBe(1);
    expect(toWeightSlabKg(4.8)).toBe(5);
  });
});

describe('pincode utils', () => {
  it('validates 6-digit Indian PIN codes', () => {
    expect(isValidIndianPincode('560001')).toBe(true);
    expect(isValidIndianPincode('060001')).toBe(false);
    expect(isValidIndianPincode('56001')).toBe(false);
    expect(isValidIndianPincode('5600011')).toBe(false);
    expect(isValidIndianPincode(560001)).toBe(false);
  });

  it('classifies zones', () => {
    expect(resolveShippingZone('560001', '560034')).toBe('LOCAL');
    expect(resolveShippingZone('400001', '411001')).toBe('REGIONAL'); // Mumbai → Pune
    expect(resolveShippingZone('110001', '560001')).toBe('NATIONAL'); // Delhi → Bengaluru
    expect(resolveShippingZone('110001', '781001')).toBe('SPECIAL'); // Guwahati
  });

  it('estimates distance, Delhi→Bengaluru roughly 1,700 km', () => {
    const km = estimateDistanceKm('110001', '560001');
    expect(km).toBeGreaterThan(1600);
    expect(km).toBeLessThan(1800);
  });
});

describe('rankWarehouses', () => {
  const del = wh('del', '110001', 10, 28.6328, 77.2197);
  const bom = wh('bom', '400001', 20, 18.9388, 72.8354);
  const blr = wh('blr', '560001', 30, 12.9716, 77.5946);

  it('ranks the nearest warehouse first', () => {
    expect(rankWarehouses('560034', [del, bom, blr]).map((r) => r.warehouse.id)).toEqual(['blr', 'bom', 'del']);
    expect(rankWarehouses('122001', [del, bom, blr])[0].warehouse.id).toBe('del');
  });

  it('breaks distance ties by priority', () => {
    const blr2 = wh('blr2', '560001', 5, 12.9716, 77.5946);
    expect(rankWarehouses('560001', [blr, blr2])[0].warehouse.id).toBe('blr2');
  });
});

describe('allocateLines', () => {
  const c = (warehouseId: string, available: number, rank: number) => ({
    inventoryId: `${warehouseId}-inv`,
    warehouseId,
    available,
    rank,
  });

  it('uses one warehouse when it can ship the whole cart, even if not the nearest for every line', () => {
    const { allocations, shortfalls } = allocateLines([
      { key: 'a', quantity: 1, candidates: [c('near', 5, 0), c('far', 5, 1)] },
      { key: 'b', quantity: 1, candidates: [c('far', 5, 1)] },
    ]);
    expect(shortfalls).toEqual([]);
    expect(allocations.get('a')![0].warehouseId).toBe('far');
    expect(allocations.get('b')![0].warehouseId).toBe('far');
  });

  it('splits across warehouses when no single one has everything', () => {
    const { allocations } = allocateLines([
      { key: 'a', quantity: 1, candidates: [c('w1', 5, 0)] },
      { key: 'b', quantity: 1, candidates: [c('w2', 5, 1)] },
    ]);
    expect(allocations.get('a')![0].warehouseId).toBe('w1');
    expect(allocations.get('b')![0].warehouseId).toBe('w2');
  });

  it('splits a single line when no warehouse has the full quantity', () => {
    const { allocations, shortfalls } = allocateLines([
      { key: 'a', quantity: 7, candidates: [c('w1', 4, 0), c('w2', 5, 1)] },
    ]);
    expect(shortfalls).toEqual([]);
    expect(allocations.get('a')).toEqual([
      { inventoryId: 'w1-inv', warehouseId: 'w1', quantity: 4 },
      { inventoryId: 'w2-inv', warehouseId: 'w2', quantity: 3 },
    ]);
  });

  it('reports a shortfall when total stock is insufficient', () => {
    const { shortfalls } = allocateLines([{ key: 'a', quantity: 10, candidates: [c('w1', 4, 0)] }]);
    expect(shortfalls).toEqual([{ key: 'a', requested: 10, available: 4 }]);
  });
});

describe('ZoneRateCardProvider', () => {
  const provider = new ZoneRateCardProvider();

  it('prices extra slabs and disables COD for special regions', async () => {
    const local = await provider.checkServiceability({ pickupPincode: '560001', deliveryPincode: '560034', weightSlabKg: 1.5 });
    expect(local.quote).toMatchObject({ transitDaysMin: 1, transitDaysMax: 2, rateCents: 4000 + 2 * 1500, codAvailable: true });

    const ne = await provider.checkServiceability({ pickupPincode: '110001', deliveryPincode: '781001', weightSlabKg: 0.5 });
    expect(ne.quote?.codAvailable).toBe(false);
  });

  it('does not serve Army Postal Service PIN codes', async () => {
    const res = await provider.checkServiceability({ pickupPincode: '110001', deliveryPincode: '930001', weightSlabKg: 0.5 });
    expect(res.isServiceable).toBe(false);
  });
});

describe('ServiceabilityService helpers', () => {
  it('adds prep days and formats a range', () => {
    const e = ServiceabilityService.buildEstimate(2, 3, 1, new Date('2026-12-17T10:00:00Z'));
    expect(e).toEqual({
      minDays: 3,
      maxDays: 4,
      label: '3-4 days',
      earliestDate: '2026-12-20',
      latestDate: '2026-12-21',
    });
  });

  it('offers COD only when courier AND every product allow it', () => {
    expect(ServiceabilityService.resolveCod(true, [true, true])).toBe(true);
    expect(ServiceabilityService.resolveCod(true, [true, false])).toBe(false);
    expect(ServiceabilityService.resolveCod(false, [true])).toBe(false);
  });

  it('builds the documented cache key', () => {
    expect(
      ServiceabilityCacheService.buildKey({ pickupPincode: '110001', deliveryPincode: '560001', weightSlabKg: 1.5 }),
    ).toBe('serviceability:110001:560001:1.5');
  });
});

describe('ShipmentLifecycleService.rollUpOrderStatus', () => {
  const s = (shipmentStatus: ShipmentStatus) => ({ shipmentStatus });

  it('follows the least advanced active parcel', () => {
    expect(ShipmentLifecycleService.rollUpOrderStatus([s(ShipmentStatus.DELIVERED), s(ShipmentStatus.IN_TRANSIT)])).toBe(
      OrderStatus.SHIPPED,
    );
    expect(ShipmentLifecycleService.rollUpOrderStatus([s(ShipmentStatus.DELIVERED), s(ShipmentStatus.DELIVERED)])).toBe(
      OrderStatus.DELIVERED,
    );
  });

  it('ignores cancelled / RTO parcels and returns null when none are active', () => {
    expect(ShipmentLifecycleService.rollUpOrderStatus([s(ShipmentStatus.DELIVERED), s(ShipmentStatus.RTO)])).toBe(
      OrderStatus.DELIVERED,
    );
    expect(ShipmentLifecycleService.rollUpOrderStatus([s(ShipmentStatus.CANCELLED)])).toBeNull();
    expect(ShipmentLifecycleService.rollUpOrderStatus([s(ShipmentStatus.PENDING)])).toBeNull();
  });
});
