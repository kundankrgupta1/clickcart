'use client';

import { Button } from '@/components/ui/button';
import { Badge, Card, Skeleton } from '@/components/ui/primitives';
import { useAdminAuth } from '@/context/AuthContext';
import {
    fetchAdminAnalytics,
    fetchLowStockAlerts,
} from '@/lib/api-client';
import { formatMoney } from '@/lib/currency';
import { AnalyticsOverview, LowStockAlert } from '@/lib/types';
import {
    AlertTriangle,
    ArrowUpRight,
    DollarSign,
    Package,
    ShoppingCart,
    TrendingUp,
    Users,
} from 'lucide-react';
import Link from 'next/link';
import { VerticalsOnboarding } from '@/components/VerticalsOnboarding';
import { useEffect, useState } from 'react';

export default function AdminOverviewPage() {
    const { token } = useAdminAuth();

    const [overview, setOverview] = useState<AnalyticsOverview | null>(null);
    const [alerts, setAlerts] = useState<LowStockAlert[]>([]);
    const [loading, setLoading] = useState(true);
    const [hoveredDay, setHoveredDay] = useState<number | null>(null);

    const [errorMsg, setErrorMsg] = useState<string | null>(null);

    const load = async () => {
        setLoading(true);
        try {
            const [ov, low] = await Promise.all([
                fetchAdminAnalytics(token),
                fetchLowStockAlerts(token),
            ]);
            setOverview(ov);
            setAlerts(low);
            setErrorMsg(null);
        } catch (err) {
            setErrorMsg(err instanceof Error ? err.message : 'Unable to connect to NestJS API (:4000)');
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        load();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [token]);

    if (loading) {
        return (
            <div className="space-y-6">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                    {Array.from({ length: 4 }).map((_, i) => (
                        <Skeleton key={i} className="h-28 rounded-2xl" />
                    ))}
                </div>
                <Skeleton className="h-72 rounded-2xl" />
            </div>
        );
    }

    if (!overview) {
        return (
            <Card className="p-8 text-center">
                <h1 className="text-lg font-bold text-brand-ink">Backend API Unavailable</h1>
                <p className="mt-1 text-sm text-brand-muted">
                    {errorMsg || 'Connect PostgreSQL and start apps/api on port 4000 to view live analytics.'}
                </p>
            </Card>
        );
    }

    const maxDailyRev = Math.max(...overview.revenueSeries.map((d) => d.revenueCents), 1);
    const maxCatRev = Math.max(...overview.categoryPerformance.map((c) => c.revenueCents), 1);

    return (
        <div className="space-y-6">
            <VerticalsOnboarding />
            <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-extrabold tracking-tight text-brand-ink">
                        Sales &amp; Operations Overview
                    </h1>
                </div>
                <div className="flex gap-2.5">
                    <Link href="/products/new">
                        <Button size="sm">+ Add Product</Button>
                    </Link>
                    <Link href="/reports">
                        <Button size="sm" variant="outline">
                            Export CSV / PDF
                        </Button>
                    </Link>
                </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <Card className="p-5">
                    <div className="flex items-center justify-between text-brand-muted">
                        <span className="text-xs font-semibold uppercase tracking-wider">Total Revenue</span>
                        <DollarSign className="h-4 w-4 text-brand-primary" aria-hidden="true" />
                    </div>
                    <p className="tabular-nums mt-2 text-2xl font-extrabold text-brand-ink">
                        {formatMoney(overview.kpis.totalRevenueCents)}
                    </p>
                    <p className="mt-1 text-xs font-medium text-emerald-700">+14.2% vs prior 7 days</p>
                </Card>

                <Card className="p-5">
                    <div className="flex items-center justify-between text-brand-muted">
                        <span className="text-xs font-semibold uppercase tracking-wider">Total Orders</span>
                        <ShoppingCart className="h-4 w-4 text-brand-primary" aria-hidden="true" />
                    </div>
                    <p className="tabular-nums mt-2 text-2xl font-extrabold text-brand-ink">
                        {overview.kpis.totalOrders}
                    </p>
                    <p className="mt-1 text-xs text-brand-muted">Across 8 departments</p>
                </Card>

                <Card className="p-5">
                    <div className="flex items-center justify-between text-brand-muted">
                        <span className="text-xs font-semibold uppercase tracking-wider">Avg. Order Value</span>
                        <TrendingUp className="h-4 w-4 text-brand-trust" aria-hidden="true" />
                    </div>
                    <p className="tabular-nums mt-2 text-2xl font-extrabold text-brand-ink">
                        {formatMoney(overview.kpis.averageOrderValueCents)}
                    </p>
                    <p className="mt-1 text-xs text-brand-muted">Multi-item basket healthy</p>
                </Card>

                <Card className="p-5">
                    <div className="flex items-center justify-between text-brand-muted">
                        <span className="text-xs font-semibold uppercase tracking-wider">Active Customers</span>
                        <Users className="h-4 w-4 text-brand-primary" aria-hidden="true" />
                    </div>
                    <p className="tabular-nums mt-2 text-2xl font-extrabold text-brand-ink">
                        {overview.kpis.activeCustomers.toLocaleString()}
                    </p>
                    <p className="mt-1 text-xs text-brand-muted">Verified accounts</p>
                </Card>
            </div>

            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                <Card className="p-6 lg:col-span-7">
                    <div className="flex items-center justify-between">
                        <div>
                            <h2 className="text-base font-bold text-brand-ink">Daily Revenue Trend</h2>
                            <p className="text-xs text-brand-muted">Hover or focus bars for daily breakdown</p>
                        </div>
                        {hoveredDay !== null && overview.revenueSeries[hoveredDay] && (
                            <Badge variant="accent">
                                {overview.revenueSeries[hoveredDay].date}:{' '}
                                {formatMoney(overview.revenueSeries[hoveredDay].revenueCents)} (
                                {overview.revenueSeries[hoveredDay].orders} orders)
                            </Badge>
                        )}
                    </div>

                    <div className="mt-6 flex h-52 items-end gap-3 border-b border-brand-border pb-2">
                        {overview.revenueSeries.map((point, idx) => {
                            const heightPct = Math.max(10, Math.round((point.revenueCents / maxDailyRev) * 100));
                            return (
                                <button
                                    key={point.date}
                                    type="button"
                                    onMouseEnter={() => setHoveredDay(idx)}
                                    onFocus={() => setHoveredDay(idx)}
                                    onMouseLeave={() => setHoveredDay(null)}
                                    aria-label={`${point.date}: ${formatMoney(point.revenueCents)} across ${point.orders} orders`}
                                    className="group flex flex-1 flex-col items-center justify-end h-full focus:outline-none"
                                >
                                    <div
                                        style={{ height: `${heightPct}%` }}
                                        className={`w-full max-w-[44px] rounded-t-lg transition-colors ${hoveredDay === idx
                                                ? 'bg-brand-primary'
                                                : 'bg-blue-200 group-hover:bg-brand-primary'
                                            }`}
                                    />
                                    <span className="mt-2 text-[10px] font-medium text-brand-muted">
                                        {point.date.slice(5)}
                                    </span>
                                </button>
                            );
                        })}
                    </div>
                </Card>

                <Card className="p-6 lg:col-span-5">
                    <h2 className="text-base font-bold text-brand-ink">Category Revenue Mix</h2>
                    <p className="text-xs text-brand-muted">Top performing verticals</p>
                    <div className="mt-5 space-y-3">
                        {overview.categoryPerformance.slice(0, 6).map((cat) => {
                            const pct = Math.max(6, Math.round((cat.revenueCents / maxCatRev) * 100));
                            return (
                                <div key={cat.category}>
                                    <div className="flex justify-between text-xs font-semibold text-brand-ink">
                                        <span>{cat.category}</span>
                                        <span className="tabular-nums">{formatMoney(cat.revenueCents)}</span>
                                    </div>
                                    <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                                        <div
                                            style={{ width: `${pct}%` }}
                                            className="h-full rounded-full bg-brand-primary"
                                        />
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                </Card>
            </div>

            <Card className="overflow-hidden border-amber-200">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-amber-200 bg-amber-50/70 px-6 py-4">
                    <div className="flex items-center gap-2.5">
                        <AlertTriangle className="h-5 w-5 text-amber-600" aria-hidden="true" />
                        <div>
                            <h2 className="text-base font-bold text-brand-ink">
                                Restock Needed ({alerts.length} SKUs below threshold)
                            </h2>
                            <p className="text-xs text-amber-900/80">
                                Automated alerts triggered when available stock falls at or below configured SKU thresholds.
                            </p>
                        </div>
                    </div>
                    <Link
                        href="/products"
                        className="inline-flex items-center gap-1 text-xs font-semibold text-brand-primary hover:underline"
                    >
                        Manage All Inventory <ArrowUpRight className="h-3.5 w-3.5" />
                    </Link>
                </div>

                {alerts.length === 0 ? (
                    <div className="p-8 text-center text-sm text-brand-muted">
                        All active SKUs are comfortably above their low-stock thresholds.
                    </div>
                ) : (
                    <div className="overflow-x-auto">
                        <table className="w-full text-left text-sm">
                            <caption className="visually-hidden">Low stock SKUs needing restock</caption>
                            <thead className="border-b border-brand-border bg-slate-50 text-xs uppercase text-brand-muted">
                                <tr>
                                    <th scope="col" className="px-6 py-3">Product / SKU</th>
                                    <th scope="col" className="px-6 py-3">Category</th>
                                    <th scope="col" className="px-6 py-3">Variant</th>
                                    <th scope="col" className="px-6 py-3">Available / Threshold</th>
                                    <th scope="col" className="px-6 py-3 text-right">Stock by warehouse</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                                {alerts.map((alert) => (
                                    <tr key={alert.variantId} className="hover:bg-slate-50/70">
                                        <td className="px-6 py-3.5">
                                            <p className="font-semibold text-brand-ink">{alert.product.title}</p>
                                            <p className="font-mono text-xs text-brand-muted">{alert.sku}</p>
                                        </td>
                                        <td className="px-6 py-3.5 text-xs font-medium text-brand-muted">
                                            {alert.product.categoryName}
                                        </td>
                                        <td className="px-6 py-3.5 text-xs text-brand-ink">
                                            {Object.entries(alert.attributes)
                                                .map(([k, v]) => `${k}: ${v}`)
                                                .join(', ')}
                                        </td>
                                        <td className="px-6 py-3.5">
                                            <Badge variant={alert.severity === 'OUT_OF_STOCK' ? 'danger' : 'warning'}>
                                                <Package className="h-3 w-3" aria-hidden="true" />
                                                {alert.availableQuantity} / {alert.lowStockThreshold} min
                                            </Badge>
                                        </td>
                                        <td className="px-6 py-3.5 text-right">
                                            <Link
                                                href={`/warehouse-stock?q=${encodeURIComponent(alert.sku)}`}
                                                className="text-xs font-semibold text-brand-primary hover:underline"
                                                title="Restocking is done by each warehouse's team in the WMS"
                                            >
                                                View stock
                                            </Link>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </Card>
        </div>
    );
}
