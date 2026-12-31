import { LogisticsSettings, ShippingZoneKey, ZoneRateRule } from '../../../database/entities';
import { WEIGHT_SLAB_KG } from '../fulfillment.constants';
import { isArmyPostalPincode, resolveShippingZone } from '../utils/pincode.util';
import {
  CancellationResult,
  ConnectionTestResult,
  CourierQuote,
  DeliveryEstimateRequest,
  DeliveryEstimateResult,
  LogisticsCapability,
  LogisticsProvider,
  ServiceabilityRequest,
  ServiceabilityResult,
  ShipmentResult,
  TrackingResult,
} from './logistics-provider.interface';

export const MANUAL_PROVIDER = 'MANUAL';

/**
 * Starting rules (the rate card used before Phase 5). Admins change them under Logistics.
 * They are internal estimates, not a courier's tariff.
 */
export const DEFAULT_RATE_CARD: Record<ShippingZoneKey, ZoneRateRule> = {
  LOCAL: { serviceable: true, transitDaysMin: 1, transitDaysMax: 2, firstSlabCents: 4000, additionalSlabCents: 1500, codAvailable: true },
  REGIONAL: { serviceable: true, transitDaysMin: 2, transitDaysMax: 3, firstSlabCents: 4500, additionalSlabCents: 2000, codAvailable: true },
  ZONAL: { serviceable: true, transitDaysMin: 3, transitDaysMax: 4, firstSlabCents: 5500, additionalSlabCents: 2500, codAvailable: true },
  NATIONAL: { serviceable: true, transitDaysMin: 4, transitDaysMax: 6, firstSlabCents: 6500, additionalSlabCents: 3000, codAvailable: true },
  SPECIAL: { serviceable: true, transitDaysMin: 6, transitDaysMax: 9, firstSlabCents: 9000, additionalSlabCents: 4000, codAvailable: false },
};

export const DEFAULT_MANUAL_COURIERS = ['Delhivery', 'Blue Dart', 'DTDC', 'Ekart', 'XpressBees', 'Shadowfax', 'Ecom Express', 'India Post'];

type Rules = Pick<LogisticsSettings, 'rateCard' | 'unserviceablePincodes' | 'version'>;

/** Zone, serviceability and price from the internal rules. Pure. */
export function quoteFromRules(rules: Rules, q: { pickupPincode: string; deliveryPincode: string; weightSlabKg: number }): ServiceabilityResult {
  const provider = `${MANUAL_PROVIDER}@v${rules.version}`;
  const blocked =
    isArmyPostalPincode(q.deliveryPincode) || rules.unserviceablePincodes.some((p) => p && q.deliveryPincode.startsWith(p));
  if (blocked) return { isServiceable: false, provider, quote: null };
  const zone = resolveShippingZone(q.pickupPincode, q.deliveryPincode);
  const rule = rules.rateCard[zone];
  if (!rule?.serviceable) return { isServiceable: false, provider, quote: null };
  const slabs = Math.max(1, Math.ceil(q.weightSlabKg / WEIGHT_SLAB_KG - 1e-9));
  const quote: CourierQuote = {
    // Not a courier's name: manual mode has not chosen a courier yet.
    courierName: `Standard delivery (${zone.toLowerCase()})`,
    transitDaysMin: rule.transitDaysMin,
    transitDaysMax: rule.transitDaysMax,
    codAvailable: rule.codAvailable,
    rateCents: rule.firstSlabCents + (slabs - 1) * rule.additionalSlabCents,
    ruleRef: `rate-card:v${rules.version}:${zone}`,
  };
  return { isServiceable: true, provider, quote };
}

/**
 * Manual logistics mode (brief §16): internal rules for serviceability, rates and estimates;
 * shipments are booked by staff with the courier and the AWB is typed in from its receipt.
 * It never books a shipment, never invents an AWB, and never fetches tracking.
 */
export class ManualLogisticsProvider implements LogisticsProvider {
  readonly code = MANUAL_PROVIDER;
  readonly displayName = 'Manual (no courier connected)';
  readonly mode = 'MANUAL' as const;
  readonly capabilities: ReadonlySet<LogisticsCapability> = new Set<LogisticsCapability>(['SERVICEABILITY', 'RATES', 'ESTIMATE']);
  readonly credentialFields = [] as const;

  constructor(private readonly rules: () => Promise<Rules>) {}

  async checkServiceability(request: ServiceabilityRequest): Promise<ServiceabilityResult> {
    return quoteFromRules(await this.rules(), request);
  }

  async getShippingRates(request: ServiceabilityRequest) {
    const r = await this.checkServiceability(request);
    return r.quote ? [r.quote] : [];
  }

  async estimateDelivery(request: DeliveryEstimateRequest): Promise<DeliveryEstimateResult> {
    const r = await this.checkServiceability(request);
    if (!r.quote) throw new Error(`${request.deliveryPincode} is not served`);
    return { transitDaysMin: r.quote.transitDaysMin, transitDaysMax: r.quote.transitDaysMax, ruleRef: r.quote.ruleRef! };
  }

  async createShipment(): Promise<ShipmentResult> {
    return {
      status: 'MANUAL_ACTION_REQUIRED',
      awbNumber: null,
      message: 'No courier is connected. Book the parcel with the courier, then enter the courier and the AWB from its receipt.',
    };
  }

  async cancelShipment(): Promise<CancellationResult> {
    return { cancelledWithCourier: false, message: 'No courier is connected: cancel the booking with the courier yourself.' };
  }

  async trackShipment(_request: { shipmentNumber: string; awbNumber: string | null }): Promise<TrackingResult> {
    return { fetched: false, events: [], message: "No courier is connected: tracking is the status updates entered by staff. Use the courier's own tracking page for its scans." };
  }

  async testConnection(): Promise<ConnectionTestResult> {
    return { ok: true, message: 'Manual mode has no connection to test: it uses the internal rules on this page.' };
  }
}
