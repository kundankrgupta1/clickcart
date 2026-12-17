'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Eye, EyeOff, ShieldCheck } from 'lucide-react';
import { adminLoginRequest } from '@/lib/api-client';
import { useAdminAuth } from '@/context/AuthContext';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/primitives';

export default function AdminLoginPage() {
  const router = useRouter();
  const { setSession } = useAdminAuth();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await adminLoginRequest(email, password);
      setSession(res.accessToken, res.user);
      router.push('/');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center px-4 py-12">
      <Card className="w-full max-w-md p-6 sm:p-8">
        <div className="flex items-center gap-2 text-brand-primary">
          <ShieldCheck className="h-5 w-5" aria-hidden="true" />
          <span className="text-xs font-bold uppercase tracking-wider">
            Dedicated Admin Portal
          </span>
        </div>

        <h1 className="mt-2 text-2xl font-extrabold text-brand-ink">
          Seller Operations Sign In
        </h1>
        <p className="mt-1 text-xs text-brand-muted">
          Restricted to <code>ADMIN</code> role accounts.
        </p>

        {error && (
          <div role="alert" className="mt-4 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div>
            <label htmlFor="adm-email" className="block text-xs font-semibold text-brand-muted">
              Admin Email
            </label>
            <input
              id="adm-email"
              type="email"
              required
              autoComplete="username"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="mt-1 h-11 w-full rounded-lg border border-brand-border px-3 text-sm"
            />
          </div>

          <div>
            <label htmlFor="adm-pwd" className="block text-xs font-semibold text-brand-muted">
              Password
            </label>
            <div className="relative mt-1">
              <input
                id="adm-pwd"
                type={showPassword ? 'text' : 'password'}
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="h-11 w-full rounded-lg border border-brand-border pl-3 pr-10 text-sm"
              />
              <button
                type="button"
                aria-pressed={showPassword}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                onClick={() => setShowPassword(!showPassword)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-brand-ink"
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          <Button type="submit" disabled={loading} className="w-full">
            {loading ? 'Verifying Admin Role...' : 'Sign In to Seller Console'}
          </Button>
        </form>
      </Card>
    </div>
  );
}
