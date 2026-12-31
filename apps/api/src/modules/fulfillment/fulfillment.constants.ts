/** Courier volumetric divisor (cm³ per kg) used by Indian 3PL aggregators. */
export const VOLUMETRIC_DIVISOR = 5000;

/** Couriers bill in 0.5 kg slabs; serviceability is cached per slab. */
export const WEIGHT_SLAB_KG = 0.5;

/** Serviceability answers are cached (Redis + DB) for 24 hours. */
export const SERVICEABILITY_TTL_SECONDS = 24 * 60 * 60;

/**
 * Existing storefront policy (previously hard-coded in checkout and the cart page):
 * orders at or above ₹1,499 ship free. Below it the customer pays the routed courier rate.
 */
export const FREE_SHIPPING_THRESHOLD_CENTS = 149900;

/** Injection token for the active LogisticsProvider implementation. */
export const LOGISTICS_PROVIDER = Symbol('LOGISTICS_PROVIDER');
