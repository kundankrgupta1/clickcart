'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Eye, EyeOff, Lock } from 'lucide-react';
import { loginRequest, registerRequest } from '@/lib/api-client';
import { resolvePostLoginRedirect } from '@/lib/auth-redirect';
import { useAuth } from '@/context/AuthContext';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/primitives';

export default function LoginPage() {
  const router = useRouter();
  const { user, setSession, logout } = useAuth();

  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [redirectTo, setRedirectTo] = useState('/');

  useEffect(() => {
    setRedirectTo(resolvePostLoginRedirect());
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res =
        mode === 'login'
          ? await loginRequest(email, password)
          : await registerRequest({ email, password, fullName });
      const target = resolvePostLoginRedirect(true);
      setSession(res.accessToken, res.user);
      router.replace(target);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Authentication failed',
      );
    } finally {
      setLoading(false);
    }
  };

  if (user) {
    return (
      <div className="mx-auto max-w-md px-4 py-16">
        <Card className="p-6 text-center">
          <h1 className="text-xl font-bold text-brand-ink">Signed in as {user.fullName}</h1>
          <p className="mt-1 text-sm text-brand-muted">
            {user.email}
          </p>
          <div className="mt-6 flex flex-col gap-2.5">
            <Button onClick={() => router.replace(redirectTo)}>
              {redirectTo === '/' ? 'Back to Home' : 'Return to Page'}
            </Button>
            <Button variant="outline" onClick={logout}>
              Sign Out
            </Button>
          </div>
        </Card>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-md px-4 py-14">
      <Card className="p-6 sm:p-8">
        <h1 className="mt-2 text-2xl font-extrabold text-brand-ink">
          {mode === 'login' ? 'Sign in to Clickcart' : 'Create an account'}
        </h1>

        {error && (
          <div role="alert" className="mt-4 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          {mode === 'register' && (
            <div>
              <label htmlFor="auth-name" className="block text-xs font-semibold text-brand-muted">
                Full Name
              </label>
              <input
                id="auth-name"
                type="text"
                required
                autoComplete="name"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="mt-1 h-11 w-full rounded-lg border border-brand-border px-3 text-sm"
              />
            </div>
          )}

          <div>
            <label htmlFor="auth-email" className="block text-xs font-semibold text-brand-muted">
              Email
            </label>
            <input
              id="auth-email"
              type="email"
              required
              autoComplete="username"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="mt-1 h-11 w-full rounded-lg border border-brand-border px-3 text-sm"
            />
          </div>

          <div>
            <label htmlFor="auth-pwd" className="block text-xs font-semibold text-brand-muted">
              Password
            </label>
            <div className="relative mt-1">
              <input
                id="auth-pwd"
                type={showPassword ? 'text' : 'password'}
                required
                minLength={8}
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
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
            {loading ? 'Authenticating...' : mode === 'login' ? 'Sign In' : 'Create Account'}
          </Button>
        </form>

        <div className="mt-5 border-t border-brand-border pt-4 text-center text-xs text-brand-muted">
          {mode === 'login' ? (
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setEmail('');
                setPassword('');
              }}
              className="font-semibold text-brand-primary hover:underline"
            >
              Need an account? Register as Customer
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setMode('login')}
              className="font-semibold text-brand-primary hover:underline"
            >
              Already have an account? Sign in
            </button>
          )}
        </div>
      </Card>
    </div>
  );
}
