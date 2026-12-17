'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import {
    Activity,
    ChevronLeft,
    ChevronRight,
    CreditCard,
    Gift,
    LogOut,
    MapPin,
    Package,
    RefreshCw,
    Shield,
    ShoppingBag,
    User,
} from 'lucide-react';
import {
    fetchBuyAgainSuggestions,
    fetchCustomerAddresses,
    fetchCustomerGiftCards,
    fetchCustomerPaymentMethods,
    fetchCustomerProfile,
    fetchMyOrders,
    fetchRecentActivities,
    updateCustomerProfile,
} from '@/lib/api-client';
import { useAuth } from '@/context/AuthContext';
import { useCart } from '@/context/CartContext';
import { useCurrency } from '@/context/CurrencyContext';
import {
    BuyAgainItem,
    CustomerProfileSummary,
    GiftCardWallet,
    Order,
    Product,
    RecentActivityItem,
    UserAddress,
    UserPaymentMethod,
} from '@/lib/types';
import { ProtectedRoute } from '@/components/auth/ProtectedRoute';
import { ProfileAddressesTab } from '@/components/profile/ProfileAddressesTab';
import {
    ProfileGiftCardsTab,
    ProfilePaymentsTab,
} from '@/components/profile/ProfilePaymentsAndGiftsTab';
import {
    CloseAccountSection,
    ProfileSecurityTab,
} from '@/components/profile/ProfileSecurityTab';
import { Badge, Card, Skeleton } from '@/components/ui/primitives';
import { Button } from '@/components/ui/button';

type TabKey =
    | 'overview'
    | 'orders'
    | 'buy-again'
    | 'addresses'
    | 'payments'
    | 'gift-cards'
    | 'security';

function RecentActivityCard({ product }: { product: Product }) {
    const primaryImage =
        product.images?.find((img) => img.isPrimary)?.url ||
        product.images?.[0]?.url ||
        '/products/placeholder-studio.svg';

    return (
        <Link
            href={`/products/${product.slug}`}
            className="group flex h-full w-[200px] shrink-0 snap-start flex-col overflow-hidden rounded-2xl border border-brand-border bg-white p-3 transition-shadow hover:shadow-md sm:w-[220px]"
        >
            <div className="relative aspect-[4/3] w-full overflow-hidden rounded-xl bg-brand-subtle">
                <Image
                    src={primaryImage}
                    alt={product.title}
                    fill
                    unoptimized={primaryImage.startsWith('http://localhost')}
                    className="object-contain p-3 transition-transform duration-300 group-hover:scale-105"
                />
            </div>
            <p className="mt-2.5 line-clamp-2 text-sm font-bold text-brand-ink group-hover:text-brand-primary">
                {product.title}
            </p>
        </Link>
    );
}

function QuickAddProductCard({
    product,
    subtitleBadge,
    footerNote,
}: {
    product: Product;
    subtitleBadge: string;
    footerNote: string;
}) {
    const { format } = useCurrency();
    const { addItem } = useCart();

    const primaryImage =
        product.images?.find((img) => img.isPrimary)?.url ||
        product.images?.[0]?.url ||
        '/products/placeholder-studio.svg';

    const variant =
        product.variants?.find((v) => v.isActive && v.stockQuantity > v.reservedQuantity) ||
        product.variants?.[0];

    const available = variant
        ? Math.max(0, variant.stockQuantity - variant.reservedQuantity)
        : 0;

    return (
        <Card className="flex h-full flex-col overflow-hidden p-4">
            <Link
                href={`/products/${product.slug}`}
                className="relative aspect-[4/3] w-full overflow-hidden rounded-xl bg-brand-subtle"
            >
                <Image
                    src={primaryImage}
                    alt={product.title}
                    fill
                    unoptimized={primaryImage.startsWith('http://localhost')}
                    className="object-contain p-4"
                />
                <span className="absolute left-2.5 top-2.5 rounded-full bg-white/95 px-2.5 py-0.5 text-[11px] font-bold text-brand-primary shadow-sm">
                    {subtitleBadge}
                </span>
            </Link>

            <div className="mt-3 flex flex-1 flex-col">
                <p className="text-[11px] font-bold uppercase text-brand-muted">{product.brand}</p>
                <Link
                    href={`/products/${product.slug}`}
                    className="mt-0.5 line-clamp-2 text-sm font-bold text-brand-ink hover:text-brand-primary"
                >
                    {product.title}
                </Link>
                <p className="mt-1 text-xs text-brand-muted">{footerNote}</p>

                <div className="mt-auto flex items-center justify-between pt-4">
                    <span className="tabular-nums text-base font-extrabold text-brand-ink">
                        {format(variant?.priceCents ?? product.basePriceCents)}
                    </span>
                    <Button
                        size="sm"
                        disabled={!variant || available <= 0}
                        onClick={() => {
                            if (!variant || available <= 0) return;
                            addItem({
                                variantId: variant.id,
                                productId: product.id,
                                productSlug: product.slug,
                                productTitle: product.title,
                                brand: product.brand,
                                sku: variant.sku,
                                attributes: variant.attributes,
                                unitPriceCents: variant.priceCents,
                                quantity: 1,
                                maxStock: available,
                                imageUrl: primaryImage,
                            });
                        }}
                    >
                        <ShoppingBag className="h-3.5 w-3.5" />
                        Add to Bag
                    </Button>
                </div>
            </div>
        </Card>
    );
}

function ProfileDashboardContent() {
    const { user, token, setSession, logout } = useAuth();
    const { format } = useCurrency();

    const [tab, setTab] = useState<TabKey>('overview');
    const [loading, setLoading] = useState(true);

    const [summary, setSummary] = useState<CustomerProfileSummary | null>(null);
    const [orders, setOrders] = useState<Order[]>([]);
    const [addresses, setAddresses] = useState<UserAddress[]>([]);
    const [paymentMethods, setPaymentMethods] = useState<UserPaymentMethod[]>([]);
    const [wallet, setWallet] = useState<GiftCardWallet>({ totalBalanceCents: 0, cards: [] });
    const [buyAgainItems, setBuyAgainItems] = useState<BuyAgainItem[]>([]);
    const [activities, setActivities] = useState<RecentActivityItem[]>([]);
    const activityScrollRef = useRef<HTMLDivElement>(null);

    const scrollActivity = (direction: 'left' | 'right') => {
        if (!activityScrollRef.current) return;
        const delta = direction === 'left' ? -320 : 320;
        activityScrollRef.current.scrollBy({ left: delta, behavior: 'smooth' });
    };

    // Edit Personal Info form
    const [fullName, setFullName] = useState(user?.fullName || '');
    const [email, setEmail] = useState(user?.email || '');
    const [phone, setPhone] = useState(user?.phone || '');
    const [savingInfo, setSavingInfo] = useState(false);
    const [infoMsg, setInfoMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

    const loadAll = useCallback(async () => {
        if (!token) return;
        setLoading(true);
        try {
            const [prof, ord, addr, pay, gc, ba, act] = await Promise.all([
                fetchCustomerProfile(token),
                fetchMyOrders(token),
                fetchCustomerAddresses(token),
                fetchCustomerPaymentMethods(token),
                fetchCustomerGiftCards(token),
                fetchBuyAgainSuggestions(token),
                fetchRecentActivities(token),
            ]);
            setSummary(prof);
            setOrders(ord);
            setAddresses(addr);
            setPaymentMethods(pay);
            setWallet(gc);
            setBuyAgainItems(ba);
            setActivities(act);
            setFullName(prof.user.fullName);
            setEmail(prof.user.email);
            setPhone(prof.user.phone || '');
        } catch {
            // Handled gracefully if token invalidated / closed account
        } finally {
            setLoading(false);
        }
    }, [token]);

    useEffect(() => {
        loadAll();
    }, [loadAll]);

    const handleSaveInfo = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!token) return;
        setSavingInfo(true);
        setInfoMsg(null);
        try {
            const updated = await updateCustomerProfile({ fullName, email, phone }, token);
            setSession(token, updated);
            setInfoMsg({ type: 'ok', text: 'Your profile details have been updated.' });
            const fresh = await fetchCustomerProfile(token);
            setSummary(fresh);
        } catch (err) {
            setInfoMsg({
                type: 'err',
                text: err instanceof Error ? err.message : 'Unable to update personal information',
            });
        } finally {
            setSavingInfo(false);
        }
    };

    const navItems: { key: TabKey; label: string; icon: React.ComponentType<{ className?: string }>; badge?: string }[] = [
        { key: 'overview', label: 'Personal Info', icon: User },
        { key: 'orders', label: 'Your Orders', icon: Package, badge: String(orders.length) },
        { key: 'buy-again', label: 'Buy Again', icon: RefreshCw, badge: String(buyAgainItems.length) },
        { key: 'addresses', label: 'Manage Addresses', icon: MapPin, badge: String(addresses.length) },
        { key: 'payments', label: 'Payment Options', icon: CreditCard, badge: String(paymentMethods.length) },
        { key: 'gift-cards', label: 'Gift Cards & Balance', icon: Gift },
        { key: 'security', label: 'Security', icon: Shield },
    ];

    return (
        <div className="mx-auto max-w-7xl pb-4 sm:px-6">
            <section className="mt-6 border-b border-brand-border pb-8">
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                        <Activity className="h-5 w-5 text-brand-primary" aria-hidden="true" />
                        <div>
                            <h2 className="text-lg font-bold text-brand-ink">
                                Recent Activity
                            </h2>
                        </div>
                    </div>
                    {activities.length > 0 && (
                        <div className="flex items-center gap-1">
                            <button
                                type="button"
                                onClick={() => scrollActivity('left')}
                                aria-label="Scroll recent activity left"
                                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-brand-border bg-white text-brand-ink hover:bg-brand-subtle"
                            >
                                <ChevronLeft className="h-4 w-4" />
                            </button>
                            <button
                                type="button"
                                onClick={() => scrollActivity('right')}
                                aria-label="Scroll recent activity right"
                                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-brand-border bg-white text-brand-ink hover:bg-brand-subtle"
                            >
                                <ChevronRight className="h-4 w-4" />
                            </button>
                        </div>
                    )}
                </div>

                {loading ? (
                    <div className="mt-4 flex gap-4 overflow-x-auto pb-2">
                        {Array.from({ length: 4 }).map((_, i) => (
                            <Skeleton key={i} className="h-48 w-[200px] shrink-0 rounded-2xl sm:w-[220px]" />
                        ))}
                    </div>
                ) : activities.length === 0 ? (
                    <Card className="mt-4 p-6 text-center">
                        <p className="text-sm font-semibold text-brand-ink">No browsing activity recorded yet</p>
                        <p className="mt-1 text-xs text-brand-muted">
                            Open any product page while signed in to see your most-visited items pinned here.
                        </p>
                    </Card>
                ) : (
                    <div
                        ref={activityScrollRef}
                        className="mt-4 flex snap-x snap-mandatory gap-4 overflow-x-auto scroll-smooth pb-3"
                    >
                        {activities.map((act) => (
                            <RecentActivityCard key={act.id} product={act.product} />
                        ))}
                    </div>
                )}
            </section>

            <div className="mt-8 grid grid-cols-1 gap-8 lg:grid-cols-12">
                {/* Sidebar Navigation */}
                <aside className="lg:col-span-3">
                    <nav aria-label="Customer Profile Navigation" className="space-y-1 rounded-2xl border border-brand-border bg-white p-2.5">
                        {navItems.map((item) => {
                            const Icon = item.icon;
                            const active = tab === item.key;
                            return (
                                <button
                                    key={item.key}
                                    type="button"
                                    onClick={() => setTab(item.key)}
                                    className={`flex w-full items-center justify-between rounded-xl px-3.5 py-2.5 text-left text-xs font-semibold transition-colors sm:text-sm ${active
                                        ? 'bg-brand-primary text-white'
                                        : 'text-brand-ink hover:bg-brand-subtle'
                                        }`}
                                >
                                    <span className="flex items-center gap-2.5">
                                        <Icon className={`h-4 w-4 ${active ? 'text-white' : 'text-brand-muted'}`} aria-hidden="true" />
                                        <span>{item.label}</span>
                                    </span>
                                    {item.badge !== undefined && Number(item.badge) > 0 && (
                                        <span
                                            className={`tabular-nums rounded-full px-2 py-0.5 text-[11px] font-bold ${active ? 'bg-white/20 text-white' : 'bg-brand-subtle text-brand-muted'
                                                }`}
                                        >
                                            {item.badge}
                                        </span>
                                    )}
                                </button>
                            );
                        })}
                        <div className="my-2 border-t border-brand-border pt-2">
                            <button
                                type="button"
                                onClick={logout}
                                className="flex w-full items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-left text-xs font-semibold text-red-700 hover:bg-red-50 sm:text-sm"
                            >
                                <LogOut className="h-4 w-4" aria-hidden="true" />
                                Sign Out
                            </button>
                        </div>
                    </nav>
                </aside>

                {/* Active Panel */}
                <section className="lg:col-span-9">
                    {loading ? (
                        <div className="space-y-4">
                            <Skeleton className="h-32 rounded-2xl" />
                            <Skeleton className="h-64 rounded-2xl" />
                        </div>
                    ) : (
                        <>
                            {tab === 'overview' && (
                                <div className="space-y-6">
                                    {/* Account KPI Cards */}
                                    <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                                        <Card className="p-4">
                                            <p className="text-xs font-semibold text-brand-muted">Total Orders</p>
                                            <p className="tabular-nums mt-1 text-2xl font-extrabold text-brand-ink">
                                                {orders.length}
                                            </p>
                                        </Card>
                                        <Card className="p-4">
                                            <p className="text-xs font-semibold text-brand-muted">Gift Card Balance</p>
                                            <p className="tabular-nums mt-1 text-2xl font-extrabold text-brand-primary">
                                                {format(wallet.totalBalanceCents)}
                                            </p>
                                        </Card>
                                        <Card className="p-4">
                                            <p className="text-xs font-semibold text-brand-muted">Saved Addresses</p>
                                            <p className="tabular-nums mt-1 text-2xl font-extrabold text-brand-ink">
                                                {addresses.length}
                                            </p>
                                        </Card>
                                        <Card className="p-4">
                                            <p className="text-xs font-semibold text-brand-muted">Payment Options</p>
                                            <p className="tabular-nums mt-1 text-2xl font-extrabold text-brand-ink">
                                                {paymentMethods.length}
                                            </p>
                                        </Card>
                                    </div>

                                    {/* Edit Personal Info Form */}
                                    <Card className="p-6">
                                        <h2 className="text-lg font-bold text-brand-ink">Edit Personal Information</h2>
                                        <p className="mt-1 text-xs text-brand-muted">
                                            Keep your contact details current for courier delivery alerts and invoice updates.
                                        </p>

                                        {infoMsg && (
                                            <div
                                                role="status"
                                                className={`mt-4 rounded-xl border px-4 py-2.5 text-xs font-semibold ${infoMsg.type === 'ok'
                                                    ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                                                    : 'border-red-200 bg-red-50 text-red-800'
                                                    }`}
                                            >
                                                {infoMsg.text}
                                            </div>
                                        )}

                                        <form onSubmit={handleSaveInfo} className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
                                            <div>
                                                <label htmlFor="prof-name" className="block text-xs font-semibold text-brand-muted">
                                                    Full Name *
                                                </label>
                                                <input
                                                    id="prof-name"
                                                    type="text"
                                                    required
                                                    minLength={2}
                                                    value={fullName}
                                                    onChange={(e) => setFullName(e.target.value)}
                                                    className="mt-1 h-11 w-full rounded-lg border border-brand-border px-3 text-sm"
                                                />
                                            </div>
                                            <div>
                                                <label htmlFor="prof-phone" className="block text-xs font-semibold text-brand-muted">
                                                    Mobile Number
                                                </label>
                                                <input
                                                    id="prof-phone"
                                                    type="tel"
                                                    value={phone}
                                                    onChange={(e) => setPhone(e.target.value)}
                                                    placeholder="+91 98765 43210"
                                                    className="mt-1 h-11 w-full rounded-lg border border-brand-border px-3 text-sm"
                                                />
                                            </div>
                                            <div className="sm:col-span-2">
                                                <label htmlFor="prof-email" className="block text-xs font-semibold text-brand-muted">
                                                    Email Address *
                                                </label>
                                                <input
                                                    id="prof-email"
                                                    type="email"
                                                    required
                                                    value={email}
                                                    onChange={(e) => setEmail(e.target.value)}
                                                    className="mt-1 h-11 w-full rounded-lg border border-brand-border px-3 text-sm"
                                                />
                                            </div>
                                            <div className="sm:col-span-2">
                                                <Button type="submit" disabled={savingInfo}>
                                                    {savingInfo ? 'Saving Changes...' : 'Save Personal Information'}
                                                </Button>
                                            </div>
                                        </form>
                                    </Card>

                                    {token && (
                                        <CloseAccountSection
                                            token={token}
                                            onLogout={logout}
                                            stats={summary?.stats}
                                        />
                                    )}
                                </div>
                            )}

                            {tab === 'orders' && (
                                <div className="space-y-4">
                                    <div className="flex items-center justify-between">
                                        <div>
                                            <h2 className="text-xl font-bold text-brand-ink">Your Orders ({orders.length})</h2>
                                        </div>
                                        <Link href="/">
                                            <Button variant="outline" size="sm">Shop more</Button>
                                        </Link>
                                    </div>

                                    {orders.length === 0 ? (
                                        <Card className="p-10 text-center">
                                            <Package className="mx-auto h-10 w-10 text-slate-300" aria-hidden="true" />
                                            <p className="mt-3 text-base font-bold text-brand-ink">No orders placed yet</p>
                                            <Link href="/" className="mt-4 inline-block">
                                                <Button size="sm">Start Shopping</Button>
                                            </Link>
                                        </Card>
                                    ) : (
                                        orders.map((order) => (
                                            <Card key={order.id} className="overflow-hidden">
                                                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-brand-border bg-brand-subtle px-5 py-3.5 text-xs">
                                                    <div className="flex flex-wrap items-center gap-5">
                                                        <div>
                                                            <span className="block text-brand-muted">Order Number</span>
                                                            <span className="font-mono font-bold text-brand-ink">{order.orderNumber}</span>
                                                        </div>
                                                        <div>
                                                            <span className="block text-brand-muted">Placed On</span>
                                                            <span className="font-semibold text-brand-ink">
                                                                {new Date(order.createdAt).toLocaleDateString('en-IN', {
                                                                    day: 'numeric',
                                                                    month: 'short',
                                                                    year: 'numeric',
                                                                })}
                                                            </span>
                                                        </div>
                                                        <div>
                                                            <span className="block text-brand-muted">Total Paid</span>
                                                            <span className="tabular-nums font-bold text-brand-ink">
                                                                {format(order.totalCents)}
                                                            </span>
                                                        </div>
                                                    </div>
                                                    <div className="flex items-center gap-2">
                                                        <Badge variant={order.status === 'DELIVERED' ? 'trust' : 'accent'}>
                                                            {order.status.replace(/_/g, ' ')}
                                                        </Badge>
                                                        <Link
                                                            href={`/orders/${encodeURIComponent(order.orderNumber)}`}
                                                            className="font-semibold text-brand-primary hover:underline"
                                                        >
                                                            Track Order →
                                                        </Link>
                                                    </div>
                                                </div>

                                                <div className="divide-y divide-slate-100 px-5 py-3">
                                                    {order.items.map((item) => (
                                                        <div key={item.id} className="flex flex-wrap items-center justify-between gap-3 py-2.5 text-sm">
                                                            <div>
                                                                <p className="font-semibold text-brand-ink">{item.productTitle}</p>
                                                                <p className="text-xs text-brand-muted">
                                                                    Qty {item.quantity} · {item.sku}
                                                                    {Object.keys(item.variantAttributes || {}).length > 0
                                                                        ? ` · ${Object.values(item.variantAttributes).join(' / ')}`
                                                                        : ''}
                                                                </p>
                                                            </div>
                                                            <span className="tabular-nums font-bold text-brand-ink">
                                                                {format(item.lineTotalCents)}
                                                            </span>
                                                        </div>
                                                    ))}
                                                </div>

                                                {(order.courierName || order.trackingNumber) && (
                                                    <div className="border-t border-slate-100 bg-slate-50 px-5 py-2.5 text-xs text-brand-muted">
                                                        Courier: <strong className="text-brand-ink">{order.courierName || 'Assigned'}</strong>
                                                        {order.trackingNumber ? ` · AWB / Tracking: ${order.trackingNumber}` : ''}
                                                    </div>
                                                )}
                                            </Card>
                                        ))
                                    )}
                                </div>
                            )}

                            {tab === 'buy-again' && (
                                <div className="space-y-4">
                                    <div>
                                        <h2 className="text-xl font-bold text-brand-ink">
                                            Buy Again
                                        </h2>
                                    </div>

                                    {buyAgainItems.length === 0 ? (
                                        <Card className="p-10 text-center">
                                            <RefreshCw className="mx-auto h-9 w-9 text-slate-300" aria-hidden="true" />
                                            <p className="mt-3 text-base font-bold text-brand-ink">No recent reorders available</p>
                                            <Link href="/" className="mt-4 inline-block">
                                                <Button size="sm">Shop Now</Button>
                                            </Link>
                                        </Card>
                                    ) : (
                                        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
                                            {buyAgainItems.map((entry) => (
                                                <QuickAddProductCard
                                                    key={entry.product.id}
                                                    product={entry.product}
                                                    subtitleBadge={
                                                        entry.timesOrderedInLast3 > 1
                                                            ? `Ordered ${entry.timesOrderedInLast3}×`
                                                            : 'From Recent Order'
                                                    }
                                                    footerNote={`Last ordered on ${new Date(entry.lastOrderedAt).toLocaleDateString('en-IN')} (${entry.lastOrderNumber})`}
                                                />
                                            ))}
                                        </div>
                                    )}
                                </div>
                            )}

                            {tab === 'addresses' && token && (
                                <ProfileAddressesTab
                                    token={token}
                                    addresses={addresses}
                                    onChange={setAddresses}
                                    defaultFullName={summary?.user.fullName || user?.fullName}
                                    defaultPhone={summary?.user.phone || user?.phone || ''}
                                />
                            )}

                            {tab === 'payments' && token && (
                                <ProfilePaymentsTab
                                    token={token}
                                    methods={paymentMethods}
                                    onChange={setPaymentMethods}
                                />
                            )}

                            {tab === 'gift-cards' && token && (
                                <ProfileGiftCardsTab
                                    token={token}
                                    wallet={wallet}
                                    onChange={setWallet}
                                />
                            )}

                            {tab === 'security' && token && (
                                <ProfileSecurityTab token={token} />
                            )}
                        </>
                    )}
                </section>
            </div>
        </div>
    );
}

export default function CustomerProfilePage() {
    return (
        <ProtectedRoute>
            <ProfileDashboardContent />
        </ProtectedRoute>
    );
}
