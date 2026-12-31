import { Injectable } from '@nestjs/common';
import { WEIGHT_SLAB_KG } from '../fulfillment.constants';
import {
  isArmyPostalPincode,
  resolveShippingZone,
  ShippingZone,
} from '../utils/pincode.util';
import {
  LogisticsProvider,
  ServiceabilityQuery,
  ServiceabilityResult,
} from './logistics-provider.interface';

interface ZoneRate {
  transitDaysMin: number;
  transitDaysMax: number;
  /** Price of the first 0.5 kg slab. */
  firstSlabCents: number;
  /** Price of every additional 0.5 kg slab. */
  additionalSlabCents: number;
  codAvailable: boolean;
}

/**
 * Typical Indian surface-courier rate card. Edit here to tune promises and fees
 * until a real courier contract supplies live rates.
 */
export const ZONE_RATE_CARD: Record<ShippingZone, ZoneRate> = {
  LOCAL: { transitDaysMin: 1, transitDaysMax: 2, firstSlabCents: 4000, additionalSlabCents: 1500, codAvailable: true },
  REGIONAL: { transitDaysMin: 2, transitDaysMax: 3, firstSlabCents: 4500, additionalSlabCents: 2000, codAvailable: true },
  ZONAL: { transitDaysMin: 3, transitDaysMax: 4, firstSlabCents: 5500, additionalSlabCents: 2500, codAvailable: true },
  NATIONAL: { transitDaysMin: 4, transitDaysMax: 6, firstSlabCents: 6500, additionalSlabCents: 3000, codAvailable: true },
  SPECIAL: { transitDaysMin: 6, transitDaysMax: 9, firstSlabCents: 9000, additionalSlabCents: 4000, codAvailable: false },
};

/**
 * Courier-free LogisticsProvider: derives serviceability, transit time, COD and rate
 * from the pickup → delivery zone. Deterministic, no network calls, no API keys.
 */
@Injectable()
export class ZoneRateCardProvider implements LogisticsProvider {
  readonly name = 'ZONE_RATE_CARD';

  async checkServiceability(query: ServiceabilityQuery): Promise<ServiceabilityResult> {
    if (isArmyPostalPincode(query.deliveryPincode)) {
      return { isServiceable: false, provider: this.name, quote: null };
    }

    const zone = resolveShippingZone(query.pickupPincode, query.deliveryPincode);
    const rate = ZONE_RATE_CARD[zone];
    const slabs = Math.max(1, Math.round(query.weightSlabKg / WEIGHT_SLAB_KG));

    return {
      isServiceable: true,
      provider: this.name,
      quote: {
        courierName: `Standard Surface (${zone.toLowerCase()})`,
        transitDaysMin: rate.transitDaysMin,
        transitDaysMax: rate.transitDaysMax,
        codAvailable: rate.codAvailable,
        rateCents: rate.firstSlabCents + (slabs - 1) * rate.additionalSlabCents,
      },
    };
  }
}
