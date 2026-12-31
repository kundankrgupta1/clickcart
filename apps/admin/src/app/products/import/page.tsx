'use client';

import { Notice } from '@/components/transfers/shared';
import { Button } from '@/components/ui/button';
import { Badge, Card } from '@/components/ui/primitives';
import { useAdminAuth } from '@/context/AuthContext';
import {
    commitProductImport,
    fetchCategories,
    fetchWarehouses,
    ImportPlanView,
    ImportRow,
    ImportRowResult,
    validateProductImport,
} from '@/lib/api-client';
import { downloadTemplate, FIELD_OF_COLUMN, readPdf, readSpreadsheet, suggestSku, TEMPLATE_COLUMNS } from '@/lib/import-parsers';
import { Category, Warehouse } from '@/lib/types';
import { ArrowLeft, CheckCircle2, Download, FileSpreadsheet, FileText, Plus, Trash2, TriangleAlert, UploadCloud } from 'lucide-react';
import Link from 'next/link';
import React, { useEffect, useMemo, useState } from 'react';

type Field = Exclude<keyof ImportRow, 'rowNumber'>;
type Source = { kind: 'sheet' | 'pdf' | 'manual'; name: string; notes: string[] };
const PAGE = 50;
const SHORT: Record<Field, string> = {
    title: 'Product Title',
    category: 'Category',
    brand: 'Brand',
    sku: 'SKU',
    sellingPrice: 'Selling ₹ (incl. GST)',
    mrp: 'MRP ₹',
    stockQty: 'Stock',
    hsnCode: 'HSN/SAC',
    gstSlab: 'GST',
    description: 'Description',
    attributes: 'Attributes',
};
const WIDTH: Partial<Record<Field, string>> = { title: 'w-56', description: 'w-56', attributes: 'w-48', category: 'w-32', brand: 'w-28', sku: 'w-36' };
const FIELDS = TEMPLATE_COLUMNS.map((c) => FIELD_OF_COLUMN[c]);

/** FR-CAT-IMPORT: bulk product import from Excel / CSV, or rows read from a PDF for review. */
export default function ProductImportPage() {
    const { token } = useAdminAuth();
    const [categories, setCategories] = useState<Category[]>([]);
    const [warehouses, setWarehouses] = useState<Warehouse[]>([]);
    const [warehouseId, setWarehouseId] = useState('');
    const [publishComplete, setPublishComplete] = useState(true);
    const [rows, setRows] = useState<ImportRow[]>([]);
    const [source, setSource] = useState<Source | null>(null);
    const [plan, setPlan] = useState<ImportPlanView | null>(null);
    const [checkedFor, setCheckedFor] = useState<string | null>(null);
    const [result, setResult] = useState<ImportPlanView | null>(null);
    const [busy, setBusy] = useState<string | null>(null);
    const [notice, setNotice] = useState<{ type: 'ok' | 'err'; msg: string } | null>(null);
    const [page, setPage] = useState(0);
    const [onlyProblems, setOnlyProblems] = useState(false);

    useEffect(() => {
        fetchCategories().then(setCategories).catch(() => setCategories([]));
        if (token) fetchWarehouses(token).then((w) => setWarehouses(w.filter((x) => x.isActive))).catch(() => setWarehouses([]));
    }, [token]);

    const request = useMemo(() => ({ rows, warehouseId: warehouseId || undefined, publishComplete }), [rows, warehouseId, publishComplete]);
    const fingerprint = useMemo(() => JSON.stringify(request), [request]);
    const upToDate = plan !== null && checkedFor === fingerprint;
    const byRow = useMemo(() => new Map<number, ImportRowResult>((plan?.rows ?? []).map((r) => [r.rowNumber, r])), [plan]);
    const visible = useMemo(
        () => (onlyProblems && plan ? rows.filter((r) => (byRow.get(r.rowNumber)?.errors.length ?? 0) > 0 || (byRow.get(r.rowNumber)?.warnings.length ?? 0) > 0) : rows),
        [rows, onlyProblems, plan, byRow],
    );
    const pages = Math.max(1, Math.ceil(visible.length / PAGE));
    const shown = visible.slice(page * PAGE, page * PAGE + PAGE);
    const categoryNames = categories.map((c) => c.name);

    const load = async (file: File) => {
        setNotice(null);
        setPlan(null);
        setResult(null);
        setPage(0);
        const ext = file.name.toLowerCase().split('.').pop();
        setBusy(`Reading ${file.name}…`);
        try {
            if (ext === 'pdf') {
                const r = await readPdf(file);
                if (!r.rows.length) throw new Error('No product rows were found in this PDF. Rows need at least a name and a price; type them in below or use the spreadsheet template.');
                setRows(r.rows);
                setSource({
                    kind: 'pdf',
                    name: file.name,
                    notes: [
                        `${r.rows.length} rows read from ${r.lines} lines of text${r.headerFound ? ', using the column headings found' : ' (no column headings found, so columns were guessed)'}.`,
                        'Check every row. Prices on a supplier invoice are usually what you paid, before GST: replace them with your GST-inclusive selling price.',
                        'Add the Category, Brand and SKU (use the buttons below), then check the rows.',
                    ],
                });
            } else if (ext === 'xlsx' || ext === 'xls' || ext === 'csv') {
                const r = await readSpreadsheet(file);
                setRows(r.rows);
                const notes = [`${r.rows.length} rows read from sheet "${r.sheetName}".`];
                if (r.missingColumns.length) notes.push(`Columns not in the file: ${r.missingColumns.join(', ')}.`);
                if (r.unknownColumns.length) notes.push(`Columns ignored: ${r.unknownColumns.join(', ')}.`);
                setSource({ kind: 'sheet', name: file.name, notes });
            } else {
                throw new Error('Choose an .xlsx, .xls, .csv or .pdf file.');
            }
        } catch (e) {
            setNotice({ type: 'err', msg: e instanceof Error ? e.message : String(e) });
        } finally {
            setBusy(null);
        }
    };

    const setCell = (rowNumber: number, field: Field, value: string) =>
        setRows((rs) => rs.map((r) => (r.rowNumber === rowNumber ? { ...r, [field]: value } : r)));
    const removeRow = (rowNumber: number) => setRows((rs) => rs.filter((r) => r.rowNumber !== rowNumber));
    const addRow = () => {
        setRows((rs) => [...rs, { rowNumber: rs.reduce((n, r) => Math.max(n, r.rowNumber), 0) + 1 }]);
        if (!source) setSource({ kind: 'manual', name: 'Typed in', notes: [] });
    };
    const fillEmpty = (field: Field, value: string) => {
        if (!value) return;
        setRows((rs) => rs.map((r) => (r[field]?.trim() ? r : { ...r, [field]: value })));
    };
    const fillSkus = () => {
        const taken = new Set(rows.map((r) => r.sku?.trim().toUpperCase()).filter(Boolean) as string[]);
        setRows((rs) => rs.map((r, i) => (r.sku?.trim() ? r : { ...r, sku: suggestSku(r.title ?? '', i + 1, taken) })));
    };

    const check = async () => {
        setNotice(null);
        setBusy('Checking rows…');
        try {
            const p = await validateProductImport(request, token);
            setPlan(p);
            setCheckedFor(fingerprint);
            setPage(0);
        } catch (e) {
            setNotice({ type: 'err', msg: e instanceof Error ? e.message : String(e) });
        } finally {
            setBusy(null);
        }
    };

    const commit = async () => {
        setNotice(null);
        setBusy('Importing…');
        try {
            const r = await commitProductImport(request, token);
            setResult(r);
            const done = new Set(r.rows.filter((x) => x.status === 'OK').map((x) => x.rowNumber));
            // Keep only the rows that still need fixing.
            setRows((rs) => rs.filter((x) => !done.has(x.rowNumber)));
            setPlan({ ...r, rows: r.rows.filter((x) => x.status === 'ERROR') });
            setCheckedFor(null);
            setPage(0);
            setNotice({
                type: 'ok',
                msg: `Imported ${r.summary.products} product${r.summary.products === 1 ? '' : 's'} (${r.summary.active} active, ${r.summary.drafts} draft) with ${r.summary.skus ?? 0} SKUs and ${r.summary.units} units.${r.summary.errorRows ? ` ${r.summary.errorRows} rows were skipped; they are listed below to fix.` : ''}`,
            });
        } catch (e) {
            setNotice({ type: 'err', msg: e instanceof Error ? e.message : String(e) });
        } finally {
            setBusy(null);
        }
    };

    const reset = () => {
        setRows([]);
        setSource(null);
        setPlan(null);
        setResult(null);
        setNotice(null);
    };

    return (
        <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                    <Link href="/products" className="inline-flex items-center gap-1 text-xs font-semibold text-brand-muted hover:text-brand-ink">
                        <ArrowLeft className="h-3.5 w-3.5" /> Products
                    </Link>
                    <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-brand-ink">Bulk import products</h1>
                    <p className="mt-1 text-sm text-brand-muted">
                        Upload a spreadsheet, or read rows from a supplier invoice or price list (PDF). Rows are checked before anything is saved; a bad row never blocks the good ones.
                    </p>
                </div>
            </div>

            <Notice notice={notice} />

            <Card className="grid gap-5 p-6 md:grid-cols-3">
                <div className="space-y-2">
                    <h2 className="text-sm font-bold text-brand-ink">1. Template</h2>
                    <p className="text-xs text-brand-muted">The columns are Product Title, Category, Brand, SKU, Selling Price (GST-inclusive), MRP, Stock Quantity, HSN/SAC Code, GST Slab, Description and Attributes.</p>
                    <div className="flex flex-wrap gap-2">
                        <Button size="sm" variant="outline" onClick={() => downloadTemplate('xlsx', categoryNames)}>
                            <Download className="h-4 w-4" /> Excel template
                        </Button>
                        <Button size="sm" variant="outline" onClick={() => downloadTemplate('csv', categoryNames)}>
                            <Download className="h-4 w-4" /> CSV template
                        </Button>
                    </div>
                </div>
                <div className="space-y-2">
                    <h2 className="text-sm font-bold text-brand-ink">2. File</h2>
                    <label className="flex cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed border-brand-border p-4 text-center hover:bg-brand-subtle">
                        <UploadCloud className="h-6 w-6 text-brand-muted" aria-hidden />
                        <span className="text-sm font-semibold text-brand-ink">Choose .xlsx, .xls, .csv or .pdf</span>
                        <span className="text-xs text-brand-muted">Read in your browser; up to 2,000 rows</span>
                        <input
                            type="file"
                            accept=".xlsx,.xls,.csv,.pdf,application/pdf,text/csv,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                            className="sr-only"
                            onChange={(e) => {
                                const f = e.target.files?.[0];
                                if (f) load(f);
                                e.target.value = '';
                            }}
                        />
                    </label>
                    <button type="button" onClick={addRow} className="text-xs font-semibold text-brand-primary hover:underline">
                        or type rows in
                    </button>
                </div>
                <div className="space-y-3">
                    <h2 className="text-sm font-bold text-brand-ink">3. Options</h2>
                    <label className="block text-xs font-semibold text-brand-muted">
                        Stock Quantity goes into
                        <select value={warehouseId} onChange={(e) => setWarehouseId(e.target.value)} className="mt-1 h-10 w-full rounded-lg border border-brand-border bg-white px-3 text-sm text-brand-ink">
                            <option value="">No warehouse (rows with stock are rejected)</option>
                            {warehouses.map((w) => (
                                <option key={w.id} value={w.id}>
                                    {w.code} · {w.name}
                                </option>
                            ))}
                        </select>
                    </label>
                    <label className="flex items-start gap-2 text-xs text-brand-ink">
                        <input type="checkbox" className="mt-0.5" checked={publishComplete} onChange={(e) => setPublishComplete(e.target.checked)} />
                        <span>Make complete products active at once. Incomplete ones are always saved as drafts. Imported products have no photos yet.</span>
                    </label>
                </div>
            </Card>

            {busy && <p className="text-sm font-medium text-brand-muted" role="status">{busy}</p>}

            {result?.created && result.created.length > 0 && (
                <Card className="p-5">
                    <h2 className="mb-2 flex items-center gap-2 text-sm font-bold text-brand-ink">
                        <CheckCircle2 className="h-4 w-4 text-emerald-600" /> Imported
                    </h2>
                    <ul className="grid gap-1 text-sm md:grid-cols-2">
                        {result.created.map((c) => (
                            <li key={c.productId} className="flex items-center gap-2">
                                <Badge variant={c.status === 'ACTIVE' ? 'trust' : 'warning'}>{c.status === 'ACTIVE' ? 'Active' : 'Draft'}</Badge>
                                <Link href={`/products/${c.productId}/edit`} className="truncate text-brand-primary hover:underline">
                                    {c.title}
                                </Link>
                                <span className="text-xs text-brand-muted">
                                    {c.skus.length} SKU{c.skus.length === 1 ? '' : 's'}
                                    {c.units ? ` · ${c.units} units` : ''}
                                </span>
                            </li>
                        ))}
                    </ul>
                    <p className="mt-2 text-xs text-brand-muted">Add photos and check the shipping size and weight (set to 500 g, 20 × 15 × 5 cm) in each product&apos;s editor.</p>
                </Card>
            )}

            {rows.length > 0 && (
                <Card className="space-y-4 p-5">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                            <h2 className="flex items-center gap-2 text-sm font-bold text-brand-ink">
                                {source?.kind === 'pdf' ? <FileText className="h-4 w-4" /> : <FileSpreadsheet className="h-4 w-4" />}
                                {source?.kind === 'pdf' ? 'Review rows read from the PDF' : 'Rows to import'} · {source?.name}
                            </h2>
                            {source?.notes.map((n) => (
                                <p key={n} className={`text-xs ${n.startsWith('Check every row') ? 'font-semibold text-amber-800' : 'text-brand-muted'}`}>
                                    {n}
                                </p>
                            ))}
                        </div>
                        <Button size="sm" variant="ghost" onClick={reset}>
                            Clear
                        </Button>
                    </div>

                    <div className="flex flex-wrap items-end gap-2 rounded-lg bg-brand-subtle p-3 text-xs">
                        <span className="font-semibold text-brand-ink">Fill empty cells:</span>
                        <select aria-label="Category for rows without one" className="h-9 rounded-lg border border-brand-border bg-white px-2" value="" onChange={(e) => fillEmpty('category', e.target.value)}>
                            <option value="">Category…</option>
                            {categoryNames.map((c) => (
                                <option key={c}>{c}</option>
                            ))}
                        </select>
                        <BrandFill onFill={(v) => fillEmpty('brand', v)} />
                        <select aria-label="GST slab for rows without one" className="h-9 rounded-lg border border-brand-border bg-white px-2" value="" onChange={(e) => fillEmpty('gstSlab', e.target.value)}>
                            <option value="">GST slab…</option>
                            {['0%', '5%', '12%', '18%', '28%'].map((s) => (
                                <option key={s}>{s}</option>
                            ))}
                        </select>
                        <Button size="sm" variant="outline" onClick={fillSkus}>
                            Suggest missing SKUs
                        </Button>
                        <Button size="sm" variant="outline" onClick={addRow}>
                            <Plus className="h-4 w-4" /> Row
                        </Button>
                    </div>

                    {plan && (
                        <div className="flex flex-wrap items-center gap-3 text-sm">
                            <Badge variant="trust">{plan.summary.validRows} rows OK</Badge>
                            {plan.summary.errorRows > 0 && <Badge variant="warning">{plan.summary.errorRows} rows with errors (skipped)</Badge>}
                            <span className="text-brand-muted">
                                → {plan.summary.products} products: {plan.summary.active} active, {plan.summary.drafts} draft · {plan.summary.units} units
                                {plan.warehouse ? ` into ${plan.warehouse.code}` : ''}
                            </span>
                            <label className="ml-auto flex items-center gap-1 text-xs">
                                <input type="checkbox" checked={onlyProblems} onChange={(e) => { setOnlyProblems(e.target.checked); setPage(0); }} /> Only rows with errors or warnings
                            </label>
                        </div>
                    )}

                    <div className="overflow-x-auto">
                        <table className="w-full min-w-[1400px] text-left text-xs">
                            <thead className="text-brand-muted">
                                <tr>
                                    <th className="py-1 pr-2">Row</th>
                                    {FIELDS.map((f) => (
                                        <th key={f} className="pr-1 font-semibold">
                                            {SHORT[f]}
                                        </th>
                                    ))}
                                    <th />
                                </tr>
                            </thead>
                            <tbody>
                                {shown.map((r) => {
                                    const res = byRow.get(r.rowNumber);
                                    const bad = (res?.errors.length ?? 0) > 0;
                                    return (
                                        <React.Fragment key={r.rowNumber}>
                                            <tr className={`border-t border-brand-border align-top ${bad ? 'bg-red-50' : ''}`}>
                                                <td className="py-1 pr-2 font-mono text-brand-muted">
                                                    {r.rowNumber}
                                                    {res && !bad && <CheckCircle2 className="ml-1 inline h-3.5 w-3.5 text-emerald-600" aria-label="OK" />}
                                                </td>
                                                {FIELDS.map((f) => (
                                                    <td key={f} className="py-1 pr-1">
                                                        {f === 'description' ? (
                                                            <textarea
                                                                aria-label={`${SHORT[f]}, row ${r.rowNumber}`}
                                                                rows={1}
                                                                value={r[f] ?? ''}
                                                                onChange={(e) => setCell(r.rowNumber, f, e.target.value)}
                                                                className={`${WIDTH[f] ?? 'w-20'} rounded border border-brand-border px-1.5 py-1`}
                                                            />
                                                        ) : (
                                                            <input
                                                                aria-label={`${SHORT[f]}, row ${r.rowNumber}`}
                                                                value={r[f] ?? ''}
                                                                onChange={(e) => setCell(r.rowNumber, f, e.target.value)}
                                                                list={f === 'category' ? 'import-categories' : f === 'gstSlab' ? 'import-slabs' : undefined}
                                                                className={`${WIDTH[f] ?? 'w-20'} h-7 rounded border border-brand-border px-1.5 ${f === 'sku' || f === 'hsnCode' ? 'font-mono' : ''}`}
                                                            />
                                                        )}
                                                    </td>
                                                ))}
                                                <td className="py-1">
                                                    <button type="button" onClick={() => removeRow(r.rowNumber)} aria-label={`Remove row ${r.rowNumber}`} className="rounded p-1 text-brand-muted hover:bg-brand-subtle hover:text-red-600">
                                                        <Trash2 className="h-3.5 w-3.5" />
                                                    </button>
                                                </td>
                                            </tr>
                                            {res && (res.errors.length > 0 || res.warnings.length > 0) && (
                                                <tr className={bad ? 'bg-red-50' : ''}>
                                                    <td />
                                                    <td colSpan={FIELDS.length + 1} className="pb-2">
                                                        {res.errors.map((e) => (
                                                            <p key={e} className="flex items-start gap-1 text-red-700">
                                                                <TriangleAlert className="mt-0.5 h-3 w-3 shrink-0" /> {e}
                                                            </p>
                                                        ))}
                                                        {res.warnings.map((w) => (
                                                            <p key={w} className="text-amber-800">{w}</p>
                                                        ))}
                                                    </td>
                                                </tr>
                                            )}
                                        </React.Fragment>
                                    );
                                })}
                            </tbody>
                        </table>
                        <datalist id="import-categories">
                            {categories.flatMap((c) => [c.name, ...(c.subcategories ?? []).map((s) => `${c.name} > ${s.name}`)]).map((n) => (
                                <option key={n} value={n} />
                            ))}
                        </datalist>
                        <datalist id="import-slabs">
                            {['0%', '5%', '12%', '18%', '28%'].map((s) => (
                                <option key={s} value={s} />
                            ))}
                        </datalist>
                    </div>

                    {pages > 1 && (
                        <div className="flex items-center gap-2 text-xs">
                            <Button size="sm" variant="outline" disabled={page === 0} onClick={() => setPage(page - 1)}>
                                Previous
                            </Button>
                            <span>
                                Page {page + 1} of {pages} ({visible.length} rows)
                            </span>
                            <Button size="sm" variant="outline" disabled={page >= pages - 1} onClick={() => setPage(page + 1)}>
                                Next
                            </Button>
                        </div>
                    )}

                    <div className="flex flex-wrap items-center gap-3 border-t border-brand-border pt-4">
                        <Button variant="outline" onClick={check} disabled={Boolean(busy) || rows.length > 2000}>
                            Check {rows.length} row{rows.length === 1 ? '' : 's'}
                        </Button>
                        <Button onClick={commit} disabled={Boolean(busy) || !upToDate || plan!.summary.validRows === 0}>
                            Import {upToDate ? plan!.summary.validRows : ''} valid row{upToDate && plan!.summary.validRows === 1 ? '' : 's'}
                        </Button>
                        <span className="text-xs text-brand-muted">
                            {rows.length > 2000
                                ? 'At most 2,000 rows per import: split the file.'
                                : upToDate
                                  ? 'Rows with errors stay here to fix; they are not imported.'
                                  : 'Check the rows again after any change before importing.'}
                        </span>
                    </div>
                </Card>
            )}
        </div>
    );
}

function BrandFill({ onFill }: { onFill: (v: string) => void }) {
    const [v, setV] = useState('');
    return (
        <span className="flex items-center gap-1">
            <input aria-label="Brand for rows without one" placeholder="Brand…" value={v} onChange={(e) => setV(e.target.value)} className="h-9 w-32 rounded-lg border border-brand-border bg-white px-2" />
            <Button size="sm" variant="outline" disabled={!v.trim()} onClick={() => onFill(v.trim())}>
                Fill
            </Button>
        </span>
    );
}
