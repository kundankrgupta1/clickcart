'use client';

import React, { useEffect } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { ArrowLeftRight, Boxes, ClipboardList, History, LayoutDashboard, PackageCheck, RotateCcw, Users, Warehouse } from 'lucide-react';
import { useWmsAuth } from '@/context/AuthContext';
import { ROLE_LABEL, can } from '@/lib/format';
import type { StaffRole } from '@/lib/types';
import { Avatar } from '@/components/Avatar';
import { ThemeToggle } from '@/components/ThemeToggle';

const NAV: Array<{ href: string; label: string; icon: typeof Boxes; roles?: StaffRole[] }> = [
  { href: '/', label: 'Dashboard', icon: LayoutDashboard },
  { href: '/orders', label: 'Orders & Dispatch', icon: PackageCheck },
  { href: '/picklist', label: 'Pick List', icon: ClipboardList, roles: ['PICKER'] },
  { href: '/inventory', label: 'Inventory', icon: Boxes },
  { href: '/inventory/logs', label: 'Stock Movements', icon: History, roles: ['INVENTORY'] },
  { href: '/transfers', label: 'Transfers', icon: ArrowLeftRight, roles: ['INVENTORY', 'DISPATCHER'] },
  { href: '/returns', label: 'Returns', icon: RotateCcw, roles: ['INVENTORY'] },
  { href: '/staff', label: 'Staff', icon: Users, roles: ['MANAGER'] },
];

export function WmsShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { me, ready } = useWmsAuth();
  const isLogin = pathname === '/login';

  useEffect(() => {
    if (ready && !me && !isLogin) router.replace('/login');
  }, [ready, me, isLogin, router]);

  if (isLogin)
    return (
      <main className="relative min-h-screen bg-brand-subtle">
        <ThemeToggle className="absolute right-4 top-4 z-10" />
        {children}
      </main>
    );

  if (!ready || !me) {
    // Silent placeholder with the shell's layout while the saved session is restored.
    return (
      <div className="min-h-screen bg-brand-subtle" aria-busy="true">
        <div className="h-[105px] border-b border-brand-border bg-white" />
        <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
          <div className="h-96 animate-pulse rounded-2xl bg-slate-100" />
        </div>
      </div>
    );
  }

  const items = NAV.filter((n) => !n.roles || can(me.role, ...n.roles));
  const isActive = (href: string) =>
    href === '/' ? pathname === '/' : href === '/inventory' ? pathname === '/inventory' : pathname.startsWith(href);

  return (
    <div className="min-h-screen bg-brand-subtle">
      <header className="no-print sticky top-0 z-30 border-b border-brand-border bg-white">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex min-w-0 items-center gap-2.5">
            <Image src="/clickcart-logo.png" alt="" width={34} height={34} priority className="h-8 w-8 object-contain" />
            <div className="min-w-0">
              <span className="block text-sm font-extrabold text-brand-ink">Clickcart WMS</span>
              <span className="flex items-center gap-1 truncate text-[11px] text-brand-muted">
                <Warehouse className="h-3 w-3 shrink-0" aria-hidden="true" />
                {me.warehouseCode} · {me.warehouseName}, {me.warehouseCity}
              </span>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <ThemeToggle />
            <Link
              href="/profile"
              aria-label={`My profile: ${me.name}, ${ROLE_LABEL[me.role]}`}
              title={`${me.name} · ${ROLE_LABEL[me.role]}`}
              aria-current={pathname === '/profile' ? 'page' : undefined}
              className={`order-last rounded-full transition-shadow hover:ring-2 hover:ring-blue-200 ${
                pathname === '/profile' ? 'ring-2 ring-brand-primary' : ''
              }`}
            >
              <Avatar name={me.name} />
            </Link>
          </div>
        </div>
        <nav aria-label="WMS" className="mx-auto flex max-w-7xl gap-1 overflow-x-auto px-4 pb-2 sm:px-6">
          {items.map((item) => {
            const Icon = item.icon;
            const active = isActive(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? 'page' : undefined}
                className={`flex shrink-0 items-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold transition-colors ${
                  active ? 'bg-blue-50 text-brand-primary' : 'text-brand-muted hover:bg-brand-subtle hover:text-brand-ink'
                }`}
              >
                <Icon className="h-4 w-4" aria-hidden="true" />
                {item.label}
              </Link>
            );
          })}
        </nav>
      </header>
      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6">{children}</main>
    </div>
  );
}
