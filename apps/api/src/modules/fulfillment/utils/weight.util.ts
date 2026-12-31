import { VOLUMETRIC_DIVISOR, WEIGHT_SLAB_KG } from '../fulfillment.constants';

export interface ParcelDimensions {
  deadWeightGrams: number;
  lengthCm: number;
  breadthCm: number;
  heightCm: number;
}

const round3 = (n: number) => Math.round(n * 1000) / 1000;

/** volumetricWeightKg = (L × B × H) / 5000 */
export function volumetricWeightKg(lengthCm: number, breadthCm: number, heightCm: number): number {
  return round3((lengthCm * breadthCm * heightCm) / VOLUMETRIC_DIVISOR);
}

/** Chargeable weight = max(dead weight, volumetric weight), in kg. */
export function chargeableWeightKg(p: ParcelDimensions): number {
  const deadKg = p.deadWeightGrams / 1000;
  return round3(Math.max(deadKg, volumetricWeightKg(p.lengthCm, p.breadthCm, p.heightCm)));
}

/**
 * Chargeable weight of a shipment holding several units. Units are billed individually and
 * summed, which slightly over-estimates versus a consolidated carton (a safe upper bound).
 */
export function shipmentChargeableWeightKg(lines: Array<ParcelDimensions & { quantity: number }>): number {
  return round3(lines.reduce((sum, l) => sum + chargeableWeightKg(l) * l.quantity, 0));
}

/** Round up to the courier billing slab (minimum one slab): 0.3 → 0.5, 1.2 → 1.5. */
export function toWeightSlabKg(weightKg: number, slabKg = WEIGHT_SLAB_KG): number {
  const slabs = Math.max(1, Math.ceil(round3(weightKg) / slabKg));
  return Math.round(slabs * slabKg * 100) / 100;
}
