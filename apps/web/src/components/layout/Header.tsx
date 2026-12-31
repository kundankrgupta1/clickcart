'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { usePathname, useRouter } from 'next/navigation';
import {
    Blocks,
    BookOpen,
    Briefcase,
    Cpu,
    Footprints,
    Heart,
    Lamp,
    LayoutGrid,
    Search,
    Shirt,
    ShoppingBag,
    Sparkles,
    User,
} from 'lucide-react';
import { useCart } from '@/context/CartContext';
import { useCurrency } from '@/context/CurrencyContext';
import { useAuth } from '@/context/AuthContext';
import { useWishlist } from '@/context/WishlistContext';
import { fetchSuggestions } from '@/lib/api-client';
import { buildLoginHref, rememberCurrentRoute } from '@/lib/auth-redirect';
import { useDepartments } from '@/lib/departments';
import { SearchSuggestion } from '@/lib/types';
import { PincodeBadge } from '@/components/delivery/PincodeBadge';

const DEPARTMENT_ICON_MAP: Record<string, React.ComponentType<{ className?: string }>> = {
    Shirt,
    Cpu,
    Sparkles,
    Blocks,
    Footprints,
    Briefcase,
    Lamp,
    BookOpen,
};

export function Header() {
    const router = useRouter();
    const pathname = usePathname();
    const { itemCount, openDrawer } = useCart();
    const { format } = useCurrency();
    const { user, token } = useAuth();
    const isSignedIn = Boolean(user && token);
    const { count: wishlistCount } = useWishlist();

    const departments = useDepartments();
    const [query, setQuery] = useState('');
    const [suggestions, setSuggestions] = useState<SearchSuggestion[]>([]);
    const [showSuggestions, setShowSuggestions] = useState(false);
    const searchWrapRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        rememberCurrentRoute();
    }, [pathname]);

    useEffect(() => {
        const timer = setTimeout(async () => {
            if (query.trim().length >= 2) {
                const res = await fetchSuggestions(query);
                setSuggestions(res);
                setShowSuggestions(true);
            } else {
                setSuggestions([]);
                setShowSuggestions(false);
            }
        }, 180);
        return () => clearTimeout(timer);
    }, [query]);

    useEffect(() => {
        const onDocClick = (e: MouseEvent) => {
            if (searchWrapRef.current && !searchWrapRef.current.contains(e.target as Node)) {
                setShowSuggestions(false);
            }
        };
        document.addEventListener('mousedown', onDocClick);
        return () => document.removeEventListener('mousedown', onDocClick);
    }, []);

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        setShowSuggestions(false);
        router.push(query.trim() ? `/products?q=${encodeURIComponent(query.trim())}` : '/products');
    };

    return (
        <header className="sticky top-0 z-40 border-b border-brand-border bg-white/95 backdrop-blur-sm">
            {/* Main Nav Bar */}
            <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3.5 sm:px-6">
                <Link href="/" className="flex shrink-0 items-center gap-2.5">
                    <Image
                        src="/clickcart-logo.png"
                        alt="Clickcart logo"
                        width={38}
                        height={38}
                        priority
                        className="h-9 w-9 object-contain"
                    />
                    <div className="leading-tight">
                        <span className="block text-base font-extrabold tracking-tight text-brand-ink">
                            Clickcart
                        </span>
                        <span className="block text-[11px] font-medium text-brand-muted">
                            Curated Retail
                        </span>
                    </div>
                </Link>

                {/* Global delivery PIN code (saved in localStorage) */}
                <div className="hidden shrink-0 md:block">
                    <PincodeBadge />
                </div>

                {/* Instant Search with Auto-Suggestions */}
                <div ref={searchWrapRef} className="relative flex-1 max-w-xl">
                    <search>
                        <form onSubmit={handleSubmit} className="relative">
                            <label htmlFor="store-search" className="visually-hidden">
                                Search products, brands, and categories
                            </label>
                            <Search
                                className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                                aria-hidden="true"
                            />
                            <input
                                id="store-search"
                                type="search"
                                value={query}
                                onChange={(e) => setQuery(e.target.value)}
                                onFocus={() => suggestions.length > 0 && setShowSuggestions(true)}
                                placeholder="Search electronics, clothing, skincare, books..."
                                autoCorrect="off"
                                spellCheck={false}
                                className="h-10 w-full rounded-lg border border-brand-border bg-brand-subtle pl-10 pr-20 text-sm text-brand-ink placeholder:text-slate-400 focus:border-brand-primary focus:bg-white focus:outline-none"
                            />
                            <button
                                type="submit"
                                className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded-md bg-brand-primary px-3 py-1 text-xs font-semibold text-white hover:bg-brand-hover"
                            >
                                Search
                            </button>
                        </form>
                    </search>

                    {showSuggestions && suggestions.length > 0 && (
                        <div
                            role="listbox"
                            aria-label="Search suggestions"
                            className="absolute left-0 right-0 top-full mt-1.5 overflow-hidden rounded-xl border border-brand-border bg-white shadow-lg"
                        >
                            {suggestions.map((item) => (
                                <Link
                                    key={item.id}
                                    href={`/products/${item.slug}`}
                                    onClick={() => setShowSuggestions(false)}
                                    className="flex items-center gap-3 border-b border-slate-100 px-3.5 py-2.5 last:border-none hover:bg-brand-subtle"
                                >
                                    <div className="relative h-10 w-10 shrink-0 overflow-hidden rounded-md border border-brand-border bg-brand-subtle">
                                        <Image
                                            src={item.imageUrl || '/products/placeholder-studio.svg'}
                                            alt={item.title}
                                            fill
                                            unoptimized={(item.imageUrl || '').startsWith('http://localhost')}
                                            className="object-contain p-1"
                                        />
                                    </div>
                                    <div className="min-w-0 flex-1">
                                        <p className="truncate text-sm font-semibold text-brand-ink">{item.title}</p>
                                        <p className="text-xs text-brand-muted">
                                            {item.brand} · {item.categoryName}
                                        </p>
                                    </div>
                                    <span className="tabular-nums text-sm font-semibold text-brand-ink">
                                        {format(item.basePriceCents)}
                                    </span>
                                </Link>
                            ))}
                        </div>
                    )}
                </div>

                {/* Actions */}
                <div className="flex items-center gap-2 sm:gap-3">
                    {isSignedIn ? (
                        <Link
                            href="/profile"
                            className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-brand-border px-3 text-xs font-semibold text-brand-ink hover:bg-brand-subtle sm:text-sm"
                        >
                            <User className="h-4 w-4 text-brand-primary" aria-hidden="true" />
                            <span className="hidden sm:inline">
                                {user ? user.fullName.split(' ')[0] : 'Account'}
                            </span>
                        </Link>
                    ) : (
                        <Link
                            href={pathname && pathname !== '/auth/login' ? buildLoginHref(pathname) : '/auth/login'}
                            onClick={(e) => {
                                if (pathname === '/auth/login') {
                                    e.preventDefault();
                                    return;
                                }
                                e.preventDefault();
                                router.push(buildLoginHref());
                            }}
                            className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-brand-border px-3 text-xs font-semibold text-brand-ink hover:bg-brand-subtle sm:text-sm"
                        >
                            <User className="h-4 w-4 text-brand-muted" aria-hidden="true" />
                            <span className="hidden sm:inline">Sign in</span>
                        </Link>
                    )}

                    {isSignedIn && (
                        <>
                            <Link
                                href="/wishlist"
                                aria-label={`Saved wishlist, ${wishlistCount} items`}
                                className="relative inline-flex h-10 items-center gap-1.5 rounded-lg border border-brand-border px-3 text-xs font-semibold text-brand-ink hover:bg-brand-subtle sm:text-sm"
                            >
                                <Heart className="h-4 w-4 text-brand-muted" aria-hidden="true" />
                                <span className="hidden md:inline">Wishlist</span>
                                {wishlistCount > 0 && (
                                    <span className="tabular-nums inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-rose-600 px-1.5 text-[11px] font-bold text-white">
                                        {wishlistCount}
                                    </span>
                                )}
                            </Link>

                            <button
                                type="button"
                                onClick={openDrawer}
                                aria-label={`Open shopping cart, ${itemCount} items`}
                                className="relative inline-flex h-10 items-center gap-2 rounded-lg bg-brand-ink px-3.5 text-sm font-semibold text-white hover:bg-slate-800"
                            >
                                <ShoppingBag className="h-4 w-4" aria-hidden="true" />
                                <span className="hidden sm:inline">Cart</span>
                                <span className="tabular-nums inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-brand-primary px-1.5 text-xs font-bold text-white">
                                    {itemCount}
                                </span>
                            </button>
                        </>
                    )}
                </div>
            </div>

            {/* Category Navigation Strip */}
            <nav
                aria-label="Product Categories"
                className="border-t border-slate-100 bg-white"
            >
                <div className="mx-auto max-w-7xl overflow-x-auto px-4 sm:px-6">
                    <div className="mx-auto flex w-max items-center justify-center gap-1.5 py-2 text-xs font-medium">
                        {departments.map((cat) => {
                            const Icon = DEPARTMENT_ICON_MAP[cat.icon] || Cpu;
                            return (
                                <Link
                                    key={cat.slug}
                                    href={cat.href}
                                    className="group inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-brand-muted transition-colors hover:bg-brand-subtle hover:text-brand-ink"
                                >
                                    <Icon
                                        className="h-3.5 w-3.5 text-slate-400 transition-colors group-hover:text-brand-primary"
                                        aria-hidden="true"
                                    />
                                    <span>{cat.name}</span>
                                </Link>
                            );
                        })}
                    </div>
                </div>
            </nav>
        </header>
    );
}
