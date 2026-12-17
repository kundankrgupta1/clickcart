'use client';

import React, { useEffect } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { usePathname, useRouter } from 'next/navigation';
import {
  BarChart3,
  Box,
  ExternalLink,
  FileSpreadsheet,
  Images,
  LayoutDashboard,
  LogOut,
  PlusCircle,
  Truck,
} from 'lucide-react';
import { useAdminAuth } from '@/context/AuthContext';
import { STOREFRONT_URL } from '@/lib/api-client';
import { Badge } from '@/components/ui/primitives';

const NAV_ITEMS = [
  { href: '/', label: 'Overview & Alerts', icon: LayoutDashboard },
  { href: '/banners', label: 'Hero Slider Banners', icon: Images },
  { href: '/products', label: 'Inventory & SKUs', icon: Box },
  { href: '/products/new', label: 'Add Product', icon: PlusCircle },
  { href: '/orders', label: 'Orders & Delivery', icon: Truck },
  { href: '/reports', label: 'Sales Reports (CSV/PDF)', icon: FileSpreadsheet },
];

export function AdminShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, ready, logout } = useAdminAuth();

  const isLoginRoute = pathname === '/login';

  useEffect(() => {
    if (ready && !user && !isLoginRoute) {
      router.replace('/login');
    }
  }, [ready, user, isLoginRoute, router]);

  if (isLoginRoute) {
    return <main className="min-h-screen bg-brand-subtle">{children}</main>;
  }

  if (!ready || !user) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-brand-subtle text-sm text-brand-muted">
        Verifying administrator session...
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
            <Badge variant="trust">{user.role}</Badge>
            <span className="hidden text-xs font-medium text-brand-muted sm:inline">
              {user.email}
            </span>
            <a
              href={STOREFRONT_URL}
              target="_blank"
              rel="noreferrer"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-brand-border px-3 text-xs font-semibold text-brand-ink hover:bg-brand-subtle"
            >
              View Storefront
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            </a>
            <button
              type="button"
              onClick={() => {
                logout();
                router.push('/login');
              }}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-brand-border px-3 text-xs font-semibold text-brand-muted hover:bg-red-50 hover:text-red-700"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              Sign Out
            </button>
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
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active =
                  item.href === '/' ? pathname === '/' : pathname.startsWith(item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm font-semibold transition-colors ${
                      active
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
