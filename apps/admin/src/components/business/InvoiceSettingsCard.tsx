'use client';

import { Notice } from '@/components/transfers/shared';
import { Button } from '@/components/ui/button';
import { useAdminAuth } from '@/context/AuthContext';
import {
    fetchInvoiceSettings,
    fetchInvoiceSignatureUrl,
    InvoiceSettingsView,
    removeInvoiceSignature,
    updateInvoiceSettings,
    uploadInvoiceSignature,
} from '@/lib/api-client';
import { useCallback, useEffect, useRef, useState } from 'react';

const inputClass = 'h-10 w-full rounded-lg border border-brand-border bg-white px-3 text-sm disabled:bg-brand-subtle';

/** FR-INVC-001: what goes on every tax invoice: number series, footer, signature and e-invoicing. */
export function InvoiceSettingsCard() {
    const { token } = useAdminAuth();
    const [s, setS] = useState<InvoiceSettingsView | null>(null);
    const [form, setForm] = useState({ invoicePrefix: '', invoiceJurisdiction: '', invoiceFooter: '', eInvoicingEnabled: false });
    const [sigUrl, setSigUrl] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);
    const [notice, setNotice] = useState<{ type: 'ok' | 'err'; msg: string } | null>(null);
    const fileRef = useRef<HTMLInputElement>(null);

    const apply = useCallback(
        async (v: InvoiceSettingsView) => {
            setS(v);
            setForm({
                invoicePrefix: v.invoicePrefix,
                invoiceJurisdiction: v.invoiceJurisdiction ?? '',
                invoiceFooter: v.invoiceFooter ?? '',
                eInvoicingEnabled: v.eInvoicingEnabled,
            });
            const url = v.signature ? await fetchInvoiceSignatureUrl(token) : null;
            setSigUrl((old) => {
                if (old) URL.revokeObjectURL(old);
                return url;
            });
        },
        [token],
    );

    useEffect(() => {
        fetchInvoiceSettings(token)
            .then(apply)
            .catch((e) => setNotice({ type: 'err', msg: e instanceof Error ? e.message : String(e) }));
    }, [token, apply]);

    const run = async (fn: () => Promise<InvoiceSettingsView>, ok: string) => {
        setBusy(true);
        setNotice(null);
        try {
            await apply(await fn());
            setNotice({ type: 'ok', msg: ok });
        } catch (e) {
            setNotice({ type: 'err', msg: e instanceof Error ? e.message : String(e) });
        } finally {
            setBusy(false);
        }
    };

    if (!s) return <p className="text-sm text-brand-muted">{notice?.msg ?? 'Loading invoice settings…'}</p>;

    const missingContact = [!s.seller.contactEmail && 'email', !s.seller.contactPhone && 'phone', !s.seller.website && 'website'].filter(Boolean);

    return (
        <div className="space-y-5">
            <div>
                <h2 className="text-base font-bold text-brand-ink">Invoice settings</h2>
                <p className="mt-1 text-xs text-brand-muted">
                    Invoices print the trade name &ldquo;{s.seller.name ?? '—'}&rdquo;, the dispatching warehouse&apos;s GSTIN and address, and the
                    contact email, phone and website from Business details above.
                    {missingContact.length > 0 && ` Still missing: ${missingContact.join(', ')}.`} Use your business support contacts there, not a
                    personal email or phone, because they are printed on every invoice.
                </p>
            </div>

            <Notice notice={notice} />

            <div className="grid gap-4 sm:grid-cols-2">
                <label className="block text-sm">
                    <span className="font-semibold text-brand-ink">Invoice prefix</span>
                    <input
                        className={`${inputClass} mt-1 font-mono uppercase`}
                        maxLength={6}
                        disabled={s.prefixLocked}
                        value={form.invoicePrefix}
                        onChange={(e) => setForm({ ...form, invoicePrefix: e.target.value.toUpperCase() })}
                    />
                    <span className="mt-1 block text-xs text-brand-muted">
                        Next number: <span className="font-mono font-semibold text-brand-ink">{s.nextInvoiceNumber}</span>. Numbering restarts at 00001
                        every 1 April.
                        {s.prefixLocked && ' Locked: invoices were already issued this financial year.'}
                    </span>
                </label>
                <label className="block text-sm">
                    <span className="font-semibold text-brand-ink">Jurisdiction (city)</span>
                    <input
                        className={`${inputClass} mt-1`}
                        maxLength={80}
                        value={form.invoiceJurisdiction}
                        onChange={(e) => setForm({ ...form, invoiceJurisdiction: e.target.value })}
                    />
                    <span className="mt-1 block text-xs text-brand-muted">Printed as &ldquo;Subject to {form.invoiceJurisdiction || '…'} jurisdiction.&rdquo;</span>
                </label>
            </div>

            <label className="block text-sm">
                <span className="font-semibold text-brand-ink">Footer text (optional)</span>
                <textarea
                    className="mt-1 h-20 w-full rounded-lg border border-brand-border bg-white p-3 text-sm"
                    maxLength={600}
                    placeholder="Thank you for shopping with us. Returns and refunds are subject to our returns policy."
                    value={form.invoiceFooter}
                    onChange={(e) => setForm({ ...form, invoiceFooter: e.target.value })}
                />
                <span className="mt-1 block text-xs text-brand-muted">
                    One line per row. Left empty, the standard text above is used. The jurisdiction line and &ldquo;E. &amp; O.E.&rdquo; are always
                    added.
                </span>
            </label>

            <label className="flex items-start gap-2 rounded-lg border border-brand-border p-3 text-sm">
                <input
                    type="checkbox"
                    className="mt-1"
                    checked={form.eInvoicingEnabled}
                    onChange={(e) => setForm({ ...form, eInvoicingEnabled: e.target.checked })}
                />
                <span>
                    <span className="font-semibold text-brand-ink">e-Invoicing (IRN and QR code) for business buyers</span>
                    <span className="mt-1 block text-xs text-brand-muted">
                        Turn this on once your aggregate turnover crosses the e-invoicing limit (currently ₹5 crore in any year since 2017-18;
                        confirm with your CA). B2B invoices are then marked &ldquo;IRN pending&rdquo;. In Invoices you download the JSON, upload it on the
                        government IRP portal yourself, and paste the IRN back. This app does not connect to the IRP or a GSP. Consumer (B2C)
                        invoices never need an IRN.
                    </span>
                </span>
            </label>

            <Button
                disabled={busy}
                onClick={() =>
                    void run(
                        () =>
                            updateInvoiceSettings(
                                {
                                    ...(s.prefixLocked ? {} : { invoicePrefix: form.invoicePrefix }),
                                    invoiceJurisdiction: form.invoiceJurisdiction || null,
                                    invoiceFooter: form.invoiceFooter || null,
                                    eInvoicingEnabled: form.eInvoicingEnabled,
                                },
                                token,
                            ),
                        'Invoice settings saved. They apply to invoices issued from now on.',
                    )
                }
            >
                {busy ? 'Saving…' : 'Save invoice settings'}
            </Button>

            <div className="border-t border-brand-border pt-4">
                <h3 className="text-sm font-bold text-brand-ink">Authorised signature or stamp</h3>
                <p className="mt-1 text-xs text-brand-muted">
                    PNG or JPEG, up to 300 KB. A transparent PNG about 600 × 200 px prints best. It is kept private and used only on invoices.
                    Without one, invoices say &ldquo;Computer-generated invoice; no signature required.&rdquo;
                </p>
                <div className="mt-3 flex flex-wrap items-center gap-4">
                    <div className="flex h-20 w-60 items-center justify-center rounded-lg border border-dashed border-brand-border bg-white">
                        {sigUrl ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={sigUrl} alt="Current authorised signature" className="max-h-16 max-w-56 object-contain" />
                        ) : (
                            <span className="text-xs text-brand-muted">No signature uploaded</span>
                        )}
                    </div>
                    <input
                        ref={fileRef}
                        type="file"
                        accept="image/png,image/jpeg"
                        className="hidden"
                        onChange={(e) => {
                            const file = e.target.files?.[0];
                            e.target.value = '';
                            if (file) void run(() => uploadInvoiceSignature(file, token), 'Signature saved. It will print on invoices.');
                        }}
                    />
                    <Button variant="outline" size="sm" disabled={busy} onClick={() => fileRef.current?.click()}>
                        {sigUrl ? 'Replace' : 'Upload'}
                    </Button>
                    {sigUrl && (
                        <Button variant="outline" size="sm" disabled={busy} onClick={() => void run(() => removeInvoiceSignature(token), 'Signature removed.')}>
                            Remove
                        </Button>
                    )}
                </div>
            </div>
        </div>
    );
}
