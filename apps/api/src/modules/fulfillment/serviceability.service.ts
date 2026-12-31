import { Injectable } from '@nestjs/common';
import { ServiceabilityCacheService } from './cache/serviceability-cache.service';
import { EstimateSource } from './delivery-estimator';
import { ServiceabilityResult } from './logistics/logistics-provider.interface';
import { LogisticsSettingsService } from './logistics/logistics-settings.service';
import { MANUAL_PROVIDER } from './logistics/manual.provider';
import { serviceabilityWithFallback } from './logistics/provider-registry';
import { toWeightSlabKg } from './utils/weight.util';

export interface RouteQuote extends ServiceabilityResult {
  weightSlabKg: number;
  fromCache: boolean;
  source: EstimateSource;
  providerCode: string;
}

/**
 * The delivery window for one parcel (FR-DEL-001). An estimate, never a commitment.
 * earliestDate / latestDate are the delivery window; minDays / maxDays count from today.
 */
export interface DeliveryEstimate {
  minDays: number;
  maxDays: number;
  /** e.g. "3-5 days" */
  label: string;
  earliestDate: string;
  latestDate: string;
  /** Day the parcel should be ready for the courier. */
  dispatchDate: string;
  source: EstimateSource;
  provider: string;
  ruleRef: string | null;
  calculatedAt: string;
  isEstimate: true;
}

/**
 * Serviceability, rates and transit for a route: cache (Redis, then DB, 24 h) → the default
 * logistics provider → the fallback provider if allowed. A cached answer counts only if it came
 * from the same provider and rules version.
 */
@Injectable()
export class ServiceabilityService {
  constructor(
    private readonly logistics: LogisticsSettingsService,
    private readonly cache: ServiceabilityCacheService,
  ) {}

  async quoteRoute(pickupPincode: string, deliveryPincode: string, chargeableWeightKg: number): Promise<RouteQuote> {
    const query = { pickupPincode, deliveryPincode, weightSlabKg: toWeightSlabKg(chargeableWeightKg) };
    const settings = await this.logistics.get();
    const manual = this.logistics.provider(MANUAL_PROVIDER)!;
    const primary = this.logistics.provider(settings.defaultProvider) ?? manual;
    const expectedTag = primary.code === MANUAL_PROVIDER ? `${MANUAL_PROVIDER}@v${settings.version}` : primary.code;

    const cached = await this.cache.get(query);
    if (cached && cached.provider === expectedTag) {
      return {
        ...cached,
        weightSlabKg: query.weightSlabKg,
        fromCache: true,
        source: primary.mode === 'MANUAL' ? 'INTERNAL_RULES' : 'PROVIDER',
        providerCode: primary.code,
      };
    }

    const fresh = await serviceabilityWithFallback(query, {
      primary,
      fallback: this.logistics.provider(settings.fallbackProvider) ?? manual,
      allowFallback: settings.allowFallback,
    });
    // An answer given after the default provider failed is not kept: try the provider again next time.
    if (fresh.source !== 'FALLBACK') await this.cache.set(query, { isServiceable: fresh.isServiceable, provider: fresh.provider, quote: fresh.quote });
    return { ...fresh, weightSlabKg: query.weightSlabKg, fromCache: false };
  }

  /** COD override: offered only when EVERY product allows it AND the courier supports it. */
  static resolveCod(courierCodAvailable: boolean, productsCodAllowed: boolean[]): boolean {
    return courierCodAvailable && productsCodAllowed.every(Boolean);
  }
}
