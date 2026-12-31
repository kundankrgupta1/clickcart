'use client';

import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/primitives';
import { useAdminAuth } from '@/context/AuthContext';
import { API_BASE_URL, fetchCategories, fetchSalesReport } from '@/lib/api-client';
import { formatMoney } from '@/lib/currency';
import { Category, SalesReportRow } from '@/lib/types';
import { Download, FileText } from 'lucide-react';
import { useEffect, useState } from 'react';

export default function AdminReportsPage() {
    const { token } = useAdminAuth();

    const [startDate, setStartDate] = useState('');
    const [endDate, setEndDate] = useState('');
    const [category, setCategory] = useState('ALL');
    const [categories, setCategories] = useState<Category[]>([]);
    const [rows, setRows] = useState<SalesReportRow[]>([]);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        fetchCategories().then(setCategories).catch(() => setCategories([]));
    }, []);

    useEffect(() => {
        fetchSalesReport({ startDate, endDate, category }, token)
            .then((data) => {
                setRows(data);
                setError(null);
            })
            .catch((err) => {
                setRows([]);
                setError(err instanceof Error ? err.message : 'Unable to load sales report');
            });
    }, [startDate, endDate, category, token]);

    const grossCents = rows.reduce((s, r) => s + r.lineTotalCents, 0);

    const downloadCsv = async () => {
        const sp = new URLSearchParams();
        if (startDate) sp.set('startDate', startDate);
        if (endDate) sp.set('endDate', endDate);
        if (category !== 'ALL') sp.set('category', category);

        if (token && !token.startsWith('preview-')) {
            try {
                const res = await fetch(
                    `${API_BASE_URL}/api/v1/admin/analytics/sales-report/export.csv?${sp.toString()}`,
                    { headers: { Authorization: `Bearer ${token}` } },
                );
                if (res.ok) {
                    triggerDownload(await res.blob(), 'sales-report.csv');
                    return;
                }
            } catch {
                // fallback below
            }
        }

        const header = ['Order #', 'Date', 'Customer', 'Category', 'Product', 'SKU', 'Qty', 'Total (INR)'];
        const csv = [
            header.join(','),
            ...rows.map((r) =>
                [
                    r.orderNumber,
                    r.date,
                    `"${r.customerName}"`,
                    `"${r.category}"`,
                    `"${r.productTitle}"`,
                    r.sku,
                    r.quantity,
                    (r.lineTotalCents / 100).toFixed(2),
                ].join(','),
            ),
        ].join('\r\n');
        triggerDownload(new Blob([csv], { type: 'text/csv;charset=utf-8;' }), 'sales-report.csv');
    };

    const downloadPdf = async () => {
        const sp = new URLSearchParams();
        if (startDate) sp.set('startDate', startDate);
        if (endDate) sp.set('endDate', endDate);
        if (category !== 'ALL') sp.set('category', category);

        if (token && !token.startsWith('preview-')) {
            try {
                const res = await fetch(
                    `${API_BASE_URL}/api/v1/admin/analytics/sales-report/export.pdf?${sp.toString()}`,
                    { headers: { Authorization: `Bearer ${token}` } },
                );
                if (res.ok) {
                    triggerDownload(await res.blob(), 'sales-report.pdf');
                    return;
                }
            } catch {
                // fallback below
            }
        }
        window.print();
    };

    return (
        <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-extrabold tracking-tight text-brand-ink">
                        Sales Reporting &amp; Exports
                    </h1>
                </div>
                <div className="flex gap-2.5">
                    <Button variant="outline" size="sm" onClick={downloadCsv}>
                        <Download className="h-4 w-4" />
                        Export CSV
                    </Button>
                    <Button size="sm" onClick={downloadPdf}>
                        <FileText className="h-4 w-4" />
                        Export PDF
                    </Button>
                </div>
            </div>

            <Card className="p-5">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                    <div>
                        <label htmlFor="rep-start" className="block text-xs font-semibold text-brand-muted">
                            Start Date
                        </label>
                        <input
                            id="rep-start"
                            type="date"
                            value={startDate}
                            onChange={(e) => setStartDate(e.target.value)}
                            className="mt-1 h-10 w-full rounded-lg border border-brand-border px-3 text-sm"
                        />
                    </div>
                    <div>
                        <label htmlFor="rep-end" className="block text-xs font-semibold text-brand-muted">
                            End Date
                        </label>
                        <input
                            id="rep-end"
                            type="date"
                            value={endDate}
                            onChange={(e) => setEndDate(e.target.value)}
                            className="mt-1 h-10 w-full rounded-lg border border-brand-border px-3 text-sm"
                        />
                    </div>
                    <div>
                        <label htmlFor="rep-cat" className="block text-xs font-semibold text-brand-muted">
                            Category
                        </label>
                        <select
                            id="rep-cat"
                            value={category}
                            onChange={(e) => setCategory(e.target.value)}
                            className="mt-1 h-10 w-full rounded-lg border border-brand-border bg-white px-3 text-sm"
                        >
                            <option value="ALL">All Categories</option>
                            {categories.map((c) => (
                                <option key={c.slug} value={c.name}>
                                    {c.name}
                                </option>
                            ))}
                        </select>
                    </div>
                </div>
            </Card>

            {error && (
                <div role="alert" className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs font-medium text-amber-900">
                    {error}
                </div>
            )}

            <Card className="overflow-hidden">
                <div className="flex items-center justify-between border-b border-brand-border bg-brand-subtle px-5 py-3.5 text-sm">
                    <span className="font-semibold text-brand-ink">{rows.length} line item(s)</span>
                    <span className="tabular-nums font-extrabold text-brand-primary">
                        Gross Total: {formatMoney(grossCents)}
                    </span>
                </div>
                <div className="overflow-x-auto">
                    <table className="w-full text-left text-sm">
                        <caption className="visually-hidden">Filtered sales report</caption>
                        <thead className="border-b border-brand-border bg-slate-50 text-xs uppercase text-brand-muted">
                            <tr>
                                <th className="px-5 py-3">Order #</th>
                                <th className="px-5 py-3">Date</th>
                                <th className="px-5 py-3">Category</th>
                                <th className="px-5 py-3">Product / SKU</th>
                                <th className="px-5 py-3 text-right">Qty</th>
                                <th className="px-5 py-3 text-right">Line Total</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                            {rows.map((r, idx) => (
                                <tr key={`${r.orderNumber}-${r.sku}-${idx}`}>
                                    <td className="px-5 py-3 font-mono text-xs font-bold text-brand-ink">
                                        {r.orderNumber}
                                    </td>
                                    <td className="tabular-nums px-5 py-3 text-xs text-brand-muted">{r.date}</td>
                                    <td className="px-5 py-3 text-xs font-medium text-brand-ink">{r.category}</td>
                                    <td className="px-5 py-3">
                                        <p className="font-semibold text-brand-ink">{r.productTitle}</p>
                                        <p className="font-mono text-[11px] text-brand-muted">{r.sku}</p>
                                    </td>
                                    <td className="tabular-nums px-5 py-3 text-right">{r.quantity}</td>
                                    <td className="tabular-nums px-5 py-3 text-right font-bold text-brand-ink">
                                        {formatMoney(r.lineTotalCents)}
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            </Card>
        </div>
    );
}

function triggerDownload(blob: Blob, filename: string) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
}
