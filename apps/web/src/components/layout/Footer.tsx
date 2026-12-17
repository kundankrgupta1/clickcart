'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { Globe, Lock, RotateCcw, ShieldCheck } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { buildLoginHref } from '@/lib/auth-redirect';

export function Footer() {
  const router = useRouter();
  const pathname = usePathname();
  const { user, token } = useAuth();
  const isSignedIn = Boolean(user && token);
  return (
    <footer className="border-t border-brand-border bg-brand-subtle">
      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6">
        {/* Trust Guarantees */}
        <div className="grid grid-cols-1 gap-6 border-b border-brand-border pb-10 sm:grid-cols-2 lg:grid-cols-4">
          <div className="flex items-start gap-3">
            <Lock className="mt-0.5 h-5 w-5 shrink-0 text-brand-primary" aria-hidden="true" />
            <div>
              <h3 className="text-sm font-semibold text-brand-ink">256-Bit Encrypted Checkout</h3>
              <p className="mt-1 text-xs text-brand-muted">
                PCI-DSS Level 1 processing via Razorpay (UPI, Cards &amp; NetBanking).
              </p>
            </div>
          </div>
          <div className="flex items-start gap-3">
            <Globe className="mt-0.5 h-5 w-5 shrink-0 text-brand-primary" aria-hidden="true" />
            <div>
              <h3 className="text-sm font-semibold text-brand-ink">Global Express Fulfillment</h3>
              <p className="mt-1 text-xs text-brand-muted">
                Tracked doorstep delivery across 45+ countries.
              </p>
            </div>
          </div>
          <div className="flex items-start gap-3">
            <RotateCcw className="mt-0.5 h-5 w-5 shrink-0 text-brand-primary" aria-hidden="true" />
            <div>
              <h3 className="text-sm font-semibold text-brand-ink">30-Day Easy Returns</h3>
              <p className="mt-1 text-xs text-brand-muted">
                Instant prepaid return labels with full refund protection.
              </p>
            </div>
          </div>
          <div className="flex items-start gap-3">
            <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-brand-trust" aria-hidden="true" />
            <div>
              <h3 className="text-sm font-semibold text-brand-ink">Verified Authenticity</h3>
              <p className="mt-1 text-xs text-brand-muted">
                Direct manufacturer warranties and verified buyer reviews.
              </p>
            </div>
          </div>
        </div>

        {/* Links */}
        <div className="mt-10 grid grid-cols-2 gap-8 sm:grid-cols-4">
          <div>
            <h4 className="text-xs font-bold uppercase tracking-wider text-brand-ink">Shop</h4>
            <ul className="mt-3 space-y-2 text-sm text-brand-muted">
              <li><Link href="/products?category=electronics" className="hover:text-brand-ink">Electronics</Link></li>
              <li><Link href="/products?category=clothing" className="hover:text-brand-ink">Clothing</Link></li>
              <li><Link href="/products?category=shoes" className="hover:text-brand-ink">Shoes</Link></li>
              <li><Link href="/products?category=bags" className="hover:text-brand-ink">Bags</Link></li>
            </ul>
          </div>
          <div>
            <h4 className="text-xs font-bold uppercase tracking-wider text-brand-ink">More Categories</h4>
            <ul className="mt-3 space-y-2 text-sm text-brand-muted">
              <li><Link href="/products?category=cosmetics" className="hover:text-brand-ink">Cosmetics</Link></li>
              <li><Link href="/products?category=home-kitchen" className="hover:text-brand-ink">Home &amp; Kitchen</Link></li>
              <li><Link href="/products?category=toys" className="hover:text-brand-ink">Toys</Link></li>
              <li><Link href="/products?category=books" className="hover:text-brand-ink">Books</Link></li>
            </ul>
          </div>
          <div>
            <h4 className="text-xs font-bold uppercase tracking-wider text-brand-ink">Customer Care</h4>
            <ul className="mt-3 space-y-2 text-sm text-brand-muted">
              <li><Link href="/orders" className="hover:text-brand-ink">Live Order Tracking</Link></li>
              {isSignedIn && (
                <>
                  <li><Link href="/wishlist" className="hover:text-brand-ink">Your Wishlist</Link></li>
                  <li><Link href="/cart" className="hover:text-brand-ink">Shopping Bag</Link></li>
                  <li><Link href="/checkout" className="hover:text-brand-ink">Express Checkout</Link></li>
                </>
              )}
            </ul>
          </div>
          <div>
            <h4 className="text-xs font-bold uppercase tracking-wider text-brand-ink">Company &amp; Trust</h4>
            <ul className="mt-3 space-y-2 text-sm text-brand-muted">
              <li><Link href="/products" className="hover:text-brand-ink">All Departments</Link></li>
              <li>
                {isSignedIn ? (
                  <Link href="/profile" className="hover:text-brand-ink">
                    Customer Profile
                  </Link>
                ) : (
                  <Link
                    href={pathname && pathname !== '/auth/login' ? buildLoginHref(pathname) : '/auth/login'}
                    onClick={(e) => {
                      e.preventDefault();
                      if (pathname !== '/auth/login') {
                        router.push(buildLoginHref());
                      }
                    }}
                    className="hover:text-brand-ink"
                  >
                    Customer Account
                  </Link>
                )}
              </li>
              <li><Link href="/orders" className="hover:text-brand-ink">Track Shipment</Link></li>
            </ul>
          </div>
        </div>

        <div className="mt-10 flex flex-col items-center justify-between gap-4 border-t border-brand-border pt-6 text-xs text-brand-muted sm:flex-row">
          <p>© {new Date().getFullYear()} Clickcart. Built for speed, clarity, and trust.</p>
          <p>All prices in Indian Rupees (INR ₹) · Powered by Razorpay</p>
        </div>
      </div>
    </footer>
  );
}
