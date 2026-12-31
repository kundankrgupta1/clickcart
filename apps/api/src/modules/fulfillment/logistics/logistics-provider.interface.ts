/**
 * Abstraction over a 3PL aggregator (Shiprocket, Delhivery, ...).
 *
 * Today the app binds `ZoneRateCardProvider`, a self-contained estimator, because there is
 * no courier account yet. To go live, add e.g. `ShiprocketProvider implements
 * LogisticsProvider` that calls the aggregator's serviceability API, and bind it to the
 * `LOGISTICS_PROVIDER` token in FulfillmentModule. Callers and caching stay unchanged.
 */

export interface ServiceabilityQuery {
  pickupPincode: string;
  deliveryPincode: string;
  /** Billing slab, already rounded up (see toWeightSlabKg). */
  weightSlabKg: number;
}

export interface CourierQuote {
  courierName: string;
  /** Courier transit time range in calendar days (excludes warehouse prep time). */
  transitDaysMin: number;
  transitDaysMax: number;
  codAvailable: boolean;
  rateCents: number;
}

export interface ServiceabilityResult {
  isServiceable: boolean;
  /** Identifier of the provider that produced this answer. */
  provider: string;
  /** Best (recommended) courier option, or null when not serviceable. */
  quote: CourierQuote | null;
}

export interface LogisticsProvider {
  readonly name: string;
  checkServiceability(query: ServiceabilityQuery): Promise<ServiceabilityResult>;
}
