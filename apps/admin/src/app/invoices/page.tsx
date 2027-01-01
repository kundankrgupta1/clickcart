'use client';

import { Notice } from '@/components/transfers/shared';
import { Button } from '@/components/ui/button';
import { Badge, Card } from '@/components/ui/primitives';
import { useAdminAuth } from '@/context/AuthContext';
import {
    CreditNoteSummary,
    fetchCreditNoteEInvoiceJson,
    fetchCreditNotes,
    fetchEInvoiceJson,
    fetchInvoices,
    InvoiceListQuery,
    InvoiceListResult,
    InvoiceSummary,
    IrnStatus,
    openAdminPdf,
    recordCreditNoteIrn,
    recordInvoiceIrn,
} from '@/lib/api-client';
import { formatMoney } from '@/lib/currency';
import { Download, FileText, Info, RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';

const IRN_LABEL: Record<IrnStatus, string> = {
    NOT_APPLICABLE: 'Not needed',
    PENDING: 'IRN pending',
    REGISTERED: 'IRN registered',
    CANCELLED: 'IRN cancelled',
};
const IRN_VARIANT: Record<IrnStatus, 'trust' | 'neutral' | 'warning' | 'danger'> = {
    NOT_APPLICABLE: 'neutral',
    PENDING: 'warning',
    REGISTERED: 'trust',
    CANCELLED: 'danger',
};

const day = (iso: string) => new Date(iso).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium' });
const input = 'h-9 rounded-lg border border-brand-border bg-white px-2 text-sm';

function downloadJson(data: unknown, name: string) {
    const blob = new Blob([JSON.stringify([data], null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

/** FR-INVC-001 / FR-RET-001: GST tax invoices (one per parcel, issued at dispatch) and credit notes. */
export default function InvoicesPage() {
    const [tab, setTab] = useState<'invoices' | 'credit'>('invoices');
    return (
        <div className="space-y-6">
            <div>
                <h1 className="text-2xl font-extrabold tracking-tight text-brand-ink">Invoices (GST)</h1>
                <p className="mt-1 text-sm text-brand-muted">
                    One tax invoice per parcel, issued automatically when the parcel is dispatched from a GST-registered warehouse. An issued
                    invoice is never edited: returned goods are reversed by a credit note against it, issued when the return is checked.
                </p>
            </div>
            <div className="flex gap-2" role="tablist">
                {(
                    [
                        ['invoices', 'Tax invoices'],
                        ['credit', 'Credit notes'],
                    ] as const
                ).map(([k, label]) => (
                    <Button key={k} size="sm" role="tab" aria-selected={tab === k} variant={tab === k ? 'primary' : 'outline'} onClick={() => setTab(k)}>
                        {label}
                    </Button>
                ))}
            </div>
            {tab === 'invoices' ? <InvoicesTab /> : <CreditNotesTab />}
        </div>
    );
}

function InvoicesTab() {
    const { token } = useAdminAuth();
    const [query, setQuery] = useState<InvoiceListQuery>({});
    const [draft, setDraft] = useState<InvoiceListQuery>({});
    const [data, setData] = useState<InvoiceListResult | null>(null);
    const [loading, setLoading] = useState(false);
    const [notice, setNotice] = useState<{ type: 'ok' | 'err'; msg: string } | null>(null);
    const [irnFor, setIrnFor] = useState<InvoiceSummary | null>(null);

    const load = useCallback(async () => {
        setLoading(true);
        try {
            setData(await fetchInvoices(query, token));
        } catch (err) {
            setNotice({ type: 'err', msg: err instanceof Error ? err.message : String(err) });
        } finally {
            setLoading(false);
        }
    }, [query, token]);

    useEffect(() => {
        void load();
    }, [load]);

    const fail = (err: unknown) => setNotice({ type: 'err', msg: err instanceof Error ? err.message : String(err) });

    const pdf = (inv: InvoiceSummary, download: boolean) =>
        openAdminPdf(
            `/api/v1/admin/invoices/${inv.id}/pdf${download ? '?download=1' : ''}`,
            token,
            download ? `${inv.invoiceNumber.replace(/\//g, '-')}.pdf` : undefined,
        ).catch(fail);

    const eInvoice = async (inv: InvoiceSummary) => {
        try {
            const r = await fetchEInvoiceJson(inv.id, token);
            downloadJson(r.json, `einvoice-${inv.invoiceNumber.replace(/\//g, '-')}.json`);
            setNotice(
                r.problems.length
                    ? { type: 'err', msg: `JSON downloaded, but the IRP will likely reject it: ${r.problems.join(' ')}` }
                    : { type: 'ok', msg: `e-Invoice JSON for ${inv.invoiceNumber} downloaded. Upload it on the IRP portal, then enter the IRN here.` },
            );
        } catch (err) {
            fail(err);
        }
    };

    const totals = data?.totals;
    const pages = data ? Math.max(1, Math.ceil(data.total / data.limit)) : 1;

    return (
        <div className="space-y-6">
            <Notice notice={notice} />

            <Card className="p-4">
                <form
                    className="flex flex-wrap items-end gap-3 text-sm"
                    onSubmit={(e) => {
                        e.preventDefault();
                        setNotice(null);
                        setQuery({ ...draft, page: 1 });
                    }}
                >
                    <label className="flex flex-col gap-1">
                        <span className="text-[11px] font-semibold uppercase text-brand-muted">From</span>
                        <input type="date" className={input} value={draft.from ?? ''} onChange={(e) => setDraft({ ...draft, from: e.target.value || undefined })} />
                    </label>
                    <label className="flex flex-col gap-1">
                        <span className="text-[11px] font-semibold uppercase text-brand-muted">To</span>
                        <input type="date" className={input} value={draft.to ?? ''} onChange={(e) => setDraft({ ...draft, to: e.target.value || undefined })} />
                    </label>
                    <label className="flex min-w-[220px] flex-1 flex-col gap-1">
                        <span className="text-[11px] font-semibold uppercase text-brand-muted">Search</span>
                        <input
                            className={input}
                            placeholder="Invoice, order, AWB, buyer or GSTIN"
                            value={draft.q ?? ''}
                            onChange={(e) => setDraft({ ...draft, q: e.target.value || undefined })}
                        />
                    </label>
                    <label className="flex flex-col gap-1">
                        <span className="text-[11px] font-semibold uppercase text-brand-muted">Buyer</span>
                        <select className={input} value={draft.b2b ?? ''} onChange={(e) => setDraft({ ...draft, b2b: (e.target.value || undefined) as InvoiceListQuery['b2b'] })}>
                            <option value="">All</option>
                            <option value="true">Business (B2B)</option>
                            <option value="false">Consumer (B2C)</option>
                        </select>
                    </label>
                    <label className="flex flex-col gap-1">
                        <span className="text-[11px] font-semibold uppercase text-brand-muted">e-Invoice</span>
                        <select
                            className={input}
                            value={draft.irnStatus ?? ''}
                            onChange={(e) => setDraft({ ...draft, irnStatus: (e.target.value || undefined) as IrnStatus | undefined })}
                        >
                            <option value="">All</option>
                            {(Object.keys(IRN_LABEL) as IrnStatus[]).map((s) => (
                                <option key={s} value={s}>
                                    {IRN_LABEL[s]}
                                </option>
                            ))}
                        </select>
                    </label>
                    <label className="flex items-center gap-2 pb-2">
                        <input type="checkbox" checked={draft.warnings === 'true'} onChange={(e) => setDraft({ ...draft, warnings: e.target.checked ? 'true' : undefined })} />
                        <span>With warnings only</span>
                    </label>
                    <Button type="submit" size="sm" disabled={loading}>
                        <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                        {loading ? 'Loading…' : 'Apply'}
                    </Button>
                </form>
            </Card>

            {totals && data && (
                <Card className="p-5">
                    <div className="grid grid-cols-2 gap-4 text-sm sm:grid-cols-6">
                        {[
                            ['Invoices', String(data.total)],
                            ['Taxable value', formatMoney(totals.taxableCents)],
                            ['CGST', formatMoney(totals.cgstCents)],
                            ['SGST / UTGST', formatMoney(totals.sgstCents)],
                            ['IGST', formatMoney(totals.igstCents)],
                            ['Invoice value', formatMoney(totals.totalCents)],
                        ].map(([k, v]) => (
                            <div key={k}>
                                <p className="text-[11px] font-semibold uppercase text-brand-muted">{k}</p>
                                <p className="text-lg font-bold tabular-nums text-brand-ink">{v}</p>
                            </div>
                        ))}
                    </div>
                </Card>
            )}

            <Card className="p-5">
                {!data || data.items.length === 0 ? (
                    <p className="text-sm text-brand-muted">{loading ? 'Loading…' : 'No invoices match. Invoices appear here once a parcel is dispatched.'}</p>
                ) : (
                    <div className="overflow-x-auto">
                        <table className="w-full text-left text-xs">
                            <thead className="text-[11px] uppercase text-brand-muted">
                                <tr>
                                    <th className="py-2 pr-3">Invoice</th>
                                    <th className="py-2 pr-3">Date</th>
                                    <th className="py-2 pr-3">Order</th>
                                    <th className="py-2 pr-3">Bill to</th>
                                    <th className="py-2 pr-3">Tax</th>
                                    <th className="py-2 pr-3 text-right">Value</th>
                                    <th className="py-2 pr-3">e-Invoice</th>
                                    <th className="py-2 pr-3"></th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-brand-border">
                                {data.items.map((inv) => (
                                    <tr key={inv.id} className="align-top">
                                        <td className="py-2 pr-3">
                                            <span className="font-mono font-bold text-brand-ink">{inv.invoiceNumber}</span>
                                            {inv.status === 'CANCELLED' && (
                                                <Badge variant="danger" className="ml-2">
                                                    Cancelled
                                                </Badge>
                                            )}
                                            {inv.warnings.length > 0 && (
                                                <ul className="mt-1 list-disc pl-4 text-[11px] text-amber-700">
                                                    {inv.warnings.map((w) => (
                                                        <li key={w}>{w}</li>
                                                    ))}
                                                </ul>
                                            )}
                                        </td>
                                        <td className="py-2 pr-3 whitespace-nowrap">{day(inv.invoiceDate)}</td>
                                        <td className="py-2 pr-3 font-mono">
                                            {inv.orderNumber}
                                            {inv.awbNumber && <div className="text-[11px] text-brand-muted">AWB {inv.awbNumber}</div>}
                                        </td>
                                        <td className="py-2 pr-3">
                                            {inv.billTo.name}
                                            {inv.isB2b && <div className="font-mono text-[11px] text-brand-muted">GSTIN {inv.billTo.gstin}</div>}
                                            <div className="text-[11px] text-brand-muted">
                                                {inv.billTo.state} ({inv.placeOfSupplyCode})
                                            </div>
                                        </td>
                                        <td className="py-2 pr-3 whitespace-nowrap">{inv.intraState ? 'CGST + SGST' : 'IGST'}</td>
                                        <td className="py-2 pr-3 text-right tabular-nums font-semibold">{formatMoney(inv.totalCents)}</td>
                                        <td className="py-2 pr-3">
                                            <Badge variant={IRN_VARIANT[inv.irnStatus]}>{IRN_LABEL[inv.irnStatus]}</Badge>
                                            {inv.irnAckNo && <div className="mt-1 font-mono text-[11px] text-brand-muted">Ack {inv.irnAckNo}</div>}
                                        </td>
                                        <td className="py-2 pr-3">
                                            <div className="flex flex-wrap justify-end gap-1.5">
                                                <Button size="sm" variant="outline" onClick={() => void pdf(inv, false)}>
                                                    <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                                                    View
                                                </Button>
                                                <Button size="sm" variant="outline" onClick={() => void pdf(inv, true)} aria-label={`Download ${inv.invoiceNumber}`}>
                                                    <Download className="h-3.5 w-3.5" aria-hidden="true" />
                                                </Button>
                                                {inv.irnStatus === 'PENDING' && (
                                                    <>
                                                        <Button size="sm" variant="outline" onClick={() => void eInvoice(inv)}>
                                                            e-Invoice JSON
                                                        </Button>
                                                        <Button size="sm" onClick={() => setIrnFor(inv)}>
                                                            Enter IRN
                                                        </Button>
                                                    </>
                                                )}
                                            </div>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                        {pages > 1 && (
                            <div className="mt-3 flex items-center justify-end gap-2 text-xs">
                                <Button size="sm" variant="outline" disabled={data.page <= 1} onClick={() => setQuery({ ...query, page: data.page - 1 })}>
                                    Previous
                                </Button>
                                <span>
                                    Page {data.page} of {pages}
                                </span>
                                <Button size="sm" variant="outline" disabled={data.page >= pages} onClick={() => setQuery({ ...query, page: data.page + 1 })}>
                                    Next
                                </Button>
                            </div>
                        )}
                    </div>
                )}
            </Card>

            {irnFor && (
                <IrnForm
                    documentNumber={irnFor.invoiceNumber}
                    save={(body) => recordInvoiceIrn(irnFor.id, body, token)}
                    onClose={() => setIrnFor(null)}
                    onSaved={() => {
                        setNotice({ type: 'ok', msg: `IRN recorded for ${irnFor.invoiceNumber}. The PDF now carries the IRN and signed QR code.` });
                        setIrnFor(null);
                        void load();
                    }}
                />
            )}

            <p className="flex items-start gap-2 rounded-lg bg-brand-subtle px-3 py-2 text-xs text-brand-muted">
                <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>
                    e-Invoicing here is manual: download the INV-01 JSON, upload it on the government IRP portal (einvoice1.gst.gov.in) yourself,
                    then paste the IRP&apos;s response back. This app does not connect to the IRP or any GSP, and the JSON has not yet been tested
                    against the live IRP. An IRN can be cancelled only on the IRP, within 24 hours.
                </span>
            </p>
        </div>
    );
}

type IrnBody = { response?: string; irn?: string; ackNo?: string; ackDate?: string; signedQrCode?: string };

function IrnForm({
    documentNumber,
    save: saveIrn,
    onClose,
    onSaved,
}: {
    documentNumber: string;
    save: (body: IrnBody) => Promise<unknown>;
    onClose: () => void;
    onSaved: () => void;
}) {
    const [mode, setMode] = useState<'paste' | 'fields'>('paste');
    const [response, setResponse] = useState('');
    const [f, setF] = useState({ irn: '', ackNo: '', ackDate: '', signedQrCode: '' });
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const save = async () => {
        setBusy(true);
        setError(null);
        try {
            const body = mode === 'paste' ? { response } : f;
            await saveIrn(body);
            onSaved();
        } catch (err) {
            setError(err instanceof Error ? err.message : String(err));
        } finally {
            setBusy(false);
        }
    };

    return (
        <Card className="space-y-3 p-5">
            <div className="flex items-center justify-between">
                <h2 className="text-base font-bold text-brand-ink">Enter IRN for {documentNumber}</h2>
                <Button size="sm" variant="outline" onClick={onClose}>
                    Close
                </Button>
            </div>
            <div className="flex gap-4 text-sm">
                <label className="flex items-center gap-1.5">
                    <input type="radio" checked={mode === 'paste'} onChange={() => setMode('paste')} /> Paste the IRP response (JSON)
                </label>
                <label className="flex items-center gap-1.5">
                    <input type="radio" checked={mode === 'fields'} onChange={() => setMode('fields')} /> Enter fields
                </label>
            </div>
            {mode === 'paste' ? (
                <textarea
                    className="h-40 w-full rounded-lg border border-brand-border bg-white p-2 font-mono text-xs"
                    placeholder='{"AckNo": ..., "AckDt": "...", "Irn": "...", "SignedQRCode": "..."}'
                    value={response}
                    onChange={(e) => setResponse(e.target.value)}
                />
            ) : (
                <div className="grid gap-2 text-sm sm:grid-cols-2">
                    {(
                        [
                            ['irn', 'IRN (64 characters)'],
                            ['ackNo', 'Acknowledgement number'],
                            ['ackDate', 'Acknowledgement date (YYYY-MM-DD HH:mm:ss)'],
                            ['signedQrCode', 'Signed QR code'],
                        ] as const
                    ).map(([k, label]) => (
                        <label key={k} className={`flex flex-col gap-1 ${k === 'signedQrCode' || k === 'irn' ? 'sm:col-span-2' : ''}`}>
                            <span className="text-[11px] font-semibold uppercase text-brand-muted">{label}</span>
                            <input className={`${input} font-mono`} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} />
                        </label>
                    ))}
                </div>
            )}
            {error && <p className="text-sm text-red-700">{error}</p>}
            <Button onClick={() => void save()} disabled={busy}>
                {busy ? 'Saving…' : 'Save IRN'}
            </Button>
        </Card>
    );
}

/** FR-RET-001: credit notes, issued against the invoice when a return for refund is checked. */
function CreditNotesTab() {
    const { token } = useAdminAuth();
    const [query, setQuery] = useState<{ from?: string; to?: string; q?: string; page?: number }>({});
    const [draft, setDraft] = useState<{ from?: string; to?: string; q?: string }>({});
    const [data, setData] = useState<Awaited<ReturnType<typeof fetchCreditNotes>> | null>(null);
    const [loading, setLoading] = useState(false);
    const [notice, setNotice] = useState<{ type: 'ok' | 'err'; msg: string } | null>(null);
    const [irnFor, setIrnFor] = useState<CreditNoteSummary | null>(null);
    const fail = (err: unknown) => setNotice({ type: 'err', msg: err instanceof Error ? err.message : String(err) });

    const load = useCallback(async () => {
        setLoading(true);
        try {
            setData(await fetchCreditNotes(query, token));
        } catch (err) {
            fail(err);
        } finally {
            setLoading(false);
        }
    }, [query, token]);
    useEffect(() => {
        void load();
    }, [load]);

    const pdf = (n: CreditNoteSummary, download: boolean) =>
        openAdminPdf(`/api/v1/admin/credit-notes/${n.id}/pdf${download ? '?download=1' : ''}`, token, download ? `${n.creditNoteNumber.replace(/\//g, '-')}.pdf` : undefined).catch(fail);
    const eInvoice = async (n: CreditNoteSummary) => {
        try {
            const r = await fetchCreditNoteEInvoiceJson(n.id, token);
            downloadJson(r.json, `einvoice-${n.creditNoteNumber.replace(/\//g, '-')}.json`);
            setNotice(
                r.problems.length
                    ? { type: 'err', msg: `JSON downloaded, but the IRP will likely reject it: ${r.problems.join(' ')}` }
                    : { type: 'ok', msg: `e-Invoice JSON (document type CRN) for ${n.creditNoteNumber} downloaded. Upload it on the IRP portal, then enter the IRN here.` },
            );
        } catch (err) {
            fail(err);
        }
    };
    const pages = data ? Math.max(1, Math.ceil(data.total / data.limit)) : 1;

    return (
        <div className="space-y-6">
            <Notice notice={notice} />
            <Card className="p-4">
                <form
                    className="flex flex-wrap items-end gap-3 text-sm"
                    onSubmit={(e) => {
                        e.preventDefault();
                        setNotice(null);
                        setQuery({ ...draft, page: 1 });
                    }}
                >
                    <label className="flex flex-col gap-1">
                        <span className="text-[11px] font-semibold uppercase text-brand-muted">From</span>
                        <input type="date" className={input} value={draft.from ?? ''} onChange={(e) => setDraft({ ...draft, from: e.target.value || undefined })} />
                    </label>
                    <label className="flex flex-col gap-1">
                        <span className="text-[11px] font-semibold uppercase text-brand-muted">To</span>
                        <input type="date" className={input} value={draft.to ?? ''} onChange={(e) => setDraft({ ...draft, to: e.target.value || undefined })} />
                    </label>
                    <label className="flex min-w-[220px] flex-1 flex-col gap-1">
                        <span className="text-[11px] font-semibold uppercase text-brand-muted">Search</span>
                        <input className={input} placeholder="Credit note, invoice, order or buyer" value={draft.q ?? ''} onChange={(e) => setDraft({ ...draft, q: e.target.value || undefined })} />
                    </label>
                    <Button type="submit" size="sm" disabled={loading}>
                        <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                        {loading ? 'Loading…' : 'Apply'}
                    </Button>
                </form>
            </Card>
            {data && (
                <Card className="p-5">
                    <div className="grid grid-cols-2 gap-4 text-sm sm:grid-cols-6">
                        {[
                            ['Credit notes', String(data.total)],
                            ['Taxable value', formatMoney(data.totals.taxableCents)],
                            ['CGST', formatMoney(data.totals.cgstCents)],
                            ['SGST / UTGST', formatMoney(data.totals.sgstCents)],
                            ['IGST', formatMoney(data.totals.igstCents)],
                            ['Value credited', formatMoney(data.totals.totalCents)],
                        ].map(([k, v]) => (
                            <div key={k}>
                                <p className="text-[11px] font-semibold uppercase text-brand-muted">{k}</p>
                                <p className="text-lg font-bold tabular-nums text-brand-ink">{v}</p>
                            </div>
                        ))}
                    </div>
                </Card>
            )}
            <Card className="p-5">
                {!data || data.items.length === 0 ? (
                    <p className="text-sm text-brand-muted">{loading ? 'Loading…' : 'No credit notes yet. One is issued when a return for refund is checked at the warehouse.'}</p>
                ) : (
                    <div className="overflow-x-auto">
                        <table className="w-full text-left text-xs">
                            <thead className="text-[11px] uppercase text-brand-muted">
                                <tr>
                                    <th className="py-2 pr-3">Credit note</th>
                                    <th className="py-2 pr-3">Date</th>
                                    <th className="py-2 pr-3">Against invoice</th>
                                    <th className="py-2 pr-3">Bill to</th>
                                    <th className="py-2 pr-3 text-right">Value</th>
                                    <th className="py-2 pr-3">e-Invoice</th>
                                    <th className="py-2 pr-3"></th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-brand-border">
                                {data.items.map((n) => (
                                    <tr key={n.id} className="align-top">
                                        <td className="py-2 pr-3">
                                            <span className="font-mono font-bold text-brand-ink">{n.creditNoteNumber}</span>
                                            {n.warnings.length > 0 && (
                                                <ul className="mt-1 list-disc pl-4 text-[11px] text-amber-700">
                                                    {n.warnings.map((w) => (
                                                        <li key={w}>{w}</li>
                                                    ))}
                                                </ul>
                                            )}
                                        </td>
                                        <td className="py-2 pr-3 whitespace-nowrap">{day(n.noteDate)}</td>
                                        <td className="py-2 pr-3 font-mono">
                                            {n.invoiceNumber}
                                            <div className="text-[11px] text-brand-muted">{n.orderNumber}</div>
                                        </td>
                                        <td className="py-2 pr-3">
                                            {n.billTo.name}
                                            {n.isB2b && <div className="font-mono text-[11px] text-brand-muted">GSTIN {n.billTo.gstin}</div>}
                                        </td>
                                        <td className="py-2 pr-3 text-right tabular-nums font-semibold">{formatMoney(n.totalCents)}</td>
                                        <td className="py-2 pr-3">
                                            <Badge variant={IRN_VARIANT[n.irnStatus]}>{IRN_LABEL[n.irnStatus]}</Badge>
                                        </td>
                                        <td className="py-2 pr-3">
                                            <div className="flex flex-wrap justify-end gap-1.5">
                                                <Button size="sm" variant="outline" onClick={() => void pdf(n, false)}>
                                                    <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                                                    View
                                                </Button>
                                                <Button size="sm" variant="outline" onClick={() => void pdf(n, true)} aria-label={`Download ${n.creditNoteNumber}`}>
                                                    <Download className="h-3.5 w-3.5" aria-hidden="true" />
                                                </Button>
                                                {n.irnStatus === 'PENDING' && (
                                                    <>
                                                        <Button size="sm" variant="outline" onClick={() => void eInvoice(n)}>
                                                            e-Invoice JSON
                                                        </Button>
                                                        <Button size="sm" onClick={() => setIrnFor(n)}>
                                                            Enter IRN
                                                        </Button>
                                                    </>
                                                )}
                                            </div>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                        {pages > 1 && (
                            <div className="mt-3 flex items-center justify-end gap-2 text-xs">
                                <Button size="sm" variant="outline" disabled={data.page <= 1} onClick={() => setQuery({ ...query, page: data.page - 1 })}>
                                    Previous
                                </Button>
                                <span>
                                    Page {data.page} of {pages}
                                </span>
                                <Button size="sm" variant="outline" disabled={data.page >= pages} onClick={() => setQuery({ ...query, page: data.page + 1 })}>
                                    Next
                                </Button>
                            </div>
                        )}
                    </div>
                )}
            </Card>
            {irnFor && (
                <IrnForm
                    documentNumber={irnFor.creditNoteNumber}
                    save={(body) => recordCreditNoteIrn(irnFor.id, body, token)}
                    onClose={() => setIrnFor(null)}
                    onSaved={() => {
                        setNotice({ type: 'ok', msg: `IRN recorded for ${irnFor.creditNoteNumber}.` });
                        setIrnFor(null);
                        void load();
                    }}
                />
            )}
        </div>
    );
}
