'use client';

import { Suspense, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { ClipboardList, MapPin, PackagePlus, RefreshCw, Search, ShieldAlert, SlidersHorizontal } from 'lucide-react';
import {
  adjustStock,
  countStock,
  fetchStock,
  inspectStock,
  markDamaged,
  newKey,
  quarantineStock,
  receiveStock,
  searchCatalog,
  updateStockRow,
  writeOffDamaged,
} from '@/lib/api';
import { useAction, useLoad } from '@/lib/useLoad';
import { useWmsAuth } from '@/context/AuthContext';
import { attrText, can, fmtNum } from '@/lib/format';
import type { AdjustmentReason, StockRow } from '@/lib/types';
import { Badge, Card, Skeleton } from '@/components/ui/primitives';
import { Button } from '@/components/ui/button';
import { EmptyState, ErrorNote, Field, Modal, PageHeader, Pager, SuccessNote, inputClass } from '@/components/ui/form';

const LIMIT = 50;
type Filter = 'all' | 'low' | 'out';
type Dialog = { kind: 'receive'; row?: StockRow } | { kind: 'adjust' | 'count' | 'location' | 'condition'; row: StockRow };

const REASONS: Array<{ value: AdjustmentReason; label: string; sign: 1 | -1 }> = [
  { value: 'DAMAGED', label: 'Damaged (kept as damaged stock)', sign: -1 },
  { value: 'LOST', label: 'Lost / missing', sign: -1 },
  { value: 'EXPIRED', label: 'Expired', sign: -1 },
  { value: 'FOUND', label: 'Found', sign: 1 },
  { value: 'RETURN_RESTOCK', label: 'Customer return restocked', sign: 1 },
  { value: 'OTHER', label: 'Other', sign: -1 },
];

export default function InventoryPage() {
  return (
    <Suspense fallback={<Skeleton className="h-64" />}>
      <Inventory />
    </Suspense>
  );
}

function Inventory() {
  const { me } = useWmsAuth();
  const params = useSearchParams();
  const initial = params.get('filter');
  const [filter, setFilter] = useState<Filter>(initial === 'low' || initial === 'out' ? initial : 'all');
  const [q, setQ] = useState('');
  const [query, setQuery] = useState('');
  const [offset, setOffset] = useState(0);
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const canEdit = can(me?.role, 'INVENTORY');

  useEffect(() => setOffset(0), [filter, query]);
  const { data, error, loading, reload } = useLoad(
    (t) => fetchStock(t, { q: query || undefined, filter, limit: LIMIT, offset }),
    [filter, query, offset],
  );

  const finished = (message: string) => {
    setDialog(null);
    setNotice(message);
    void reload();
  };

  return (
    <div>
      <PageHeader
        title="Inventory"
        subtitle=""
        actions={
          <>
            {canEdit && (
              <Button size="sm" onClick={() => setDialog({ kind: 'receive' })}>
                <PackagePlus className="h-3.5 w-3.5" aria-hidden="true" /> Receive stock
              </Button>
            )}
            <Button variant="outline" size="sm" onClick={() => void reload()} disabled={loading}>
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" /> Refresh
            </Button>
          </>
        }
      />

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="flex rounded-xl border border-brand-border bg-white p-1" role="tablist">
          {(['all', 'low', 'out'] as Filter[]).map((f) => (
            <button
              key={f}
              type="button"
              role="tab"
              aria-selected={filter === f}
              onClick={() => setFilter(f)}
              className={`rounded-lg px-3 py-1.5 text-sm font-semibold ${
                filter === f ? 'bg-brand-primary text-white' : 'text-brand-muted hover:bg-brand-subtle'
              }`}
            >
              {f === 'all' ? 'All' : f === 'low' ? 'Low stock' : 'Out of stock'}
            </button>
          ))}
        </div>
        <form
          className="flex min-w-[240px] flex-1 gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            setQuery(q.trim());
          }}
        >
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
            <input
              aria-label="Search stock"
              placeholder="SKU or product name"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              className={`${inputClass} pl-9`}
            />
          </div>
          <Button type="submit" variant="outline">
            Search
          </Button>
        </form>
      </div>

      <div className="mb-3 space-y-2">
        <ErrorNote message={error} />
        <SuccessNote message={notice} />
      </div>

      {!data ? (
        <Skeleton className="h-64" />
      ) : data.items.length === 0 ? (
        <EmptyState
          title="No stock records match"
          body={canEdit ? 'Use “Receive stock” to book in units for a catalogue SKU.' : undefined}
        />
      ) : (
        <Card className="overflow-x-auto">
          <table className="w-full min-w-[820px] text-left text-sm">
            <thead className="border-b border-brand-border bg-brand-subtle text-xs uppercase tracking-wide text-brand-muted">
              <tr>
                <th className="px-4 py-3 font-semibold">SKU / item</th>
                <th className="px-4 py-3 font-semibold">Shelf</th>
                <th className="px-4 py-3 text-right font-semibold">On hand</th>
                <th className="px-4 py-3 text-right font-semibold">Reserved</th>
                <th className="px-4 py-3 text-right font-semibold">Available</th>
                <th className="px-4 py-3 text-right font-semibold">Reorder at</th>
                <th className="px-4 py-3 text-right font-semibold">Not sellable</th>
                {canEdit && <th className="px-4 py-3 font-semibold">Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-brand-border">
              {data.items.map((r) => (
                <tr key={r.variantId} className="hover:bg-brand-subtle">
                  <td className="px-4 py-3">
                    <span className="block font-mono text-xs text-brand-muted">{r.sku}</span>
                    <span className="block font-medium text-brand-ink">{r.productTitle}</span>
                    <span className="text-[11px] text-brand-muted">{attrText(r.attributes)}</span>
                    {(!r.variantActive || r.productStatus !== 'ACTIVE') && (
                      <Badge variant="neutral" className="ml-1">
                        {r.productStatus === 'ACTIVE' ? 'variant off' : r.productStatus.toLowerCase()}
                      </Badge>
                    )}
                  </td>
                  <td className="px-4 py-3 font-mono text-xs font-bold">{r.shelfLocation ?? '—'}</td>
                  <td className="px-4 py-3 text-right tabular-nums">{fmtNum(r.stockQty)}</td>
                  <td className="px-4 py-3 text-right tabular-nums text-brand-muted">{fmtNum(r.reservedQty)}</td>
                  <td className="px-4 py-3 text-right">
                    <Badge variant={r.health === 'OUT' ? 'danger' : r.health === 'LOW' ? 'warning' : 'trust'}>
                      <span className="tabular-nums">{fmtNum(r.availableQty)}</span>
                    </Badge>
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums text-brand-muted">{r.reorderLevel ?? '—'}</td>
                  <td className="px-4 py-3 text-right text-[11px] leading-tight text-brand-muted">
                    {r.damagedQty || r.quarantinedQty || r.inTransitQty ? (
                      <>
                        {r.damagedQty > 0 && <span className="block text-red-700">{fmtNum(r.damagedQty)} damaged</span>}
                        {r.quarantinedQty > 0 && <span className="block text-amber-700">{fmtNum(r.quarantinedQty)} to inspect</span>}
                        {r.inTransitQty > 0 && <span className="block">{fmtNum(r.inTransitQty)} inbound</span>}
                      </>
                    ) : (
                      '—'
                    )}
                  </td>
                  {canEdit && (
                    <td className="px-4 py-3">
                      <div className="flex gap-1">
                        <IconBtn label="Receive" onClick={() => setDialog({ kind: 'receive', row: r })} icon={PackagePlus} />
                        <IconBtn label="Adjust" onClick={() => setDialog({ kind: 'adjust', row: r })} icon={SlidersHorizontal} />
                        <IconBtn label="Count" onClick={() => setDialog({ kind: 'count', row: r })} icon={ClipboardList} />
                        <IconBtn label="Shelf" onClick={() => setDialog({ kind: 'location', row: r })} icon={MapPin} />
                        <IconBtn label="Condition" onClick={() => setDialog({ kind: 'condition', row: r })} icon={ShieldAlert} />
                      </div>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
      {data && <Pager total={data.total} limit={LIMIT} offset={offset} onChange={setOffset} />}

      {dialog?.kind === 'receive' && <ReceiveDialog row={dialog.row} onClose={() => setDialog(null)} onDone={finished} />}
      {dialog?.kind === 'adjust' && <AdjustDialog row={dialog.row} onClose={() => setDialog(null)} onDone={finished} />}
      {dialog?.kind === 'count' && <CountDialog row={dialog.row} onClose={() => setDialog(null)} onDone={finished} />}
      {dialog?.kind === 'location' && <LocationDialog row={dialog.row} onClose={() => setDialog(null)} onDone={finished} />}
      {dialog?.kind === 'condition' && <ConditionDialog row={dialog.row} onClose={() => setDialog(null)} onDone={finished} />}
    </div>
  );
}

function IconBtn({ label, onClick, icon: Icon }: { label: string; onClick: () => void; icon: typeof Search }) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={label}
      className="inline-flex h-8 items-center gap-1 rounded-lg border border-brand-border bg-white px-2 text-xs font-semibold text-brand-ink hover:bg-brand-subtle"
    >
      <Icon className="h-3.5 w-3.5" aria-hidden="true" />
      {label}
    </button>
  );
}

function RowSummary({ row }: { row: StockRow }) {
  return (
    <div className="mb-4 rounded-lg bg-brand-subtle p-3 text-xs">
      <span className="block font-mono text-brand-muted">{row.sku}</span>
      <span className="block font-semibold text-brand-ink">{row.productTitle}</span>
      {row.stocked ? (
        <span className="text-brand-muted">
          On hand {row.stockQty} · reserved {row.reservedQty} · available {row.availableQty}
          {row.shelfLocation ? ` · shelf ${row.shelfLocation}` : ''}
          {row.damagedQty ? ` · damaged ${row.damagedQty}` : ''}
          {row.quarantinedQty ? ` · to inspect ${row.quarantinedQty}` : ''}
        </span>
      ) : (
        <span className="text-brand-muted">Not stocked here yet</span>
      )}
    </div>
  );
}

type DialogProps = { onClose: () => void; onDone: (message: string) => void };

function ReceiveDialog({ row: initialRow, onClose, onDone }: DialogProps & { row?: StockRow }) {
  const action = useAction();
  const [row, setRow] = useState<StockRow | undefined>(initialRow);
  const [term, setTerm] = useState('');
  const [results, setResults] = useState<StockRow[] | null>(null);
  const [qty, setQty] = useState('');
  const [shelf, setShelf] = useState(initialRow?.shelfLocation ?? '');
  const [ref, setRef] = useState('');

  const search = async () => {
    if (term.trim().length < 2) return;
    const res = await action.run((t) => searchCatalog(t, term.trim()));
    if (res) setResults(res);
  };

  return (
    <Modal title="Receive stock (GRN)" onClose={onClose} wide>
      <div className="space-y-4">
        <ErrorNote message={action.error} />
        {!row ? (
          <>
            <form
              className="flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                void search();
              }}
            >
              <input
                autoFocus
                aria-label="Find SKU"
                placeholder="Scan or type SKU / product name"
                value={term}
                onChange={(e) => setTerm(e.target.value)}
                className={inputClass}
              />
              <Button type="submit" variant="outline" disabled={action.busy}>
                Find
              </Button>
            </form>
            {results && results.length === 0 && (
              <p className="text-xs text-brand-muted">
                No catalogue SKU matches in this warehouse&apos;s categories. New products are added by the admin team.
              </p>
            )}
            {results && results.length > 0 && (
              <ul className="max-h-80 divide-y divide-brand-border overflow-y-auto rounded-lg border border-brand-border">
                {results.map((r) => (
                  <li key={r.variantId}>
                    <button
                      type="button"
                      onClick={() => {
                        setRow(r);
                        setShelf(r.shelfLocation ?? '');
                      }}
                      className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left hover:bg-brand-subtle"
                    >
                      <span>
                        <span className="block font-mono text-xs text-brand-muted">{r.sku}</span>
                        <span className="block text-sm font-medium">{r.productTitle}</span>
                        <span className="text-[11px] text-brand-muted">{attrText(r.attributes)}</span>
                      </span>
                      <span className="shrink-0 text-xs text-brand-muted">
                        {r.stocked ? `${r.stockQty} on hand` : 'new here'}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </>
        ) : (
          <form
            className="space-y-4"
            onSubmit={async (e) => {
              e.preventDefault();
              const res = await action.run((t) =>
                receiveStock(t, {
                  variantId: row.variantId,
                  quantity: Number(qty),
                  shelfLocation: shelf.trim() || undefined,
                  reference: ref.trim() || undefined,
                }),
              );
              if (res) onDone(`Received ${qty} × ${row.sku}. On hand now ${res.stockQty}.`);
            }}
          >
            <RowSummary row={row} />
            {!initialRow && (
              <button type="button" onClick={() => setRow(undefined)} className="text-xs font-semibold text-brand-primary">
                Choose a different SKU
              </button>
            )}
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label="Quantity received" htmlFor="qty">
                <input
                  id="qty"
                  type="number"
                  min={1}
                  max={100000}
                  required
                  autoFocus
                  value={qty}
                  onChange={(e) => setQty(e.target.value)}
                  className={inputClass}
                />
              </Field>
              <Field label="Shelf / bin" htmlFor="shelf">
                <input
                  id="shelf"
                  placeholder="A-12-03"
                  maxLength={60}
                  value={shelf}
                  onChange={(e) => setShelf(e.target.value)}
                  className={`${inputClass} font-mono`}
                />
              </Field>
              <Field label="GRN / invoice ref." htmlFor="ref">
                <input
                  id="ref"
                  maxLength={60}
                  value={ref}
                  onChange={(e) => setRef(e.target.value)}
                  className={inputClass}
                />
              </Field>
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={onClose}>
                Cancel
              </Button>
              <Button type="submit" disabled={action.busy || !qty}>
                {action.busy ? 'Saving...' : 'Book in stock'}
              </Button>
            </div>
          </form>
        )}
      </div>
    </Modal>
  );
}

function AdjustDialog({ row, onClose, onDone }: DialogProps & { row: StockRow }) {
  const action = useAction();
  const [reason, setReason] = useState<AdjustmentReason>('DAMAGED');
  const [direction, setDirection] = useState<1 | -1>(-1);
  const [qty, setQty] = useState('');
  const [note, setNote] = useState('');
  const delta = direction * Number(qty || 0);

  return (
    <Modal title="Stock adjustment" onClose={onClose}>
      <form
        className="space-y-4"
        onSubmit={async (e) => {
          e.preventDefault();
          const res = await action.run((t) =>
            adjustStock(t, { variantId: row.variantId, delta, reasonCode: reason, note: note.trim() || undefined }),
          );
          if (res) onDone(`Adjusted ${row.sku} by ${delta > 0 ? '+' : ''}${delta}. On hand now ${res.stockQty}.`);
        }}
      >
        <RowSummary row={row} />
        <ErrorNote message={action.error} />
        <Field label="Reason" htmlFor="reason">
          <select
            id="reason"
            value={reason}
            onChange={(e) => {
              const r = REASONS.find((x) => x.value === e.target.value)!;
              setReason(r.value);
              setDirection(r.sign);
            }}
            className={inputClass}
          >
            {REASONS.map((r) => (
              <option key={r.value} value={r.value}>
                {r.label}
              </option>
            ))}
          </select>
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Direction" htmlFor="dir">
            <select
              id="dir"
              value={direction}
              onChange={(e) => setDirection(Number(e.target.value) as 1 | -1)}
              className={inputClass}
            >
              <option value={-1}>Remove units</option>
              <option value={1}>Add units</option>
            </select>
          </Field>
          <Field label="Units" htmlFor="units">
            <input
              id="units"
              type="number"
              min={1}
              required
              value={qty}
              onChange={(e) => setQty(e.target.value)}
              className={inputClass}
            />
          </Field>
        </div>
        <Field label="Note" htmlFor="note">
          <input id="note" maxLength={150} value={note} onChange={(e) => setNote(e.target.value)} className={inputClass} />
        </Field>
        {direction === -1 && Number(qty) > row.availableQty && (
          <p className="text-[11px] text-amber-700">
            Only {row.availableQty} units are free; the rest are reserved for open orders and cannot be removed.
          </p>
        )}
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" variant={direction === -1 ? 'danger' : 'primary'} disabled={action.busy || !qty}>
            {action.busy ? 'Saving...' : `${direction === -1 ? 'Remove' : 'Add'} ${qty || 0} units`}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

function CountDialog({ row, onClose, onDone }: DialogProps & { row: StockRow }) {
  const action = useAction();
  const [counted, setCounted] = useState('');
  const [note, setNote] = useState('');
  const diff = counted === '' ? null : Number(counted) - row.stockQty;

  return (
    <Modal title="Cycle count" onClose={onClose}>
      <form
        className="space-y-4"
        onSubmit={async (e) => {
          e.preventDefault();
          const res = await action.run((t) =>
            countStock(t, { variantId: row.variantId, countedQty: Number(counted), note: note.trim() || undefined }),
          );
          if (res) onDone(`Count saved for ${row.sku}: on hand ${res.stockQty}.`);
        }}
      >
        <RowSummary row={row} />
        <ErrorNote message={action.error} />
        <Field
          label="Units physically on the shelf"
          htmlFor="counted"
          hint="Include units already picked into totes but not yet dispatched."
        >
          <input
            id="counted"
            type="number"
            min={0}
            required
            autoFocus
            value={counted}
            onChange={(e) => setCounted(e.target.value)}
            className={inputClass}
          />
        </Field>
        {diff !== null && diff !== 0 && (
          <p className={`text-xs font-semibold ${diff < 0 ? 'text-red-700' : 'text-emerald-700'}`}>
            Variance {diff > 0 ? '+' : ''}
            {diff} against system stock of {row.stockQty}
          </p>
        )}
        <Field label="Note" htmlFor="cnote">
          <input id="cnote" maxLength={150} value={note} onChange={(e) => setNote(e.target.value)} className={inputClass} />
        </Field>
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={action.busy || counted === ''}>
            {action.busy ? 'Saving...' : 'Save count'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

function LocationDialog({ row, onClose, onDone }: DialogProps & { row: StockRow }) {
  const action = useAction();
  const [shelf, setShelf] = useState(row.shelfLocation ?? '');
  const [reorder, setReorder] = useState(String(row.reorderLevel ?? 5));

  return (
    <Modal title="Shelf & reorder level" onClose={onClose}>
      <form
        className="space-y-4"
        onSubmit={async (e) => {
          e.preventDefault();
          const res = await action.run((t) =>
            updateStockRow(t, row.variantId, { shelfLocation: shelf.trim(), reorderLevel: Number(reorder) }),
          );
          if (res) onDone(`Saved ${row.sku}: shelf ${res.shelfLocation ?? '—'}, reorder at ${res.reorderLevel}.`);
        }}
      >
        <RowSummary row={row} />
        <ErrorNote message={action.error} />
        <div className="grid grid-cols-2 gap-3">
          <Field label="Shelf / bin" htmlFor="loc">
            <input
              id="loc"
              maxLength={60}
              value={shelf}
              onChange={(e) => setShelf(e.target.value)}
              className={`${inputClass} font-mono`}
            />
          </Field>
          <Field label="Reorder when available ≤" htmlFor="reorder">
            <input
              id="reorder"
              type="number"
              min={0}
              required
              value={reorder}
              onChange={(e) => setReorder(e.target.value)}
              className={inputClass}
            />
          </Field>
        </div>
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={action.busy}>
            {action.busy ? 'Saving...' : 'Save'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

type ConditionAction = 'damage' | 'quarantine' | 'inspect' | 'writeoff';
const CONDITION_ACTIONS: Array<{ value: ConditionAction; label: string; hint: string }> = [
  { value: 'damage', label: 'Mark damaged', hint: 'Free sellable units move to damaged stock and stop being sold.' },
  { value: 'quarantine', label: 'Hold for inspection', hint: 'Free sellable units are held (not sold) until inspected.' },
  { value: 'inspect', label: 'Inspect held units', hint: 'Courier returns and held units: put good ones back on sale, the rest to damaged.' },
  { value: 'writeoff', label: 'Write off damaged', hint: 'Damaged units leave the warehouse (disposed or returned to vendor).' },
];

/** Damaged and quarantined stock (returns inspection, write-offs). */
function ConditionDialog({ row, onClose, onDone }: DialogProps & { row: StockRow }) {
  const action = useAction();
  const [key] = useState(newKey);
  const [kind, setKind] = useState<ConditionAction>(row.quarantinedQty > 0 ? 'inspect' : 'damage');
  const [qty, setQty] = useState('');
  const [restock, setRestock] = useState('');
  const [damaged, setDamaged] = useState('');
  const [note, setNote] = useState('');
  const max = kind === 'writeoff' ? row.damagedQty : kind === 'inspect' ? row.quarantinedQty : row.availableQty;
  const inspectTotal = Number(restock || 0) + Number(damaged || 0);
  const ready = kind === 'inspect' ? inspectTotal > 0 && inspectTotal <= max : Number(qty) > 0 && Number(qty) <= max;

  return (
    <Modal title="Stock condition" onClose={onClose}>
      <form
        className="space-y-4"
        onSubmit={async (e) => {
          e.preventDefault();
          const n = note.trim() || undefined;
          const body = { variantId: row.variantId, quantity: Number(qty), note: n };
          const res = await action.run((t) =>
            kind === 'damage'
              ? markDamaged(t, body, key)
              : kind === 'quarantine'
                ? quarantineStock(t, body, key)
                : kind === 'writeoff'
                  ? writeOffDamaged(t, body, key)
                  : inspectStock(t, { variantId: row.variantId, restockQty: Number(restock || 0), damagedQty: Number(damaged || 0), note: n }, key),
          );
          if (res) {
            onDone(`${row.sku}: available ${res.availableQty}, damaged ${res.damagedQty}, held for inspection ${res.quarantinedQty}.`);
          }
        }}
      >
        <RowSummary row={row} />
        <ErrorNote message={action.error} />
        <Field label="What happened" htmlFor="cond-kind" hint={CONDITION_ACTIONS.find((a) => a.value === kind)?.hint}>
          <select id="cond-kind" value={kind} onChange={(e) => setKind(e.target.value as ConditionAction)} className={inputClass}>
            {CONDITION_ACTIONS.map((a) => (
              <option key={a.value} value={a.value}>
                {a.label}
              </option>
            ))}
          </select>
        </Field>
        {kind === 'inspect' ? (
          <div className="grid grid-cols-2 gap-3">
            <Field label="Back on sale" htmlFor="cond-restock">
              <input id="cond-restock" type="number" min={0} max={max} value={restock} onChange={(e) => setRestock(e.target.value)} className={inputClass} />
            </Field>
            <Field label="Damaged" htmlFor="cond-damaged">
              <input id="cond-damaged" type="number" min={0} max={max} value={damaged} onChange={(e) => setDamaged(e.target.value)} className={inputClass} />
            </Field>
          </div>
        ) : (
          <Field label="Units" htmlFor="cond-units">
            <input id="cond-units" type="number" min={1} max={max} required value={qty} onChange={(e) => setQty(e.target.value)} className={inputClass} />
          </Field>
        )}
        <p className="text-[11px] text-brand-muted">Up to {max} units for this action.</p>
        <Field label="Note" htmlFor="cond-note">
          <input id="cond-note" maxLength={150} value={note} onChange={(e) => setNote(e.target.value)} className={inputClass} />
        </Field>
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={action.busy || !ready}>
            {action.busy ? 'Saving...' : 'Save'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
