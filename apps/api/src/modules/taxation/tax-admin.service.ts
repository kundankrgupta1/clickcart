import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import {
  GstRegistration,
  GstRegistrationStatus,
  HsnCode,
  TaxRule,
  TaxRuleAudit,
  TaxRuleStatus,
  Warehouse,
} from '../../database/entities';
import { checkGstin, conflictingRules, indiaDate, ruleProblems } from './gst-engine';
import { GST_STATES, stateCodeFor, stateName } from './gst-states';
import { toRuleLike } from './tax.service';
import { EndTaxRuleInput, GstRegistrationInput, HsnInput, TaxRuleInput, VerifyTaxRuleInput } from './tax.dto';

/**
 * Admin side of FR-TAX-001. Nothing here seeds or suggests tax rates: admins enter them from the
 * official notifications, and a rule is used only after a named tax professional verifies it.
 */
@Injectable()
export class TaxAdminService {
  constructor(private readonly dataSource: DataSource) {}

  states() {
    return GST_STATES.map(({ code, name }) => ({ code, name }));
  }

  // ---------------------------------------------------------------- registrations

  async listRegistrations() {
    const regs = await this.dataSource.getRepository(GstRegistration).find({ order: { stateCode: 'ASC', gstin: 'ASC' } });
    const warehouses = await this.dataSource.getRepository(Warehouse).find({ select: ['id', 'name', 'code', 'state', 'gstRegistrationId'] });
    return regs.map((r) => ({
      ...r,
      stateName: stateName(r.stateCode),
      warehouses: warehouses.filter((w) => w.gstRegistrationId === r.id).map((w) => ({ id: w.id, name: w.name, code: w.code })),
    }));
  }

  async createRegistration(dto: GstRegistrationInput, adminId: string | null) {
    const g = checkGstin(dto.gstin ?? '');
    if (!g.ok) throw new BadRequestException(g.problem);
    if (await this.dataSource.getRepository(GstRegistration).exist({ where: { gstin: g.gstin } })) {
      throw new ConflictException('This GSTIN is already registered here.');
    }
    const repo = this.dataSource.getRepository(GstRegistration);
    return repo.save(
      repo.create({
        gstin: g.gstin,
        pan: g.pan,
        stateCode: g.stateCode,
        legalName: dto.legalName.trim(),
        tradeName: dto.tradeName?.trim() || null,
        registeredAddress: dto.registeredAddress.trim(),
        registrationType: dto.registrationType,
        status: dto.status,
        constitution: dto.constitution?.trim() || null,
        stateJurisdiction: dto.stateJurisdiction?.trim() || null,
        centralJurisdiction: dto.centralJurisdiction?.trim() || null,
        updatedByAdminId: adminId,
      }),
    );
  }

  async updateRegistration(id: string, dto: GstRegistrationInput, adminId: string | null) {
    const repo = this.dataSource.getRepository(GstRegistration);
    const reg = await repo.findOne({ where: { id } });
    if (!reg) throw new NotFoundException('GST registration not found');
    if (dto.gstin && dto.gstin.trim().toUpperCase() !== reg.gstin) {
      throw new BadRequestException('A GSTIN cannot be changed. Add the new registration and move the warehouses to it.');
    }
    Object.assign(reg, {
      legalName: dto.legalName.trim(),
      tradeName: dto.tradeName?.trim() || null,
      registeredAddress: dto.registeredAddress.trim(),
      registrationType: dto.registrationType,
      status: dto.status,
      ...(dto.constitution !== undefined ? { constitution: dto.constitution?.trim() || null } : {}),
      ...(dto.stateJurisdiction !== undefined ? { stateJurisdiction: dto.stateJurisdiction?.trim() || null } : {}),
      ...(dto.centralJurisdiction !== undefined ? { centralJurisdiction: dto.centralJurisdiction?.trim() || null } : {}),
      updatedByAdminId: adminId,
    });
    return repo.save(reg);
  }

  /** Links a warehouse to the registration it supplies under. The states must match. */
  async setWarehouseRegistration(warehouseId: string, registrationId: string | null) {
    const wRepo = this.dataSource.getRepository(Warehouse);
    const w = await wRepo.findOne({ where: { id: warehouseId } });
    if (!w) throw new NotFoundException('Warehouse not found');
    if (registrationId) {
      const reg = await this.dataSource.getRepository(GstRegistration).findOne({ where: { id: registrationId } });
      if (!reg) throw new NotFoundException('GST registration not found');
      if (reg.status !== GstRegistrationStatus.ACTIVE) throw new BadRequestException('Only an active registration can be linked.');
      const wState = stateCodeFor(w.state);
      if (!wState) throw new BadRequestException(`The warehouse state "${w.state}" is not a recognised state name. Correct it first.`);
      if (wState !== reg.stateCode) {
        throw new BadRequestException(`${w.name} is in ${stateName(wState)}, but this GSTIN is registered in ${stateName(reg.stateCode)}. A warehouse supplies under the registration of its own state.`);
      }
    }
    w.gstRegistrationId = registrationId;
    await wRepo.save(w);
    return { id: w.id, gstRegistrationId: w.gstRegistrationId };
  }

  // ---------------------------------------------------------------- HSN

  async listHsn() {
    const rows = await this.dataSource.query(`
      SELECT h.code, h.description, h.is_active AS "isActive", h.classification,
             (SELECT count(*)::int FROM products p WHERE p.hsn_code = h.code) AS "productCount",
             (SELECT count(*)::int FROM tax_rules r WHERE r.hsn_code = h.code AND r.status = 'VERIFIED') AS "verifiedRuleCount"
      FROM hsn_codes h ORDER BY h.code`);
    return rows;
  }

  async createHsn(dto: HsnInput) {
    if (!dto.code) throw new BadRequestException('Enter the HSN code.');
    const repo = this.dataSource.getRepository(HsnCode);
    if (await repo.exist({ where: { code: dto.code } })) throw new ConflictException(`HSN ${dto.code} already exists.`);
    return repo.save(repo.create({ code: dto.code, description: dto.description.trim(), classification: dto.classification, isActive: dto.isActive }));
  }

  async updateHsn(code: string, dto: HsnInput) {
    const repo = this.dataSource.getRepository(HsnCode);
    const h = await repo.findOne({ where: { code } });
    if (!h) throw new NotFoundException('HSN code not found');
    Object.assign(h, { description: dto.description.trim(), classification: dto.classification, isActive: dto.isActive });
    return repo.save(h);
  }

  // ---------------------------------------------------------------- rules

  async listRules(hsnCode?: string) {
    const qb = this.dataSource.getRepository(TaxRule).createQueryBuilder('r').orderBy('r.hsn_code').addOrderBy('r.effective_from', 'DESC').addOrderBy('r.priority');
    if (hsnCode) qb.where('r.hsn_code = :hsnCode', { hsnCode });
    const today = indiaDate(new Date());
    return (await qb.getMany()).map((r) => ({
      ...r,
      inForceToday: r.status === TaxRuleStatus.VERIFIED && r.effectiveFrom <= today && (!r.effectiveTo || r.effectiveTo >= today),
    }));
  }

  async ruleAudit(id: string) {
    return this.dataSource.getRepository(TaxRuleAudit).find({ where: { ruleId: id }, order: { createdAt: 'ASC' } });
  }

  private async audit(m: EntityManager, rule: TaxRule, action: string, adminId: string | null) {
    await m.save(TaxRuleAudit, m.create(TaxRuleAudit, { ruleId: rule.id, action, snapshot: { ...rule } as unknown as Record<string, unknown>, adminId }));
  }

  private cleanRule(dto: TaxRuleInput) {
    const fields = {
      hsnCode: dto.hsnCode,
      classification: dto.classification,
      rateBps: dto.rateBps,
      cessBps: dto.cessBps,
      minValueExclusiveCents: dto.minValueExclusiveCents ?? null,
      maxValueInclusiveCents: dto.maxValueInclusiveCents ?? null,
      thresholdBasis: dto.thresholdBasis,
      effectiveFrom: dto.effectiveFrom,
      effectiveTo: dto.effectiveTo ?? null,
      priority: dto.priority,
    };
    const problems = ruleProblems(fields);
    if (problems.length) throw new BadRequestException(problems);
    return { ...fields, notificationRef: dto.notificationRef?.trim() || null, notes: dto.notes?.trim() || null };
  }

  async createRule(dto: TaxRuleInput, adminId: string | null) {
    const fields = this.cleanRule(dto);
    if (!(await this.dataSource.getRepository(HsnCode).exist({ where: { code: fields.hsnCode } }))) {
      throw new BadRequestException(`Add HSN ${fields.hsnCode} to the HSN master first.`);
    }
    return this.dataSource.transaction(async (m) => {
      const rule = await m.save(TaxRule, m.create(TaxRule, { ...fields, status: TaxRuleStatus.DRAFT, createdByAdminId: adminId }));
      await this.audit(m, rule, 'CREATED', adminId);
      return rule;
    });
  }

  private async loadRule(m: EntityManager, id: string) {
    const rule = await m.findOne(TaxRule, { where: { id }, lock: { mode: 'pessimistic_write' } });
    if (!rule) throw new NotFoundException('Tax rule not found');
    return rule;
  }

  async updateRule(id: string, dto: TaxRuleInput, adminId: string | null) {
    const fields = this.cleanRule(dto);
    return this.dataSource.transaction(async (m) => {
      const rule = await this.loadRule(m, id);
      if (rule.status !== TaxRuleStatus.DRAFT) {
        throw new ConflictException('A verified or retired rule cannot be edited. Add a new rule and end this one.');
      }
      Object.assign(rule, fields);
      const saved = await m.save(TaxRule, rule);
      await this.audit(m, saved, 'UPDATED', adminId);
      return saved;
    });
  }

  async verifyRule(id: string, dto: VerifyTaxRuleInput, adminId: string | null) {
    if (dto.confirmChecked !== true) throw new BadRequestException('Confirm that the rule was checked against the official notification.');
    return this.dataSource.transaction(async (m) => {
      const rule = await this.loadRule(m, id);
      if (rule.status !== TaxRuleStatus.DRAFT) throw new ConflictException('Only a draft rule can be verified.');
      // Lock the other verified rules of this HSN so two admins cannot verify conflicting rules at once.
      const others = await m.find(TaxRule, { where: { hsnCode: rule.hsnCode, status: TaxRuleStatus.VERIFIED }, lock: { mode: 'pessimistic_write' } });
      const clashes = conflictingRules(toRuleLike(rule), others.map(toRuleLike));
      if (clashes.length) {
        throw new ConflictException(
          `This rule overlaps ${clashes.length} verified rule(s) for HSN ${rule.hsnCode} with the same priority (starting ${clashes.map((c) => c.effectiveFrom).join(', ')}). End the old rule, change the dates or price band, or give one a different priority.`,
        );
      }
      Object.assign(rule, {
        status: TaxRuleStatus.VERIFIED,
        verifiedByName: dto.verifiedByName.trim(),
        notificationRef: dto.notificationRef.trim(),
        verifiedAt: new Date(),
        verifiedByAdminId: adminId,
      });
      const saved = await m.save(TaxRule, rule);
      await this.audit(m, saved, 'VERIFIED', adminId);
      return saved;
    });
  }

  /** Sets the last day a verified rule applies. Orders already placed keep their snapshot. */
  async endRule(id: string, dto: EndTaxRuleInput, adminId: string | null) {
    return this.dataSource.transaction(async (m) => {
      const rule = await this.loadRule(m, id);
      if (rule.status !== TaxRuleStatus.VERIFIED) throw new ConflictException('Only a verified rule can be given an end date.');
      if (dto.effectiveTo < rule.effectiveFrom) throw new BadRequestException('The end date cannot be before the rule starts.');
      if (rule.effectiveTo && dto.effectiveTo > rule.effectiveTo) {
        throw new BadRequestException('A rule can only be ended earlier, not extended. Add a new verified rule for the later dates.');
      }
      rule.effectiveTo = dto.effectiveTo;
      const saved = await m.save(TaxRule, rule);
      await this.audit(m, saved, 'END_DATED', adminId);
      return saved;
    });
  }

  /** Withdraws a draft or verified rule. Rules are never deleted, so the audit history stays whole. */
  async retireRule(id: string, adminId: string | null) {
    return this.dataSource.transaction(async (m) => {
      const rule = await this.loadRule(m, id);
      if (rule.status === TaxRuleStatus.RETIRED) throw new ConflictException('This rule is already retired.');
      rule.status = TaxRuleStatus.RETIRED;
      const saved = await m.save(TaxRule, rule);
      await this.audit(m, saved, 'RETIRED', adminId);
      return saved;
    });
  }

  // ---------------------------------------------------------------- coverage

  /** What stops orders from getting a verified GST calculation today. */
  /** What still stops orders from carrying a full GST breakdown (per-product HSN/SAC and slab, owner decision 2026-12-31). */
  async coverage() {
    const today = indiaDate(new Date());
    const [counts] = await this.dataSource.query(
      `
      WITH live AS (SELECT p.id, p.hsn_code, p.gst_rate_bps FROM products p WHERE p.status = 'ACTIVE')
      SELECT
        (SELECT count(*)::int FROM live) AS "activeProducts",
        (SELECT count(*)::int FROM live WHERE hsn_code IS NULL) AS "withoutHsn",
        (SELECT count(*)::int FROM live WHERE gst_rate_bps IS NULL) AS "withoutGstSlab",
        (SELECT count(*)::int FROM warehouses w WHERE w.is_active AND w.gst_registration_id IS NULL) AS "warehousesWithoutRegistration",
        (SELECT count(*)::int FROM warehouses w WHERE w.is_active) AS "activeWarehouses",
        (SELECT count(*)::int FROM gst_registrations) AS "registrations"`,
    );
    const missing = await this.dataSource.query(
      `
      SELECT p.id, p.title, p.brand, p.hsn_code AS "hsnCode", p.gst_rate_bps AS "gstRateBps", c.name AS "categoryName",
        CASE WHEN p.gst_rate_bps IS NULL THEN 'NO_GST_SLAB' ELSE 'NO_HSN' END AS reason
      FROM products p JOIN categories c ON c.id = p.category_id
      WHERE p.status = 'ACTIVE' AND (p.hsn_code IS NULL OR p.gst_rate_bps IS NULL)
      ORDER BY c.name, p.title LIMIT 100`,
    );
    const warehouses = await this.dataSource.query(
      `SELECT w.id, w.name, w.code, w.state, w.gst_registration_id AS "gstRegistrationId" FROM warehouses w WHERE w.is_active ORDER BY w.name`,
    );
    return {
      date: today,
      ...counts,
      ready: counts.withoutHsn === 0 && counts.withoutGstSlab === 0 && counts.warehousesWithoutRegistration === 0,
      products: missing,
      warehouses: warehouses.map((w: { state: string }) => ({ ...w, stateCode: stateCodeFor(w.state) })),
    };
  }
}
