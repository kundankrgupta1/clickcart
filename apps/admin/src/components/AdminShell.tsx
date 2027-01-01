'use client';

import { Avatar } from '@/components/Avatar';
import { ThemeToggle } from '@/components/ThemeToggle';
import { useAdminAuth } from '@/context/AuthContext';
import { STOREFRONT_URL } from '@/lib/api-client';
import {
    BarChart3,
    Box,
    Boxes,
    ExternalLink,
    FileSpreadsheet,
    Images,
    KeyRound,
    LayoutDashboard,
    PlusCircle,
    SlidersHorizontal,
    LayoutGrid,
    LayoutTemplate,
    ArrowLeftRight,
    BadgePercent,
    Landmark,
    Store,
    Truck,
    Warehouse,
    FileUp,
    CreditCard,
    ReceiptText,
    RotateCcw,
} from 'lucide-react';
import Image from 'next/image';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import React, { useEffect } from 'react';

const NAV_ITEMS: Array<{ href: string; label: string; icon: typeof KeyRound; superAdminOnly?: boolean }> = [
    { href: '/', label: 'Overview & Alerts', icon: LayoutDashboard },
    { href: '/storefront', label: 'Storefront Pages', icon: LayoutTemplate },
    { href: '/banners', label: 'Hero Slider Banners', icon: Images },
    { href: '/collections', label: 'Collections', icon: LayoutGrid },
    { href: '/promotions', label: 'Promotions', icon: BadgePercent },
    { href: '/tax', label: 'GST & Tax', icon: Landmark },
    { href: '/products', label: 'Inventory & SKUs', icon: Box },
    { href: '/products/new', label: 'Add Product', icon: PlusCircle },
    { href: '/products/import', label: 'Bulk Import', icon: FileUp },
    { href: '/attributes', label: 'Category Attributes', icon: SlidersHorizontal },
    { href: '/warehouses', label: 'Warehouses', icon: Warehouse },
    { href: '/stock-transfers', label: 'Stock transfers', icon: ArrowLeftRight },
    { href: '/warehouse-stock', label: 'Warehouse Stock', icon: Boxes },
    { href: '/orders', label: 'Orders & Delivery', icon: Truck },
    { href: '/logistics', label: 'Logistics & Couriers', icon: Truck },
    { href: '/returns', label: 'Returns & Refunds', icon: RotateCcw },
    { href: '/payments', label: 'Payments & Reconciliation', icon: CreditCard },
    { href: '/invoices', label: 'Invoices (GST)', icon: ReceiptText },
    { href: '/reports', label: 'Sales Reports (CSV/PDF)', icon: FileSpreadsheet },
    { href: '/business-settings', label: 'Business Settings', icon: Store },
    { href: '/admins', label: 'Admin Accounts', icon: KeyRound, superAdminOnly: true },
];

export function AdminShell({ children }: { children: React.ReactNode }) {
    const pathname = usePathname();
    const router = useRouter();
    const { user, ready } = useAdminAuth();

    // Pages open without a session: sign-in (with password reset) and first-run business registration.
    const isLoginRoute = pathname === '/login' || pathname === '/onboarding';

    useEffect(() => {
        if (ready && !user && !isLoginRoute) {
            router.replace('/login');
        }
    }, [ready, user, isLoginRoute, router]);

    if (isLoginRoute) {
        return (
            <main className="relative min-h-screen bg-brand-subtle">
                <ThemeToggle className="absolute right-4 top-4 z-10" />
                {children}
            </main>
        );
    }

    if (!ready || !user) {
        // Silent placeholder with the shell's layout while the saved session is restored.
        return (
            <div className="min-h-screen bg-brand-subtle" aria-busy="true">
                <div className="h-[65px] border-b border-brand-border bg-white" />
                <div className="mx-auto grid max-w-7xl grid-cols-1 gap-6 px-4 py-8 sm:px-6 lg:grid-cols-12">
                    <div className="hidden h-96 rounded-2xl border border-brand-border bg-white lg:col-span-3 lg:block" />
                    <div className="h-96 animate-pulse rounded-2xl bg-slate-100 lg:col-span-9" />
                </div>
            </div>
        );
    }

    return (
        <div className="min-h-screen bg-brand-subtle">
            <header className="sticky top-0 z-30 border-b border-brand-border bg-white">
                <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3.5 sm:px-6">
                    <div className="flex items-center gap-2.5">
                        <Image
                            src="/clickcart-logo.png"
                            alt="Clickcart logo"
                            width={36}
                            height={36}
                            priority
                            className="h-9 w-9 object-contain"
                        />
                        <div>
                            <span className="block text-sm font-extrabold text-brand-ink">
                                Clickcart Seller Operations
                            </span>
                            <span className="block text-[11px] text-brand-muted">
                                Dedicated Merchant &amp; Inventory Console
                            </span>
                        </div>
                    </div>

                    <div className="flex items-center gap-3">
                        <ThemeToggle />
                        <Link
                            href="/profile"
                            aria-label={`My profile: ${user.name}, ${user.role === 'SUPER_ADMIN' ? 'Super Admin' : 'Admin'}`}
                            title={`${user.name} · ${user.role === 'SUPER_ADMIN' ? 'Super Admin' : 'Admin'}`}
                            aria-current={pathname === '/profile' ? 'page' : undefined}
                            className={`order-last rounded-full transition-shadow hover:ring-2 hover:ring-blue-200 ${
                                pathname === '/profile' ? 'ring-2 ring-brand-primary' : ''
                            }`}
                        >
                            <Avatar name={user.name} />
                        </Link>
                        <a
                            href={STOREFRONT_URL}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-brand-border px-3 text-xs font-semibold text-brand-ink hover:bg-brand-subtle"
                        >
                            View Storefront
                            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                        </a>
                    </div>
                </div>
            </header>

            <div className="mx-auto grid max-w-7xl grid-cols-1 gap-6 px-4 py-8 sm:px-6 lg:grid-cols-12">
                <aside className="lg:col-span-3">
                    <nav
                        aria-label="Admin Navigation"
                        className="sticky top-24 rounded-2xl border border-brand-border bg-white p-3 shadow-sm"
                    >
                        <div className="mb-2 flex items-center gap-2 px-3 py-2 text-xs font-bold uppercase tracking-wider text-brand-muted">
                            <BarChart3 className="h-4 w-4 text-brand-primary" aria-hidden="true" />
                            Operations Menu
                        </div>
                        <div className="space-y-1">
                            {NAV_ITEMS.filter((item) => !item.superAdminOnly || user?.role === 'SUPER_ADMIN').map((item) => {
                                const Icon = item.icon;
                                const active =
                                    item.href === '/' ? pathname === '/' : pathname.startsWith(item.href);
                                return (
                                    <Link
                                        key={item.href}
                                        href={item.href}
                                        className={`flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm font-semibold transition-colors ${active
                                            ? 'bg-blue-50 text-brand-primary'
                                            : 'text-brand-muted hover:bg-brand-subtle hover:text-brand-ink'
                                            }`}
                                    >
                                        <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                                        {item.label}
                                    </Link>
                                );
                            })}
                        </div>
                    </nav>
                </aside>

                <main className="lg:col-span-9">{children}</main>
            </div>
        </div>
    );
}
