'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, AlertTriangle, History } from 'lucide-react';
import { useAdminAuth } from '@/context/AuthContext';
import {
  createGstRegistration,
  createHsnCode,
  createTaxRule,
  endTaxRule,
  fetchGstRegistrations,
  fetchHsnCodes,
  fetchTaxCoverage,
  fetchTaxRuleAudit,
  fetchTaxRules,
  GstRegistrationInput,
  GstRegistrationView,
  HsnView,
  retireTaxRule,
  setWarehouseGstRegistration,
  TaxClassification,
  TaxCoverage,
  TaxRuleAuditEntry,
  TaxRuleInput,
  TaxRuleView,
  updateGstRegistration,
  updateHsnCode,
  updateTaxRule,
  verifyTaxRule,
} from '@/lib/api-client';
import { Badge, Card } from '@/components/ui/primitives';
import { Button } from '@/components/ui/button';
import { Feedback, inputCls, labelCls } from '@/components/merch/shared';

type Msg = { type: 'ok' | 'err'; msg: string } | null;
const errText = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong');

export const CLASSIFICATIONS: Array<{ value: TaxClassification; name: string }> = [
  { value: 'TAXABLE', name: 'Taxable' },
  { value: 'NIL_RATED', name: 'Nil-rated (0%)' },
  { value: 'EXEMPT', name: 'Exempt' },
  { value: 'NON_GST', name: 'Non-GST supply' },
];
const classificationName = (c: TaxClassification) => CLASSIFICATIONS.find((x) => x.value === c)?.name ?? c;

const pct = (bps: number) => `${(bps / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 })}%`;
const rupees = (paise: number) => `₹${(paise / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
/** "12.5" → 1250 basis points; null when not a number. */
const toBps = (v: string) => (v.trim() === '' || Number.isNaN(Number(v)) ? null : Math.round(Number(v) * 100));
const toPaise = (v: string) => (v.trim() === '' || Number.isNaN(Number(v)) ? null : Math.round(Number(v) * 100));

// ---------------------------------------------------------------- readiness

export function ReadinessPanel({ onGo }: { onGo: (tab: 'registrations') => void }) {
  const { token } = useAdminAuth();
  const [c, setC] = useState<TaxCoverage | null>(null);
  const [msg, setMsg] = useState<Msg>(null);
  useEffect(() => {
    if (token) fetchTaxCoverage(token).then(setC).catch((e) => setMsg({ type: 'err', msg: errText(e) }));
  }, [token]);
  if (!c) return msg ? <Feedback value={msg} /> : <p className="text-sm text-brand-muted">Loading…</p>;

  const steps = [
    { done: c.registrations > 0, text: `GST registrations entered: ${c.registrations}`, tab: 'registrations' as const },
    { done: c.warehousesWithoutRegistration === 0, text: `Active warehouses without a GST registration: ${c.warehousesWithoutRegistration} of ${c.activeWarehouses}`, tab: 'registrations' as const },
    { done: c.withoutGstSlab === 0, text: `Active products without a GST slab: ${c.withoutGstSlab} of ${c.activeProducts}`, tab: null },
    { done: c.withoutHsn === 0, text: `Active products without an HSN/SAC code (needed on invoices): ${c.withoutHsn} of ${c.activeProducts}`, tab: null },
  ];
  return (
    <div className="space-y-4">
      <Card className={`p-5 ${c.ready ? 'border-emerald-200 bg-emerald-50' : 'border-amber-200 bg-amber-50'}`}>
        <p className="text-sm font-semibold text-brand-ink">
          {c.ready
            ? 'Every active product has a GST slab and every warehouse a GST registration.'
            : 'Until every step below is done, the lines it affects use the provisional 18% rate. Those lines are marked "provisional" in the order, so they can be found later.'}
        </p>
        <p className="mt-1 text-xs text-brand-muted">Checked for {c.date}. Each product&apos;s GST slab is chosen by an admin in the product editor or the bulk upload; nothing is filled in automatically.</p>
      </Card>
      <Card className="divide-y divide-brand-border">
        {steps.map((s) => (
          <div key={s.text} className="flex items-center gap-3 p-4">
            {s.done ? <CheckCircle2 className="h-5 w-5 text-emerald-600" aria-hidden /> : <AlertTriangle className="h-5 w-5 text-amber-600" aria-hidden />}
            <span className="flex-1 text-sm text-brand-ink">{s.text}</span>
            {!s.done && s.tab && (
              <Button size="sm" variant="outline" onClick={() => onGo(s.tab)}>
                Fix
              </Button>
            )}
          </div>
        ))}
      </Card>
      {c.products.length > 0 && (
        <Card className="p-5">
          <h3 className="text-sm font-bold text-brand-ink">Products missing a GST slab or HSN/SAC code (first 100)</h3>
          <p className="mb-3 text-xs text-brand-muted">Without a slab a line uses the provisional 18% rate and is marked provisional. Set both in the product editor.</p>
          <table className="w-full text-left text-sm">
            <thead className="text-xs text-brand-muted">
              <tr>
                <th className="py-1">Product</th>
                <th>Category</th>
                <th>HSN/SAC</th>
                <th>Slab</th>
                <th>Missing</th>
              </tr>
            </thead>
            <tbody>
              {c.products.map((p) => (
                <tr key={p.id} className="border-t border-brand-border">
                  <td className="py-2">
                    <a className="text-brand-primary hover:underline" href={`/products/${p.id}/edit`}>
                      {p.title}
                    </a>
                  </td>
                  <td>{p.categoryName}</td>
                  <td className="font-mono">{p.hsnCode ?? '—'}</td>
                  <td>{p.gstRateBps == null ? '—' : `${p.gstRateBps / 100}%`}</td>
                  <td>{p.reason === 'NO_HSN' ? 'HSN/SAC code' : 'GST slab'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- registrations

const emptyReg: GstRegistrationInput = { gstin: '', legalName: '', tradeName: '', registeredAddress: '', registrationType: 'REGULAR', status: 'ACTIVE', constitution: '', stateJurisdiction: '', centralJurisdiction: '' };

/** Only the fields the API accepts: it rejects unknown ones, such as id, pan and warehouses. */
const regForm = (r: GstRegistrationView): GstRegistrationInput & { id: string } => ({
  id: r.id,
  gstin: r.gstin,
  legalName: r.legalName,
  tradeName: r.tradeName ?? '',
  registeredAddress: r.registeredAddress,
  registrationType: r.registrationType,
  status: r.status,
  constitution: r.constitution ?? '',
  stateJurisdiction: r.stateJurisdiction ?? '',
  centralJurisdiction: r.centralJurisdiction ?? '',
});

export function RegistrationsPanel() {
  const { token } = useAdminAuth();
  const [regs, setRegs] = useState<GstRegistrationView[]>([]);
  const [coverage, setCoverage] = useState<TaxCoverage | null>(null);
  const [form, setForm] = useState<GstRegistrationInput & { id?: string }>(emptyReg);
  const [open, setOpen] = useState(false);
  const [msg, setMsg] = useState<Msg>(null);

  const load = useCallback(() => {
    if (!token) return;
    Promise.all([fetchGstRegistrations(token), fetchTaxCoverage(token)])
      .then(([r, c]) => {
        setRegs(r);
        setCoverage(c);
      })
      .catch((e) => setMsg({ type: 'err', msg: errText(e) }));
  }, [token]);
  useEffect(load, [load]);

  const save = async () => {
    setMsg(null);
    try {
      const { id, ...body } = form;
      if (id) await updateGstRegistration(id, body, token);
      else await createGstRegistration(body, token);
      setOpen(false);
      setForm(emptyReg);
      setMsg({ type: 'ok', msg: 'Registration saved.' });
      load();
    } catch (e) {
      setMsg({ type: 'err', msg: errText(e) });
    }
  };

  const link = async (warehouseId: string, regId: string) => {
    setMsg(null);
    try {
      await setWarehouseGstRegistration(warehouseId, regId || null, token);
      setMsg({ type: 'ok', msg: 'Warehouse updated.' });
      load();
    } catch (e) {
      setMsg({ type: 'err', msg: errText(e) });
    }
  };

  return (
    <div className="space-y-4">
      <Feedback value={msg} />
      <Card className="p-5">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-sm font-bold text-brand-ink">GST registrations</h3>
          {!open && (
            <Button size="sm" onClick={() => { setForm(emptyReg); setOpen(true); }}>
              Add registration
            </Button>
          )}
        </div>
        <p className="mb-3 text-xs text-brand-muted">
          The GSTIN&apos;s format and check character are checked here. It is not looked up on the GST portal, so enter the details exactly as on the registration certificate.
        </p>
        {open && (
          <div className="mb-4 grid grid-cols-1 gap-3 rounded-lg border border-brand-border p-4 md:grid-cols-2">
            <label className={labelCls}>
              GSTIN *
              <input className={`${inputCls} font-mono uppercase`} maxLength={15} disabled={Boolean(form.id)} value={form.gstin ?? ''} onChange={(e) => setForm({ ...form, gstin: e.target.value.toUpperCase() })} />
            </label>
            <label className={labelCls}>
              Legal name *
              <input className={inputCls} value={form.legalName} onChange={(e) => setForm({ ...form, legalName: e.target.value })} />
            </label>
            <label className={labelCls}>
              Trade name
              <input className={inputCls} value={form.tradeName ?? ''} onChange={(e) => setForm({ ...form, tradeName: e.target.value })} />
            </label>
            <label className={labelCls}>
              Registration type
              <select className={inputCls} value={form.registrationType} onChange={(e) => setForm({ ...form, registrationType: e.target.value as GstRegistrationInput['registrationType'] })}>
                <option value="REGULAR">Regular</option>
                <option value="CASUAL_TAXABLE">Casual taxable person</option>
                <option value="COMPOSITION">Composition (not used to charge GST here)</option>
                <option value="SEZ">SEZ unit (not used to charge GST here)</option>
              </select>
            </label>
            <label className={labelCls}>
              Constitution of business
              <input className={inputCls} placeholder="e.g. Proprietorship" value={form.constitution ?? ''} onChange={(e) => setForm({ ...form, constitution: e.target.value })} />
            </label>
            <label className={labelCls}>
              State jurisdiction
              <input className={inputCls} placeholder="State | Division | Circle" value={form.stateJurisdiction ?? ''} onChange={(e) => setForm({ ...form, stateJurisdiction: e.target.value })} />
            </label>
            <label className={`${labelCls} md:col-span-2`}>
              Central jurisdiction
              <input className={inputCls} placeholder="CBIC | Zone | Commissionerate | Division | Range" value={form.centralJurisdiction ?? ''} onChange={(e) => setForm({ ...form, centralJurisdiction: e.target.value })} />
            </label>
            <label className={`${labelCls} md:col-span-2`}>
              Registered address *
              <textarea rows={2} className="mt-1 block w-full rounded-lg border border-brand-border p-3 text-sm" value={form.registeredAddress} onChange={(e) => setForm({ ...form, registeredAddress: e.target.value })} />
            </label>
            <label className={labelCls}>
              Status
              <select className={inputCls} value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as GstRegistrationInput['status'] })}>
                <option value="ACTIVE">Active</option>
                <option value="SUSPENDED">Suspended</option>
                <option value="CANCELLED">Cancelled</option>
              </select>
            </label>
            <div className="flex items-end gap-2">
              <Button size="sm" onClick={save}>Save</Button>
              <Button size="sm" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
            </div>
          </div>
        )}
        {regs.length === 0 ? (
          <p className="py-4 text-center text-sm text-brand-muted">No registrations yet.</p>
        ) : (
          <table className="w-full text-left text-sm">
            <thead className="text-xs text-brand-muted">
              <tr>
                <th className="py-1">GSTIN</th>
                <th>Name</th>
                <th>State</th>
                <th>Type</th>
                <th>Status</th>
                <th>Warehouses</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {regs.map((r) => (
                <tr key={r.id} className="border-t border-brand-border">
                  <td className="py-2 font-mono">{r.gstin}</td>
                  <td>
                    {r.tradeName || r.legalName}
                    {r.tradeName && <span className="block text-xs text-brand-muted">{r.legalName}{r.constitution ? ` · ${r.constitution}` : ''}</span>}
                  </td>
                  <td>{r.stateName} ({r.stateCode})</td>
                  <td>{r.registrationType}</td>
                  <td>
                    <Badge variant={r.status === 'ACTIVE' ? 'trust' : 'warning'}>{r.status}</Badge>
                  </td>
                  <td>{r.warehouses.map((w) => w.code).join(', ') || '—'}</td>
                  <td className="text-right">
                    <Button size="sm" variant="ghost" onClick={() => { setForm(regForm(r)); setOpen(true); }}>
                      Edit
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>

      {coverage && (
        <Card className="p-5">
          <h3 className="text-sm font-bold text-brand-ink">Which registration each warehouse supplies under</h3>
          <p className="mb-3 text-xs text-brand-muted">Only active registrations in the warehouse&apos;s own state can be chosen.</p>
          <table className="w-full text-left text-sm">
            <tbody>
              {coverage.warehouses.map((w) => {
                const choices = regs.filter((r) => r.status === 'ACTIVE' && r.stateCode === w.stateCode);
                return (
                  <tr key={w.id} className="border-t border-brand-border">
                    <td className="py-2">
                      {w.name} <span className="text-xs text-brand-muted">({w.code})</span>
                    </td>
                    <td>{w.stateCode ? w.state : <span className="text-amber-700">{w.state}: state not recognised</span>}</td>
                    <td className="w-80">
                      <select aria-label={`GST registration for ${w.name}`} className={inputCls} value={w.gstRegistrationId ?? ''} onChange={(e) => link(w.id, e.target.value)}>
                        <option value="">Not set</option>
                        {choices.map((r) => (
                          <option key={r.id} value={r.id}>
                            {r.gstin} · {r.tradeName || r.legalName}
                          </option>
                        ))}
                      </select>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Card>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- HSN master

export function HsnPanel() {
  const { token } = useAdminAuth();
  const [rows, setRows] = useState<HsnView[]>([]);
  const [form, setForm] = useState({ code: '', description: '', classification: 'TAXABLE' as TaxClassification, isActive: true });
  const [editing, setEditing] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [msg, setMsg] = useState<Msg>(null);
  const load = useCallback(() => {
    if (token) fetchHsnCodes(token).then(setRows).catch((e) => setMsg({ type: 'err', msg: errText(e) }));
  }, [token]);
  useEffect(load, [load]);

  const save = async () => {
    setMsg(null);
    try {
      if (editing) await updateHsnCode(editing, form, token);
      else await createHsnCode(form, token);
      setEditing(null);
      setForm({ code: '', description: '', classification: 'TAXABLE', isActive: true });
      setMsg({ type: 'ok', msg: 'HSN code saved.' });
      load();
    } catch (e) {
      setMsg({ type: 'err', msg: errText(e) });
    }
  };
  const shown = rows.filter((r) => !q.trim() || `${r.code} ${r.description}`.toLowerCase().includes(q.trim().toLowerCase()));

  return (
    <div className="space-y-4">
      <Feedback value={msg} />
      <Card className="space-y-3 p-5">
        <h3 className="text-sm font-bold text-brand-ink">{editing ? `Edit HSN ${editing}` : 'Add an HSN code'}</h3>
        <p className="text-xs text-brand-muted">Enter codes and descriptions from the official HSN schedule. The rate is set separately, in a verified tax rule.</p>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-4">
          <label className={labelCls}>
            Code (4, 6 or 8 digits) *
            <input className={`${inputCls} font-mono`} inputMode="numeric" maxLength={8} disabled={Boolean(editing)} value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value.replace(/\D/g, '') })} />
          </label>
          <label className={`${labelCls} md:col-span-2`}>
            Description *
            <input className={inputCls} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
          </label>
          <label className={labelCls}>
            Usual classification
            <select className={inputCls} value={form.classification} onChange={(e) => setForm({ ...form, classification: e.target.value as TaxClassification })}>
              {CLASSIFICATIONS.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
        </div>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={form.isActive} onChange={(e) => setForm({ ...form, isActive: e.target.checked })} /> Can be assigned to products
        </label>
        <div className="flex gap-2">
          <Button size="sm" onClick={save}>{editing ? 'Save' : 'Add code'}</Button>
          {editing && (
            <Button size="sm" variant="outline" onClick={() => { setEditing(null); setForm({ code: '', description: '', classification: 'TAXABLE', isActive: true }); }}>
              Cancel
            </Button>
          )}
        </div>
      </Card>
      <Card className="p-5">
        <input aria-label="Search HSN codes" placeholder="Search code or description" className={`${inputCls} mb-3 max-w-sm`} value={q} onChange={(e) => setQ(e.target.value)} />
        {shown.length === 0 ? (
          <p className="py-4 text-center text-sm text-brand-muted">No HSN codes yet.</p>
        ) : (
          <table className="w-full text-left text-sm">
            <thead className="text-xs text-brand-muted">
              <tr>
                <th className="py-1">Code</th>
                <th>Description</th>
                <th>Classification</th>
                <th>Products</th>
                <th>Verified rules</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {shown.map((r) => (
                <tr key={r.code} className="border-t border-brand-border">
                  <td className="py-2 font-mono">{r.code}</td>
                  <td>
                    {r.description} {!r.isActive && <Badge variant="neutral">Off</Badge>}
                  </td>
                  <td>{classificationName(r.classification)}</td>
                  <td>{r.productCount}</td>
                  <td>{r.verifiedRuleCount === 0 ? <span className="text-amber-700">None</span> : r.verifiedRuleCount}</td>
                  <td className="text-right">
                    <Button size="sm" variant="ghost" onClick={() => { setEditing(r.code); setForm({ code: r.code, description: r.description, classification: r.classification, isActive: r.isActive }); }}>
                      Edit
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </div>
  );
}

// ---------------------------------------------------------------- rules

interface RuleForm {
  hsnCode: string;
  classification: TaxClassification;
  rate: string;
  cess: string;
  above: string;
  upTo: string;
  thresholdBasis: TaxRuleInput['thresholdBasis'];
  effectiveFrom: string;
  effectiveTo: string;
  notificationRef: string;
  priority: string;
  notes: string;
}
const emptyRule: RuleForm = { hsnCode: '', classification: 'TAXABLE', rate: '', cess: '', above: '', upTo: '', thresholdBasis: 'UNIT_SELLING_PRICE', effectiveFrom: '', effectiveTo: '', notificationRef: '', priority: '100', notes: '' };

const toInput = (f: RuleForm): TaxRuleInput => ({
  hsnCode: f.hsnCode.trim(),
  classification: f.classification,
  rateBps: f.classification === 'TAXABLE' ? toBps(f.rate) ?? 0 : 0,
  cessBps: f.classification === 'TAXABLE' ? toBps(f.cess) ?? 0 : 0,
  minValueExclusiveCents: toPaise(f.above),
  maxValueInclusiveCents: toPaise(f.upTo),
  thresholdBasis: f.thresholdBasis,
  effectiveFrom: f.effectiveFrom,
  effectiveTo: f.effectiveTo || null,
  notificationRef: f.notificationRef.trim() || null,
  priority: Number(f.priority) || 0,
  notes: f.notes.trim() || null,
});
const fromRule = (r: TaxRuleView): RuleForm => ({
  hsnCode: r.hsnCode,
  classification: r.classification,
  rate: r.rateBps ? String(r.rateBps / 100) : '',
  cess: r.cessBps ? String(r.cessBps / 100) : '',
  above: r.minValueExclusiveCents != null ? String(r.minValueExclusiveCents / 100) : '',
  upTo: r.maxValueInclusiveCents != null ? String(r.maxValueInclusiveCents / 100) : '',
  thresholdBasis: r.thresholdBasis,
  effectiveFrom: r.effectiveFrom,
  effectiveTo: r.effectiveTo ?? '',
  notificationRef: r.notificationRef ?? '',
  priority: String(r.priority),
  notes: r.notes ?? '',
});

const band = (r: TaxRuleView) => {
  const basis = r.thresholdBasis === 'UNIT_TAXABLE_VALUE' ? 'taxable value' : 'price';
  if (r.minValueExclusiveCents == null && r.maxValueInclusiveCents == null) return 'Any price';
  if (r.minValueExclusiveCents == null) return `Unit ${basis} up to ${rupees(r.maxValueInclusiveCents!)}`;
  if (r.maxValueInclusiveCents == null) return `Unit ${basis} above ${rupees(r.minValueExclusiveCents)}`;
  return `Unit ${basis} above ${rupees(r.minValueExclusiveCents)}, up to ${rupees(r.maxValueInclusiveCents)}`;
};

export function RulesPanel() {
  const { token } = useAdminAuth();
  const [rules, setRules] = useState<TaxRuleView[]>([]);
  const [hsn, setHsn] = useState<HsnView[]>([]);
  const [form, setForm] = useState<RuleForm | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [verifying, setVerifying] = useState<TaxRuleView | null>(null);
  const [verify, setVerify] = useState({ verifiedByName: '', notificationRef: '', confirmChecked: false });
  const [audit, setAudit] = useState<{ id: string; rows: TaxRuleAuditEntry[] } | null>(null);
  const [msg, setMsg] = useState<Msg>(null);

  const load = useCallback(() => {
    if (!token) return;
    Promise.all([fetchTaxRules(token), fetchHsnCodes(token)])
      .then(([r, h]) => {
        setRules(r);
        setHsn(h);
      })
      .catch((e) => setMsg({ type: 'err', msg: errText(e) }));
  }, [token]);
  useEffect(load, [load]);

  const act = async (fn: () => Promise<unknown>, ok: string) => {
    setMsg(null);
    try {
      await fn();
      setMsg({ type: 'ok', msg: ok });
      load();
      return true;
    } catch (e) {
      setMsg({ type: 'err', msg: errText(e) });
      return false;
    }
  };

  const saveDraft = async () => {
    if (!form) return;
    const body = toInput(form);
    if (await act(() => (editingId ? updateTaxRule(editingId, body, token) : createTaxRule(body, token)), 'Draft saved. It is not used for orders until it is verified.')) {
      setForm(null);
      setEditingId(null);
    }
  };

  return (
    <div className="space-y-4">
      <Feedback value={msg} />
      <Card className="border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
        Enter rates only from the official GST rate notifications, and have each rule checked by a qualified tax professional before verifying it. Draft rules are never used for orders. Verified rules cannot be edited: add a new rule and end the old one.
      </Card>

      {!form && (
        <Button size="sm" onClick={() => { setForm({ ...emptyRule }); setEditingId(null); }} disabled={!hsn.length}>
          Add a draft rule
        </Button>
      )}
      {!hsn.length && <p className="text-sm text-brand-muted">Add HSN codes first.</p>}

      {form && (
        <Card className="space-y-3 p-5">
          <h3 className="text-sm font-bold text-brand-ink">{editingId ? 'Edit draft rule' : 'New draft rule'}</h3>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            <label className={labelCls}>
              HSN code *
              <select className={inputCls} value={form.hsnCode} onChange={(e) => setForm({ ...form, hsnCode: e.target.value })}>
                <option value="">Choose…</option>
                {hsn.map((h) => (
                  <option key={h.code} value={h.code}>
                    {h.code} · {h.description.slice(0, 60)}
                  </option>
                ))}
              </select>
            </label>
            <label className={labelCls}>
              Classification
              <select className={inputCls} value={form.classification} onChange={(e) => setForm({ ...form, classification: e.target.value as TaxClassification })}>
                {CLASSIFICATIONS.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
            <label className={labelCls}>
              Priority (lower wins)
              <input className={inputCls} inputMode="numeric" value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value.replace(/\D/g, '') })} />
            </label>
            {form.classification === 'TAXABLE' && (
              <>
                <label className={labelCls}>
                  GST rate (%) *
                  <input className={inputCls} inputMode="decimal" value={form.rate} onChange={(e) => setForm({ ...form, rate: e.target.value })} />
                </label>
                <label className={labelCls}>
                  Cess (% of taxable value)
                  <input className={inputCls} inputMode="decimal" value={form.cess} onChange={(e) => setForm({ ...form, cess: e.target.value })} />
                </label>
                <span />
              </>
            )}
            <label className={labelCls}>
              Applies when the unit value is above (₹)
              <input className={inputCls} inputMode="decimal" placeholder="No lower limit" value={form.above} onChange={(e) => setForm({ ...form, above: e.target.value })} />
            </label>
            <label className={labelCls}>
              …and up to (₹, included)
              <input className={inputCls} inputMode="decimal" placeholder="No upper limit" value={form.upTo} onChange={(e) => setForm({ ...form, upTo: e.target.value })} />
            </label>
            <label className={labelCls}>
              Unit value means
              <select className={inputCls} value={form.thresholdBasis} onChange={(e) => setForm({ ...form, thresholdBasis: e.target.value as RuleForm['thresholdBasis'] })}>
                <option value="UNIT_SELLING_PRICE">Price paid per unit, GST included</option>
                <option value="UNIT_TAXABLE_VALUE">Taxable value per unit, GST excluded</option>
              </select>
            </label>
            <label className={labelCls}>
              In force from *
              <input type="date" className={inputCls} value={form.effectiveFrom} onChange={(e) => setForm({ ...form, effectiveFrom: e.target.value })} />
            </label>
            <label className={labelCls}>
              Last day (optional)
              <input type="date" className={inputCls} value={form.effectiveTo} onChange={(e) => setForm({ ...form, effectiveTo: e.target.value })} />
            </label>
            <label className={labelCls}>
              Official notification
              <input className={inputCls} placeholder="Number and date" value={form.notificationRef} onChange={(e) => setForm({ ...form, notificationRef: e.target.value })} />
            </label>
            <label className={`${labelCls} md:col-span-3`}>
              Notes
              <input className={inputCls} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
            </label>
          </div>
          <div className="flex gap-2">
            <Button size="sm" onClick={saveDraft}>Save draft</Button>
            <Button size="sm" variant="outline" onClick={() => { setForm(null); setEditingId(null); }}>Cancel</Button>
          </div>
        </Card>
      )}

      {verifying && (
        <Card className="space-y-3 border-brand-primary p-5">
          <h3 className="text-sm font-bold text-brand-ink">
            Verify the rule for HSN {verifying.hsnCode}: {verifying.classification === 'TAXABLE' ? pct(verifying.rateBps) : classificationName(verifying.classification)}
            {verifying.cessBps ? ` + ${pct(verifying.cessBps)} cess` : ''}, from {verifying.effectiveFrom}
          </h3>
          <p className="text-xs text-brand-muted">Once verified, orders placed on these dates use this rule, and it can no longer be edited.</p>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <label className={labelCls}>
              Checked by (tax professional) *
              <input className={inputCls} value={verify.verifiedByName} onChange={(e) => setVerify({ ...verify, verifiedByName: e.target.value })} />
            </label>
            <label className={labelCls}>
              Official notification *
              <input className={inputCls} value={verify.notificationRef} onChange={(e) => setVerify({ ...verify, notificationRef: e.target.value })} />
            </label>
          </div>
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" className="mt-1" checked={verify.confirmChecked} onChange={(e) => setVerify({ ...verify, confirmChecked: e.target.checked })} />
            The rate, price band and dates were checked against this notification.
          </label>
          <div className="flex gap-2">
            <Button
              size="sm"
              disabled={!verify.confirmChecked}
              onClick={async () => {
                if (await act(() => verifyTaxRule(verifying.id, verify, token), 'Rule verified. It now applies to orders on its dates.')) setVerifying(null);
              }}
            >
              Verify rule
            </Button>
            <Button size="sm" variant="outline" onClick={() => setVerifying(null)}>Cancel</Button>
          </div>
        </Card>
      )}

      <Card className="p-5">
        {rules.length === 0 ? (
          <p className="py-4 text-center text-sm text-brand-muted">No tax rules yet. Every order line uses the provisional rate until rules are verified.</p>
        ) : (
          <table className="w-full text-left text-sm">
            <thead className="text-xs text-brand-muted">
              <tr>
                <th className="py-1">HSN</th>
                <th>GST</th>
                <th>Applies to</th>
                <th>Dates</th>
                <th>Priority</th>
                <th>Status</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {rules.map((r) => (
                <React.Fragment key={r.id}>
                  <tr className="border-t border-brand-border align-top">
                    <td className="py-2 font-mono">{r.hsnCode}</td>
                    <td>
                      {r.classification === 'TAXABLE' ? pct(r.rateBps) : classificationName(r.classification)}
                      {r.cessBps ? <span className="block text-xs text-brand-muted">+ {pct(r.cessBps)} cess</span> : null}
                    </td>
                    <td className="text-xs">{band(r)}</td>
                    <td className="text-xs">
                      {r.effectiveFrom} to {r.effectiveTo ?? 'open'}
                      {r.notificationRef && <span className="block text-brand-muted">{r.notificationRef}</span>}
                    </td>
                    <td>{r.priority}</td>
                    <td>
                      <Badge variant={r.status === 'VERIFIED' ? (r.inForceToday ? 'trust' : 'accent') : r.status === 'DRAFT' ? 'warning' : 'neutral'}>
                        {r.status === 'VERIFIED' ? (r.inForceToday ? 'In force' : 'Verified') : r.status === 'DRAFT' ? 'Draft' : 'Retired'}
                      </Badge>
                      {r.verifiedByName && <span className="block text-xs text-brand-muted">by {r.verifiedByName}</span>}
                    </td>
                    <td className="space-x-1 whitespace-nowrap text-right">
                      {r.status === 'DRAFT' && (
                        <>
                          <Button size="sm" variant="ghost" onClick={() => { setForm(fromRule(r)); setEditingId(r.id); }}>Edit</Button>
                          <Button size="sm" variant="outline" onClick={() => { setVerifying(r); setVerify({ verifiedByName: '', notificationRef: r.notificationRef ?? '', confirmChecked: false }); }}>Verify</Button>
                        </>
                      )}
                      {r.status === 'VERIFIED' && (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => {
                            const d = window.prompt('Last day this rule applies (YYYY-MM-DD):', r.effectiveTo ?? '');
                            if (d) act(() => endTaxRule(r.id, d, token), 'End date saved.');
                          }}
                        >
                          Set last day
                        </Button>
                      )}
                      {r.status !== 'RETIRED' && (
                        <Button size="sm" variant="ghost" onClick={() => window.confirm('Retire this rule? It will never be used again. Orders already placed keep their tax.') && act(() => retireTaxRule(r.id, token), 'Rule retired.')}>
                          Retire
                        </Button>
                      )}
                      <button
                        type="button"
                        aria-label="History"
                        className="rounded p-1 text-brand-muted hover:bg-brand-subtle"
                        onClick={async () => setAudit(audit?.id === r.id ? null : { id: r.id, rows: await fetchTaxRuleAudit(r.id, token) })}
                      >
                        <History className="h-4 w-4" />
                      </button>
                    </td>
                  </tr>
                  {audit?.id === r.id && (
                    <tr>
                      <td colSpan={7} className="bg-brand-subtle p-3 text-xs">
                        {audit.rows.map((a) => (
                          <div key={a.id}>
                            {new Date(a.createdAt).toLocaleString('en-IN')}: {a.action}
                          </div>
                        ))}
                      </td>
                    </tr>
                  )}
                </React.Fragment>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </div>
  );
}
