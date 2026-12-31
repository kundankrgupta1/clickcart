import { Injectable } from '@nestjs/common';
import { DataSource, EntityManager, In } from 'typeorm';
import { GstRegistration, GstRegistrationStatus, GstRegistrationType, HsnCode, TaxRule, TaxRuleStatus, Warehouse } from '../../database/entities';
import { indiaDate, LineTaxResult, placeOfSupplyForDelivery, RuleLike, SupplyContext, taxLine } from './gst-engine';
import { PROVISIONAL_GST_RATE_BPS } from './gst-inclusive';

export interface TaxLineInput {
  key: string;
  hsnCode: string | null;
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
 * FR-TAX-001: works out GST for order lines from the HSN master, VERIFIED tax rules, the supplying
 * warehouse's GST registration and the place of supply. Shipping is not taxed here (master §18: no
 * flat assumption for shipping; its treatment needs a tax professional).
 */
@Injectable()
export class TaxService {
  constructor(private readonly dataSource: DataSource) {}

  async taxLines(lines: TaxLineInput[], deliveryState: string | null | undefined, at: Date, manager?: EntityManager): Promise<TaxedLine[]> {
    const m = manager ?? this.dataSource.manager;
    const codes = [...new Set(lines.map((l) => l.hsnCode).filter((c): c is string => Boolean(c)))];
    const warehouseIds = [...new Set(lines.map((l) => l.warehouseId).filter((w): w is string => Boolean(w)))];

    const [hsn, rules, warehouses] = await Promise.all([
      codes.length ? m.find(HsnCode, { where: { code: In(codes) } }) : Promise.resolve([] as HsnCode[]),
      codes.length ? m.find(TaxRule, { where: { hsnCode: In(codes), status: TaxRuleStatus.VERIFIED } }) : Promise.resolve([] as TaxRule[]),
      warehouseIds.length ? m.find(Warehouse, { where: { id: In(warehouseIds) } }) : Promise.resolve([] as Warehouse[]),
    ]);
    const regIds = [...new Set(warehouses.map((w) => w.gstRegistrationId).filter((x): x is string => Boolean(x)))];
    const regs = regIds.length ? await m.find(GstRegistration, { where: { id: In(regIds) } }) : [];

    const active = new Set(hsn.filter((h) => h.isActive).map((h) => h.code));
    const ruleLikes = rules.map(toRuleLike);
    const regById = new Map(regs.map((r) => [r.id, r]));
    const regByWarehouse = new Map(warehouses.map((w) => [w.id, w.gstRegistrationId ? regById.get(w.gstRegistrationId) ?? null : null]));
    const placeOfSupplyCode = placeOfSupplyForDelivery(deliveryState);
    const date = indiaDate(at);

    return lines.map((l) => {
      const reg = l.warehouseId ? regByWarehouse.get(l.warehouseId) ?? null : null;
      const usable = reg && reg.status === GstRegistrationStatus.ACTIVE && USABLE_TYPES.includes(reg.registrationType);
      const supply: SupplyContext = {
        supplierStateCode: usable ? reg!.stateCode : null,
        supplierGap: usable ? null : reg ? 'REGISTRATION_NOT_USABLE' : 'NO_GST_REGISTRATION',
        placeOfSupplyCode,
      };
      const result = taxLine(
        { hsnCode: l.hsnCode, hsnActive: l.hsnCode ? active.has(l.hsnCode) : false, amountPaise: l.amountPaise, quantity: l.quantity },
        ruleLikes,
        supply,
        { inclusive: true, date, provisionalRateBps: PROVISIONAL_GST_RATE_BPS },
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
