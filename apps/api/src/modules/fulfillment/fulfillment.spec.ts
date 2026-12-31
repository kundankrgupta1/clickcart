import { OrderStatus, ShipmentStatus, Warehouse } from '../../database/entities';
import { DEFAULT_RATE_CARD, ManualLogisticsProvider } from './logistics/manual.provider';
import { serviceabilityWithFallback } from './logistics/provider-registry';
import { settingsProblems } from './logistics/logistics-settings.service';
import { credentialsKey, decryptCredentials, encryptCredentials, maskCredential } from './logistics/credentials-crypto';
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

const rules = (over: Record<string, unknown> = {}) => ({ rateCard: DEFAULT_RATE_CARD, unserviceablePincodes: [] as string[], version: 3, ...over }) as any;

describe('Manual logistics mode (FR-LOG-001)', () => {
  const provider = new ManualLogisticsProvider(async () => rules());

  it('prices extra slabs from the internal rules and disables COD for special regions', async () => {
    const local = await provider.checkServiceability({ pickupPincode: '560001', deliveryPincode: '560034', weightSlabKg: 1.5 });
    expect(local).toMatchObject({ provider: 'MANUAL@v3', quote: { transitDaysMin: 1, transitDaysMax: 2, rateCents: 4000 + 2 * 1500, codAvailable: true, ruleRef: 'rate-card:v3:LOCAL' } });
    const ne = await provider.checkServiceability({ pickupPincode: '110001', deliveryPincode: '781001', weightSlabKg: 0.5 });
    expect(ne.quote?.codAvailable).toBe(false);
  });

  it('does not serve Army Postal Service PIN codes, listed PIN codes or zones switched off', async () => {
    expect((await provider.checkServiceability({ pickupPincode: '110001', deliveryPincode: '930001', weightSlabKg: 0.5 })).isServiceable).toBe(false);
    const blocked = new ManualLogisticsProvider(async () => rules({ unserviceablePincodes: ['8414'] }));
    expect((await blocked.checkServiceability({ pickupPincode: '110001', deliveryPincode: '841427', weightSlabKg: 0.5 })).isServiceable).toBe(false);
    const noSpecial = new ManualLogisticsProvider(async () => rules({ rateCard: { ...DEFAULT_RATE_CARD, SPECIAL: { ...DEFAULT_RATE_CARD.SPECIAL, serviceable: false } } }));
    expect((await noSpecial.checkServiceability({ pickupPincode: '110001', deliveryPincode: '781001', weightSlabKg: 0.5 })).isServiceable).toBe(false);
  });

  it('never books a shipment or invents an AWB, and says so', async () => {
    expect(provider.capabilities.has('CREATE_SHIPMENT')).toBe(false);
    expect(provider.capabilities.has('TRACK')).toBe(false);
    const r = await provider.createShipment();
    expect(r).toMatchObject({ status: 'MANUAL_ACTION_REQUIRED', awbNumber: null });
    expect((await provider.trackShipment({ shipmentNumber: 'X', awbNumber: null })).fetched).toBe(false);
    expect((await provider.cancelShipment()).cancelledWithCourier).toBe(false);
  });
});

describe('Provider fallback', () => {
  const manual = new ManualLogisticsProvider(async () => rules());
  const failing: any = { code: 'COURIER_X', mode: 'API', checkServiceability: async () => { throw new Error('timeout'); } };
  const working: any = { code: 'COURIER_X', mode: 'API', checkServiceability: async () => ({ isServiceable: true, provider: 'COURIER_X', quote: null }) };
  const q = { pickupPincode: '841427', deliveryPincode: '800001', weightSlabKg: 0.5 };

  it('labels internal rules, provider answers and fallbacks', async () => {
    expect(await serviceabilityWithFallback(q, { primary: manual, fallback: manual, allowFallback: true })).toMatchObject({ source: 'INTERNAL_RULES', providerCode: 'MANUAL' });
    expect(await serviceabilityWithFallback(q, { primary: working, fallback: manual, allowFallback: true })).toMatchObject({ source: 'PROVIDER', providerCode: 'COURIER_X' });
    expect(await serviceabilityWithFallback(q, { primary: failing, fallback: manual, allowFallback: true })).toMatchObject({ source: 'FALLBACK', providerCode: 'MANUAL', fallbackReason: 'timeout' });
  });

  it('fails when fallback is not allowed', async () => {
    await expect(serviceabilityWithFallback(q, { primary: failing, fallback: manual, allowFallback: false })).rejects.toThrow('timeout');
  });
});

describe('Logistics settings checks', () => {
  it('accepts the defaults and rejects bad days, buffers, providers and rules', () => {
    expect(settingsProblems({ pickupDays: [1, 2, 3, 4, 5, 6], deliveryBufferDays: 1, rateCard: DEFAULT_RATE_CARD, defaultProvider: 'MANUAL' }, ['MANUAL'])).toEqual([]);
    const p = settingsProblems(
      { pickupDays: [], courierDeliveryDays: [8], deliveryBufferDays: 40, defaultProvider: 'SHIPROCKET', rateCard: { ...DEFAULT_RATE_CARD, LOCAL: { ...DEFAULT_RATE_CARD.LOCAL, transitDaysMin: 3, transitDaysMax: 2 } }, unserviceablePincodes: ['0123'] },
      ['MANUAL'],
    ).join(' | ');
    expect(p).toMatch(/Pickup days: choose at least one day/);
    expect(p).toMatch(/Courier delivery days: days are 1/);
    expect(p).toMatch(/buffer is 0 to 30/);
    expect(p).toMatch(/Unknown logistics provider SHIPROCKET/);
    expect(p).toMatch(/Rate card LOCAL: transit/);
    expect(p).toMatch(/Unserviceable PIN codes/);
  });
});

describe('Courier credentials encryption', () => {
  const key = credentialsKey(Buffer.alloc(32, 7).toString('base64'))!;

  it('round-trips, uses a fresh IV each time and rejects a wrong key or tampering', () => {
    const a = encryptCredentials({ apiKey: 'secret-123' }, key);
    const b = encryptCredentials({ apiKey: 'secret-123' }, key);
    expect(a).not.toEqual(b);
    expect(a).not.toContain('secret-123');
    expect(decryptCredentials(a, key)).toEqual({ apiKey: 'secret-123' });
    expect(() => decryptCredentials(a, Buffer.alloc(32, 8))).toThrow();
    const [iv, tag, body] = a.split('.');
    const flipped = Buffer.from(body, 'base64');
    flipped[0] ^= 1;
    expect(() => decryptCredentials([iv, tag, flipped.toString('base64')].join('.'), key)).toThrow();
  });

  it('needs a 32-byte key and masks secrets', () => {
    expect(credentialsKey(undefined)).toBeNull();
    expect(credentialsKey('short')).toBeNull();
    expect(credentialsKey('ab'.repeat(32))?.length).toBe(32);
    expect(maskCredential('abcdef123456', true)).toBe('••••3456');
    expect(maskCredential('user@x', false)).toBe('user@x');
  });
});

describe('ServiceabilityService helpers', () => {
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
