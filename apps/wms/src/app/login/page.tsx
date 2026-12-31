'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Eye, EyeOff, Warehouse } from 'lucide-react';
import { login } from '@/lib/api';
import { useWmsAuth } from '@/context/AuthContext';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/primitives';
import { ErrorNote, Field, inputClass } from '@/components/ui/form';

export default function LoginPage() {
  const router = useRouter();
  const { me, ready, setSession } = useWmsAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (ready && me) router.replace('/');
  }, [ready, me, router]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await login(email.trim(), password);
      setSession(res.token, res.me);
      router.push('/');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign-in failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center px-4 py-12">
      <Card className="w-full max-w-md p-6 sm:p-8">
        <div className="flex items-center gap-2 text-brand-primary">
          <Warehouse className="h-5 w-5" aria-hidden="true" />
          <span className="text-xs font-bold uppercase tracking-wider">Warehouse Management System</span>
        </div>
        <h1 className="mt-2 text-2xl font-extrabold text-brand-ink">Staff sign in</h1>
        <p className="mt-1 text-xs text-brand-muted">
          Use the work account your warehouse manager created for you.
        </p>

        <form onSubmit={submit} className="mt-5 space-y-4">
          <ErrorNote message={error} />
          <Field label="Work email" htmlFor="email">
            <input
              id="email"
              type="email"
              required
              autoComplete="username"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className={inputClass}
            />
          </Field>
          <Field label="Password" htmlFor="password">
            <div className="relative">
              <input
                id="password"
                type={show ? 'text' : 'password'}
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className={`${inputClass} pr-10`}
              />
              <button
                type="button"
                aria-pressed={show}
                aria-label={show ? 'Hide password' : 'Show password'}
                onClick={() => setShow(!show)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-brand-ink"
              >
                {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </Field>
          <Button type="submit" disabled={loading} className="w-full">
            {loading ? 'Signing in...' : 'Sign in'}
          </Button>
        </form>
      </Card>
    </div>
  );
}
