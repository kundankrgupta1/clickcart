'use client';

import React, { useEffect } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { Skeleton } from '@/components/ui/primitives';
import { buildLoginHref, getCurrentRelativeUrl } from '@/lib/auth-redirect';

/**
 * Guards customer-only routes (Wishlist, Cart, Checkout) from unauthenticated access.
 */
export function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const { user, token, isReady } = useAuth();
  const isSignedIn = Boolean(user && token);

  useEffect(() => {
    if (isReady && !isSignedIn) {
      const target = typeof window !== 'undefined' ? getCurrentRelativeUrl() : pathname;
      router.replace(buildLoginHref(target));
    }
  }, [isReady, isSignedIn, pathname, router]);

  if (!isReady || !isSignedIn) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6" aria-busy="true">
        <Skeleton className="h-9 w-56 rounded-lg" />
        <div className="mt-6 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-64 rounded-2xl" />
          ))}
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
