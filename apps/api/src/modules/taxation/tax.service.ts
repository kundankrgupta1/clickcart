import { Injectable } from '@nestjs/common';
import { DataSource, EntityManager, In } from 'typeorm';
import { GstRegistration, GstRegistrationStatus, GstRegistrationType, TaxRule, Warehouse } from '../../database/entities';
import { indiaDate, LineTaxResult, placeOfSupplyForDelivery, RuleLike, slabLineTax, SupplyContext } from './gst-engine';
import { PROVISIONAL_GST_RATE_BPS } from './gst-inclusive';

export interface TaxLineInput {
  key: string;
  hsnCode: string | null;
  /** The product's GST slab in basis points; null when not chosen yet. */
  gstRateBps: number | null;
  /** What the customer pays for the line after discounts (prices include GST, decision B2). */
  amountPaise: number;
  quantity: number;
  warehouseId: string | null;
}

export interface TaxedLine extends LineTaxResult {
  key: string;
  hsnCode: string | null;
  supplierGstin: string | null;
  supplierStateCode: string | null;
  placeOfSupplyCode: string | null;
}

/** Registration types the engine can charge GST under; others need a tax professional's set-up. */
const USABLE_TYPES = [GstRegistrationType.REGULAR, GstRegistrationType.CASUAL_TAXABLE];

export const toRuleLike = (r: TaxRule): RuleLike => ({
  id: r.id,
  hsnCode: r.hsnCode,
  classification: r.classification,
  rateBps: r.rateBps,
  cessBps: r.cessBps,
  minValueExclusiveCents: r.minValueExclusiveCents,
  maxValueInclusiveCents: r.maxValueInclusiveCents,
  thresholdBasis: r.thresholdBasis,
  effectiveFrom: typeof r.effectiveFrom === 'string' ? r.effectiveFrom : indiaDate(new Date(r.effectiveFrom)),
  effectiveTo: r.effectiveTo == null ? null : typeof r.effectiveTo === 'string' ? r.effectiveTo : indiaDate(new Date(r.effectiveTo)),
  priority: r.priority,
  status: r.status,
});

/**
 * FR-TAX-001: works out GST for order lines from each product's own GST slab (owner decision
 * 2026-12-31; HSN rules are no longer used), the supplying warehouse's GST registration and the
 * place of supply. Shipping is not taxed here (master §18: no
 * flat assumption for shipping; its treatment needs a tax professional).
 */
@Injectable()
export class TaxService {
  constructor(private readonly dataSource: DataSource) {}

  async taxLines(lines: TaxLineInput[], deliveryState: string | null | undefined, at: Date, manager?: EntityManager): Promise<TaxedLine[]> {
    const m = manager ?? this.dataSource.manager;
    const warehouseIds = [...new Set(lines.map((l) => l.warehouseId).filter((w): w is string => Boolean(w)))];
    const warehouses = warehouseIds.length ? await m.find(Warehouse, { where: { id: In(warehouseIds) } }) : [];
    const regIds = [...new Set(warehouses.map((w) => w.gstRegistrationId).filter((x): x is string => Boolean(x)))];
    const regs = regIds.length ? await m.find(GstRegistration, { where: { id: In(regIds) } }) : [];

    const regById = new Map(regs.map((r) => [r.id, r]));
    const regByWarehouse = new Map(warehouses.map((w) => [w.id, w.gstRegistrationId ? regById.get(w.gstRegistrationId) ?? null : null]));
    const placeOfSupplyCode = placeOfSupplyForDelivery(deliveryState);
    void at; // rates are the product's current slab; `at` is kept for the call contract

    return lines.map((l) => {
      const reg = l.warehouseId ? regByWarehouse.get(l.warehouseId) ?? null : null;
      const usable = reg && reg.status === GstRegistrationStatus.ACTIVE && USABLE_TYPES.includes(reg.registrationType);
      const supply: SupplyContext = {
        supplierStateCode: usable ? reg!.stateCode : null,
        supplierGap: usable ? null : reg ? 'REGISTRATION_NOT_USABLE' : 'NO_GST_REGISTRATION',
        placeOfSupplyCode,
      };
      const result = slabLineTax(
        { gstRateBps: l.gstRateBps, amountPaise: l.amountPaise },
        supply,
        { inclusive: true, provisionalRateBps: PROVISIONAL_GST_RATE_BPS },
      );
      return {
        ...result,
        key: l.key,
        hsnCode: l.hsnCode,
        supplierGstin: usable ? reg!.gstin : null,
        supplierStateCode: supply.supplierStateCode,
        placeOfSupplyCode,
      };
    });
  }
}
