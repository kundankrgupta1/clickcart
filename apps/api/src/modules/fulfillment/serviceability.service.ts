import { Inject, Injectable } from '@nestjs/common';
import { LOGISTICS_PROVIDER } from './fulfillment.constants';
import {
  LogisticsProvider,
  ServiceabilityResult,
} from './logistics/logistics-provider.interface';
import { ServiceabilityCacheService } from './cache/serviceability-cache.service';
import { toWeightSlabKg } from './utils/weight.util';

export interface RouteQuote extends ServiceabilityResult {
  weightSlabKg: number;
  fromCache: boolean;
}

export interface DeliveryEstimate {
  /** Total days from order to doorstep (prep + transit). */
  minDays: number;
  maxDays: number;
  /** e.g. "3-5 days" */
  label: string;
  /** ISO dates (YYYY-MM-DD) */
  earliestDate: string;
  latestDate: string;
}

const toIsoDate = (d: Date) => d.toISOString().slice(0, 10);

/**
 * Serviceability + TAT (turn-around time):
 *   cache (Redis → DB, 24h) → LogisticsProvider on miss → + warehouse prep buffer.
 */
@Injectable()
export class ServiceabilityService {
  constructor(
    @Inject(LOGISTICS_PROVIDER) private readonly provider: LogisticsProvider,
    private readonly cache: ServiceabilityCacheService,
  ) {}

  async quoteRoute(
    pickupPincode: string,
    deliveryPincode: string,
    chargeableWeightKg: number,
  ): Promise<RouteQuote> {
    const query = {
      pickupPincode,
      deliveryPincode,
      weightSlabKg: toWeightSlabKg(chargeableWeightKg),
    };

    const cached = await this.cache.get(query);
    if (cached) {
      return { ...cached, weightSlabKg: query.weightSlabKg, fromCache: true };
    }

    const fresh = await this.provider.checkServiceability(query);
    await this.cache.set(query, fresh);
    return { ...fresh, weightSlabKg: query.weightSlabKg, fromCache: false };
  }

  /** Adds the warehouse packing buffer to courier transit days. */
  static buildEstimate(
    transitDaysMin: number,
    transitDaysMax: number,
    prepDays: number,
    from: Date = new Date(),
  ): DeliveryEstimate {
    const minDays = Math.max(1, transitDaysMin + prepDays);
    const maxDays = Math.max(minDays, transitDaysMax + prepDays);
    const addDays = (n: number) => {
      const d = new Date(from);
      d.setUTCDate(d.getUTCDate() + n);
      return d;
    };
    return {
      minDays,
      maxDays,
      label: minDays === maxDays ? `${minDays} days` : `${minDays}-${maxDays} days`,
      earliestDate: toIsoDate(addDays(minDays)),
      latestDate: toIsoDate(addDays(maxDays)),
    };
  }

  /** COD override: offered only when EVERY product allows it AND the courier supports it. */
  static resolveCod(courierCodAvailable: boolean, productsCodAllowed: boolean[]): boolean {
    return courierCodAvailable && productsCodAllowed.every(Boolean);
  }
}
