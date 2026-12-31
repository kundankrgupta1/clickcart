/**
 * Indian PIN code helpers: validation, approximate geo-location and shipping zones.
 *
 * There is no pincode → lat/lng dataset in this project, so locations are approximated
 * from the 2-digit postal-circle prefix (roughly one per state / large city). That is
 * accurate enough to rank Delhi vs Mumbai vs Bengaluru for a customer, which is all the
 * warehouse selector needs. Swap `approxPincodeCoordinates` for a real dataset later
 * without touching callers.
 */

export const INDIAN_PINCODE_REGEX = /^[1-9][0-9]{5}$/;

export interface GeoPoint {
  lat: number;
  lng: number;
}

export type ShippingZone = 'LOCAL' | 'REGIONAL' | 'ZONAL' | 'NATIONAL' | 'SPECIAL';

export function isValidIndianPincode(value: unknown): value is string {
  return typeof value === 'string' && INDIAN_PINCODE_REGEX.test(value);
}

/** 9xxxxx PIN codes belong to the Army Postal Service; commercial couriers do not deliver there. */
export function isArmyPostalPincode(pincode: string): boolean {
  return pincode.startsWith('9');
}

/**
 * Remote regions with longer transit and typically no COD:
 * J&K / Ladakh (18, 19), North-East (78, 79), Andaman & Nicobar (744), Lakshadweep (6825).
 */
export function isSpecialRegionPincode(pincode: string): boolean {
  return ['18', '19', '78', '79'].includes(pincode.slice(0, 2)) ||
    pincode.startsWith('744') ||
    pincode.startsWith('6825');
}

/** Representative coordinates per 2-digit postal prefix (state capital / main city). */
const PREFIX_CENTROIDS: Record<string, GeoPoint> = {
  '11': { lat: 28.6139, lng: 77.209 }, // Delhi
  '12': { lat: 28.4595, lng: 77.0266 }, // Haryana (Gurugram)
  '13': { lat: 30.3782, lng: 76.7767 }, // Haryana (Ambala)
  '14': { lat: 30.901, lng: 75.8573 }, // Punjab (Ludhiana)
  '15': { lat: 31.634, lng: 74.8723 }, // Punjab (Amritsar)
  '16': { lat: 30.7333, lng: 76.7794 }, // Chandigarh
  '17': { lat: 31.1048, lng: 77.1734 }, // Himachal (Shimla)
  '18': { lat: 32.7266, lng: 74.857 }, // Jammu
  '19': { lat: 34.0837, lng: 74.7973 }, // Srinagar
  '20': { lat: 28.6692, lng: 77.4538 }, // West UP (Ghaziabad / Noida)
  '21': { lat: 25.4358, lng: 81.8463 }, // Prayagraj
  '22': { lat: 26.8467, lng: 80.9462 }, // Lucknow
  '23': { lat: 26.4499, lng: 80.3319 }, // Kanpur
  '24': { lat: 30.3165, lng: 78.0322 }, // Uttarakhand / Rohilkhand
  '25': { lat: 25.3176, lng: 82.9739 }, // Varanasi
  '26': { lat: 29.3803, lng: 79.4636 }, // Kumaon
  '27': { lat: 26.7606, lng: 83.3732 }, // Gorakhpur
  '28': { lat: 27.1767, lng: 78.0081 }, // Agra
  '30': { lat: 26.9124, lng: 75.7873 }, // Jaipur
  '31': { lat: 26.9124, lng: 75.7873 }, // Rajasthan
  '32': { lat: 24.5854, lng: 73.7125 }, // Udaipur
  '33': { lat: 28.0229, lng: 73.3119 }, // Bikaner
  '34': { lat: 26.2389, lng: 73.0243 }, // Jodhpur
  '36': { lat: 22.3039, lng: 70.8022 }, // Rajkot
  '37': { lat: 22.4707, lng: 70.0577 }, // Saurashtra / Kutch
  '38': { lat: 23.0225, lng: 72.5714 }, // Ahmedabad
  '39': { lat: 21.1702, lng: 72.8311 }, // Surat / Vadodara
  '40': { lat: 19.076, lng: 72.8777 }, // Mumbai
  '41': { lat: 18.5204, lng: 73.8567 }, // Pune
  '42': { lat: 19.9975, lng: 73.7898 }, // Nashik
  '43': { lat: 19.8762, lng: 75.3433 }, // Aurangabad
  '44': { lat: 21.1458, lng: 79.0882 }, // Nagpur
  '45': { lat: 22.7196, lng: 75.8577 }, // Indore
  '46': { lat: 23.2599, lng: 77.4126 }, // Bhopal
  '47': { lat: 26.2183, lng: 78.1828 }, // Gwalior
  '48': { lat: 23.1815, lng: 79.9864 }, // Jabalpur
  '49': { lat: 21.2514, lng: 81.6296 }, // Raipur
  '50': { lat: 17.385, lng: 78.4867 }, // Hyderabad
  '51': { lat: 15.8281, lng: 78.0373 }, // Kurnool
  '52': { lat: 16.5062, lng: 80.648 }, // Vijayawada
  '53': { lat: 17.6868, lng: 83.2185 }, // Visakhapatnam
  '56': { lat: 12.9716, lng: 77.5946 }, // Bengaluru
  '57': { lat: 12.2958, lng: 76.6394 }, // Mysuru
  '58': { lat: 15.3647, lng: 75.124 }, // Hubballi
  '59': { lat: 15.8497, lng: 74.4977 }, // Belagavi
  '60': { lat: 13.0827, lng: 80.2707 }, // Chennai
  '61': { lat: 11.9416, lng: 79.8083 }, // Puducherry / Villupuram
  '62': { lat: 9.9252, lng: 78.1198 }, // Madurai
  '63': { lat: 11.6643, lng: 78.146 }, // Salem
  '64': { lat: 11.0168, lng: 76.9558 }, // Coimbatore
  '67': { lat: 11.2588, lng: 75.7804 }, // Kozhikode
  '68': { lat: 9.9312, lng: 76.2673 }, // Kochi
  '69': { lat: 8.5241, lng: 76.9366 }, // Thiruvananthapuram
  '70': { lat: 22.5726, lng: 88.3639 }, // Kolkata
  '71': { lat: 22.5958, lng: 88.2636 }, // Howrah
  '72': { lat: 22.4209, lng: 87.3197 }, // Midnapore
  '73': { lat: 26.7271, lng: 88.3953 }, // Siliguri
  '74': { lat: 23.2324, lng: 87.8615 }, // Bardhaman
  '75': { lat: 20.2961, lng: 85.8245 }, // Bhubaneswar
  '76': { lat: 19.3149, lng: 84.7941 }, // Berhampur
  '77': { lat: 21.4669, lng: 83.9812 }, // Sambalpur
  '78': { lat: 26.1445, lng: 91.7362 }, // Guwahati
  '79': { lat: 25.5788, lng: 91.8933 }, // Shillong / North-East
  '80': { lat: 25.5941, lng: 85.1376 }, // Patna
  '81': { lat: 25.2425, lng: 86.9842 }, // Bhagalpur
  '82': { lat: 24.7914, lng: 84.9994 }, // Gaya
  '83': { lat: 23.3441, lng: 85.3096 }, // Ranchi
  '84': { lat: 26.1209, lng: 85.3647 }, // Muzaffarpur
  '85': { lat: 25.8776, lng: 86.596 }, // Saharsa
};

export function approxPincodeCoordinates(pincode: string): GeoPoint | null {
  return PREFIX_CENTROIDS[pincode.slice(0, 2)] ?? null;
}

/** Great-circle distance in kilometres. */
export function haversineKm(a: GeoPoint, b: GeoPoint): number {
  const R = 6371;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/** Distance used when coordinates are unavailable: derived from shared prefix length. */
function prefixFallbackKm(from: string, to: string): number {
  if (from === to) return 0;
  if (from.slice(0, 3) === to.slice(0, 3)) return 15;
  if (from.slice(0, 2) === to.slice(0, 2)) return 150;
  if (from[0] === to[0]) return 700;
  return 1500;
}

/**
 * Approximate road-agnostic distance between two PIN codes.
 * `fromPoint` may carry a warehouse's exact coordinates.
 */
export function estimateDistanceKm(
  fromPincode: string,
  toPincode: string,
  fromPoint?: GeoPoint | null,
): number {
  if (fromPincode === toPincode) return 0;
  const a = fromPoint ?? approxPincodeCoordinates(fromPincode);
  const b = approxPincodeCoordinates(toPincode);
  if (!a || !b) return prefixFallbackKm(fromPincode, toPincode);
  const km = haversineKm(a, b);
  // Same sorting district (first 3 digits) is local regardless of centroid noise.
  return fromPincode.slice(0, 3) === toPincode.slice(0, 3) ? Math.min(km, 25) : km;
}

/** Courier-style zone between a pickup and a delivery PIN code. */
export function resolveShippingZone(pickupPincode: string, deliveryPincode: string): ShippingZone {
  if (isSpecialRegionPincode(deliveryPincode)) return 'SPECIAL';
  if (pickupPincode.slice(0, 3) === deliveryPincode.slice(0, 3)) return 'LOCAL';
  const km = estimateDistanceKm(pickupPincode, deliveryPincode);
  if (pickupPincode.slice(0, 2) === deliveryPincode.slice(0, 2) || km <= 400) return 'REGIONAL';
  if (pickupPincode[0] === deliveryPincode[0] || km <= 1200) return 'ZONAL';
  return 'NATIONAL';
}
