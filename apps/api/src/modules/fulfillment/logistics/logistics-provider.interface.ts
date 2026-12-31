/**
 * FR-LOG-001 (brief §16): the contract every logistics provider implements.
 *
 * Only MANUAL exists today: the business has not chosen a courier. A real adapter (Shiprocket,
 * Delhivery, Blue Dart, DTDC, ...) implements this interface against that provider's actual API,
 * declares its capabilities and credential fields, and is registered in LogisticsProviderRegistry.
 * No adapter may be listed as available until its API contract has been implemented and tested.
 */

export type LogisticsCapability =
  | 'SERVICEABILITY'
  | 'RATES'
  | 'ESTIMATE'
  /** Books the shipment with the courier and returns the courier's AWB. */
  | 'CREATE_SHIPMENT'
  | 'CANCEL_SHIPMENT'
  /** Fetches tracking from the courier. */
  | 'TRACK'
  | 'LABEL'
  | 'PICKUP_SCHEDULING'
  | 'WEBHOOK';

export type LogisticsMode = 'MANUAL' | 'API';

export interface CredentialField {
  key: string;
  label: string;
  secret: boolean;
  required: boolean;
}

// ---------------------------------------------------------------- serviceability and rates

export interface ServiceabilityQuery {
  pickupPincode: string;
  deliveryPincode: string;
  /** Billing slab, already rounded up (see toWeightSlabKg). */
  weightSlabKg: number;
}
export type ServiceabilityRequest = ServiceabilityQuery & { codRequired?: boolean };

export interface CourierQuote {
  courierName: string;
  /** Courier transit time in courier delivery days (excludes warehouse preparation). */
  transitDaysMin: number;
  transitDaysMax: number;
  codAvailable: boolean;
  rateCents: number;
  /** What produced the figures, e.g. "rate-card:v3:REGIONAL" or a provider quote id. */
  ruleRef?: string;
}

export interface ServiceabilityResult {
  isServiceable: boolean;
  /** Code of the provider that answered (with the rules version for MANUAL). */
  provider: string;
  /** Recommended option, or null when not serviceable. */
  quote: CourierQuote | null;
}

export type ShippingRateRequest = ServiceabilityRequest;
export type ShippingRateResult = CourierQuote;

export interface DeliveryEstimateRequest extends ServiceabilityQuery {
  /** Planned pickup date (Indian date). */
  pickupDate: string;
}
export interface DeliveryEstimateResult {
  transitDaysMin: number;
  transitDaysMax: number;
  /** Set only when the provider gives dates itself. */
  deliveryStartDate?: string;
  deliveryEndDate?: string;
  ruleRef: string;
}

// ---------------------------------------------------------------- shipments

export interface CreateShipmentRequest {
  shipmentNumber: string;
  pickupWarehouseId: string;
  pickupPincode: string;
  deliveryPincode: string;
  weightKg: number;
  codAmountCents: number;
}

export type ShipmentResult =
  /** The courier booked it and gave an AWB. */
  | { status: 'BOOKED'; awbNumber: string; courierName: string; trackingUrl: string | null; labelUrl: string | null; providerRef: string }
  /** Nothing was booked: a person must book with the courier and enter the AWB from its receipt. */
  | { status: 'MANUAL_ACTION_REQUIRED'; awbNumber: null; message: string };

export interface CancelShipmentRequest {
  shipmentNumber: string;
  awbNumber: string | null;
}
export interface CancellationResult {
  /** True when the courier confirmed the cancellation. */
  cancelledWithCourier: boolean;
  message: string;
}

export interface TrackingRequest {
  shipmentNumber: string;
  awbNumber: string | null;
}
export interface TrackingResult {
  /** False: the provider cannot fetch tracking; the shipment's own events are the record. */
  fetched: boolean;
  events: Array<{ status: string; at: string; location: string | null; note: string | null }>;
  message?: string;
}

export interface ConnectionTestResult {
  ok: boolean;
  message: string;
}

export interface LogisticsProvider {
  readonly code: string;
  readonly displayName: string;
  readonly mode: LogisticsMode;
  readonly capabilities: ReadonlySet<LogisticsCapability>;
  readonly credentialFields: readonly CredentialField[];

  checkServiceability(request: ServiceabilityRequest): Promise<ServiceabilityResult>;
  getShippingRates(request: ShippingRateRequest): Promise<ShippingRateResult[]>;
  estimateDelivery(request: DeliveryEstimateRequest): Promise<DeliveryEstimateResult>;
  createShipment(request: CreateShipmentRequest): Promise<ShipmentResult>;
  cancelShipment(request: CancelShipmentRequest): Promise<CancellationResult>;
  trackShipment(request: TrackingRequest): Promise<TrackingResult>;
  testConnection(credentials: Record<string, string>): Promise<ConnectionTestResult>;
}

export const supports = (p: Pick<LogisticsProvider, 'capabilities'>, c: LogisticsCapability) => p.capabilities.has(c);
