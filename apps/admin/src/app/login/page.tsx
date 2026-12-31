'use client';

import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/primitives';
import { useAdminAuth } from '@/context/AuthContext';
import { adminLoginRequest } from '@/lib/api-client';
import { Eye, EyeOff, ShieldCheck } from 'lucide-react';
import { useRouter } from 'next/navigation';
import React, { useState } from 'react';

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
                        Clickcart Admin Portal
                    </span>
                </div>

                <h1 className="mt-2 text-2xl font-extrabold text-brand-ink">
                    Seller Operations Sign In
                </h1>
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
                        <details className="mt-2 text-xs text-brand-muted">
                            <summary className="cursor-pointer font-semibold text-brand-primary hover:underline">Forgot password?</summary>
                            <div className="mt-2 space-y-1.5 rounded-lg border border-brand-border bg-slate-50 p-3 leading-relaxed">
                                <p>
                                    Ask a Super Admin to reset it from <strong>Admin Accounts</strong> in this console. They will give you a
                                    temporary password; change it on your profile after you sign in.
                                </p>
                                <p>
                                    If no Super Admin can sign in, someone with server access can run{' '}
                                    <code className="rounded bg-white px-1">npm run admin:reset-password -- --email you@example.com</code> in{' '}
                                    <code className="rounded bg-white px-1">apps/api</code>, with the new password in the{' '}
                                    <code className="rounded bg-white px-1">NEW_ADMIN_PASSWORD</code> environment variable.
                                </p>
                            </div>
                        </details>
                    </div>

                    <Button type="submit" disabled={loading} className="w-full">
                        {loading ? 'Verifying Admin Role...' : 'Sign In to Seller Console'}
                    </Button>
                </form>
            </Card>
        </div>
    );
}
