'use client';

import { Button } from '@/components/ui/button';
import {
    CodeInput,
    errorText,
    Field,
    inputClass,
    Notice,
    PASSWORD_HELP,
    PASSWORD_RULE,
    PasswordChecks,
    PasswordInput,
    useCountdown,
} from '@/components/auth/AuthUi';
import { useAdminAuth } from '@/context/AuthContext';
import {
    adminLoginRequest,
    fetchSetupStatus,
    requestPasswordReset,
    resetPasswordWithToken,
    SetupStatus,
    verifyPasswordResetCode,
} from '@/lib/api-client';
import { ArrowLeft, ArrowRight, BarChart3, Boxes, KeyRound, Rocket, ShieldCheck, Truck } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import React, { useEffect, useState } from 'react';

type Mode = 'signin' | 'forgot-email' | 'forgot-code' | 'forgot-password';

export default function AdminLoginPage() {
    const router = useRouter();
    const { setSession } = useAdminAuth();

    const [mode, setMode] = useState<Mode>('signin');
    const [status, setStatus] = useState<SetupStatus | null>(null);
    const [banner, setBanner] = useState<{ tone: 'success' | 'info'; text: string } | null>(null);

    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [error, setError] = useState<string | null>(null);
    const [loading, setLoading] = useState(false);

    // Password reset
    const [code, setCode] = useState('');
    const [resetToken, setResetToken] = useState('');
    const [newPassword, setNewPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');
    const [resendAt, setResendAt] = useState(0);
    const resendIn = useCountdown(resendAt);

    useEffect(() => {
        fetchSetupStatus()
            .then(setStatus)
            .catch(() => setStatus(null));
        const params = new URLSearchParams(window.location.search);
        if (params.get('registered') === '1') {
            setBanner({ tone: 'success', text: 'Your business is registered. Sign in with the email and password you just set.' });
            const e = params.get('email');
            if (e) setEmail(e);
        }
    }, []);

    const go = (next: Mode) => {
        setError(null);
        setMode(next);
    };

    const signIn = async (e: React.FormEvent) => {
        e.preventDefault();
        setLoading(true);
        setError(null);
        try {
            const res = await adminLoginRequest(email, password);
            setSession(res.accessToken, res.user);
            router.push('/');
        } catch (err) {
            setError(errorText(err, 'Sign-in failed'));
        } finally {
            setLoading(false);
        }
    };

    const sendCode = async (e?: React.FormEvent) => {
        e?.preventDefault();
        setLoading(true);
        setError(null);
        try {
            const res = await requestPasswordReset(email);
            setResendAt(Date.now() + res.resendAfterSeconds * 1000);
            setCode('');
            setMode('forgot-code');
        } catch (err) {
            setError(errorText(err, 'Could not send the code'));
        } finally {
            setLoading(false);
        }
    };

    const verifyCode = async (e: React.FormEvent) => {
        e.preventDefault();
        setLoading(true);
        setError(null);
        try {
            const res = await verifyPasswordResetCode(email, code);
            setResetToken(res.resetToken);
            setNewPassword('');
            setConfirmPassword('');
            setMode('forgot-password');
        } catch (err) {
            setError(errorText(err, 'That code did not work'));
        } finally {
            setLoading(false);
        }
    };

    const saveNewPassword = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!PASSWORD_RULE.test(newPassword)) return setError(PASSWORD_HELP);
        if (newPassword !== confirmPassword) return setError('The two passwords do not match.');
        setLoading(true);
        setError(null);
        try {
            await resetPasswordWithToken(resetToken, newPassword);
            setResetToken('');
            setPassword('');
            setBanner({ tone: 'success', text: 'Password changed. Sign in with your new password. Other devices have been signed out.' });
            setMode('signin');
        } catch (err) {
            setError(errorText(err, 'Could not change the password'));
        } finally {
            setLoading(false);
        }
    };

    const canRegister = status !== null && !status.registered;
    const businessName = status?.registered ? status.businessName : null;

    return (
        <div className="grid min-h-screen lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)]">
            {/* Brand panel (large screens) */}
            <aside className="relative hidden overflow-hidden bg-[#0f172a] p-12 text-white lg:flex lg:flex-col lg:justify-between">
                <div
                    aria-hidden="true"
                    className="pointer-events-none absolute -right-24 -top-24 h-96 w-96 rounded-full bg-indigo-500/30 blur-3xl"
                />
                <div
                    aria-hidden="true"
                    className="pointer-events-none absolute -bottom-32 -left-16 h-96 w-96 rounded-full bg-emerald-500/20 blur-3xl"
                />
                <div className="relative flex items-center gap-2 text-sm font-semibold text-white/90">
                    <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#ffffff1a] ring-1 ring-white/20">
                        <ShieldCheck className="h-5 w-5" aria-hidden="true" />
                    </span>
                    {businessName ?? 'Clickcart'} · Seller Console
                </div>
                <div className="relative max-w-md">
                    <h2 className="text-3xl font-extrabold leading-tight">Run your store, orders and warehouses from one place.</h2>
                    <ul className="mt-8 space-y-4 text-sm text-white/80">
                        {[
                            { icon: Boxes, text: 'Catalogue, pricing, GST and stock across every warehouse' },
                            { icon: Truck, text: 'Orders, shipments and courier tracking' },
                            { icon: BarChart3, text: 'Payments, reconciliation and sales reports' },
                        ].map(({ icon: Icon, text }) => (
                            <li key={text} className="flex items-start gap-3">
                                <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-[#ffffff1a]">
                                    <Icon className="h-4 w-4" aria-hidden="true" />
                                </span>
                                {text}
                            </li>
                        ))}
                    </ul>
                </div>
                <p className="relative text-xs text-white/50">Access is limited to authorised administrators. Activity is logged.</p>
            </aside>

            {/* Form panel */}
            <section className="flex items-center justify-center px-4 py-12 sm:px-8">
                <div className="w-full max-w-md">
                    <div className="mb-6 flex items-center gap-2 text-brand-primary lg:hidden">
                        <ShieldCheck className="h-5 w-5" aria-hidden="true" />
                        <span className="text-xs font-bold uppercase tracking-wider">{businessName ?? 'Clickcart'} · Admin</span>
                    </div>

                    <div className="rounded-2xl border border-brand-border bg-white p-6 shadow-sm sm:p-8">
                        {mode === 'signin' && (
                            <>
                                <h1 className="text-2xl font-extrabold text-brand-ink">Sign in</h1>
                                <div className="mt-5 space-y-3">
                                    {banner && <Notice tone={banner.tone}>{banner.text}</Notice>}
                                    {error && <Notice tone="error">{error}</Notice>}
                                </div>
                                <form onSubmit={signIn} className="mt-5 space-y-4" noValidate={false}>
                                    <Field id="adm-email" label="Email">
                                        <input
                                            id="adm-email"
                                            type="email"
                                            required
                                            autoComplete="username"
                                            value={email}
                                            onChange={(e) => setEmail(e.target.value)}
                                            className={inputClass}
                                            placeholder="you@business.com"
                                        />
                                    </Field>
                                    <div>
                                        <div className="mb-1 flex items-center justify-between">
                                            <label htmlFor="adm-pwd" className="text-xs font-semibold text-brand-ink">
                                                Password
                                            </label>
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    setBanner(null);
                                                    go('forgot-email');
                                                }}
                                                className="text-xs font-semibold text-brand-primary hover:underline"
                                            >
                                                Forgot password?
                                            </button>
                                        </div>
                                        <PasswordInput id="adm-pwd" value={password} onChange={setPassword} autoComplete="current-password" />
                                    </div>
                                    <Button type="submit" disabled={loading} className="w-full" size="lg">
                                        {loading ? 'Signing in…' : 'Sign in'}
                                    </Button>
                                </form>
                            </>
                        )}

                        {mode === 'forgot-email' && (
                            <>
                                <BackLink onClick={() => go('signin')} />
                                <h1 className="mt-3 flex items-center gap-2 text-2xl font-extrabold text-brand-ink">
                                    <KeyRound className="h-5 w-5 text-brand-primary" aria-hidden="true" /> Reset password
                                </h1>
                                <p className="mt-1 text-sm text-brand-muted">
                                    Enter your email. If it has an account, we will email to reset.
                                </p>
                                {error && <div className="mt-4"><Notice tone="error">{error}</Notice></div>}
                                <form onSubmit={sendCode} className="mt-5 space-y-4">
                                    <Field id="fp-email" label="Email">
                                        <input
                                            id="fp-email"
                                            type="email"
                                            required
                                            autoComplete="username"
                                            value={email}
                                            onChange={(e) => setEmail(e.target.value)}
                                            className={inputClass}
                                        />
                                    </Field>
                                    <Button type="submit" disabled={loading || !email} className="w-full" size="lg">
                                        {loading ? 'Sending…' : 'Send code'}
                                    </Button>
                                </form>
                            </>
                        )}

                        {mode === 'forgot-code' && (
                            <>
                                <BackLink onClick={() => go('forgot-email')} label="Change email" />
                                <h1 className="mt-3 text-2xl font-extrabold text-brand-ink">Check your email</h1>
                                <p className="mt-1 text-sm text-brand-muted">
                                    If <strong className="text-brand-ink">{email}</strong> has an admin account, a 6-digit code is on its way. It
                                    expires in 10 minutes.
                                </p>
                                {error && <div className="mt-4"><Notice tone="error">{error}</Notice></div>}
                                <form onSubmit={verifyCode} className="mt-5 space-y-4">
                                    <Field id="fp-code" label="Code">
                                        <CodeInput id="fp-code" value={code} onChange={setCode} />
                                    </Field>
                                    <Button type="submit" disabled={loading || code.length !== 6} className="w-full" size="lg">
                                        {loading ? 'Checking…' : 'Continue'}
                                    </Button>
                                </form>
                                <p className="mt-4 text-center text-xs text-brand-muted">
                                    No email? Check spam, or{' '}
                                    <button
                                        type="button"
                                        onClick={() => sendCode()}
                                        disabled={resendIn > 0 || loading}
                                        className="font-semibold text-brand-primary hover:underline disabled:cursor-not-allowed disabled:text-brand-muted disabled:no-underline"
                                    >
                                        {resendIn > 0 ? `send a new code in ${resendIn}s` : 'send a new code'}
                                    </button>
                                </p>
                            </>
                        )}

                        {mode === 'forgot-password' && (
                            <>
                                <h1 className="text-2xl font-extrabold text-brand-ink">Choose a new password</h1>
                                <p className="mt-1 text-sm text-brand-muted">You will be signed out on every other device.</p>
                                {error && <div className="mt-4"><Notice tone="error">{error}</Notice></div>}
                                <form onSubmit={saveNewPassword} className="mt-5 space-y-4">
                                    <Field id="fp-new" label="New password">
                                        <PasswordInput id="fp-new" value={newPassword} onChange={setNewPassword} autoComplete="new-password" />
                                    </Field>
                                    <Field id="fp-confirm" label="Confirm new password">
                                        <PasswordInput
                                            id="fp-confirm"
                                            value={confirmPassword}
                                            onChange={setConfirmPassword}
                                            autoComplete="new-password"
                                            invalid={confirmPassword.length > 0 && confirmPassword !== newPassword}
                                        />
                                    </Field>
                                    <PasswordChecks value={newPassword} confirm={confirmPassword} />
                                    <Button type="submit" disabled={loading} className="w-full" size="lg">
                                        {loading ? 'Saving…' : 'Save new password'}
                                    </Button>
                                </form>
                            </>
                        )}
                    </div>

                    {canRegister && mode === 'signin' && (
                        <div className="mt-4 rounded-2xl border border-dashed border-brand-primary/40 bg-brand-primary/5 p-5">
                            <div className="flex items-start gap-3">
                                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-brand-primary text-white">
                                    <Rocket className="h-4 w-4" aria-hidden="true" />
                                </span>
                                <div className="min-w-0 flex-1">
                                    <p className="text-sm font-bold text-brand-ink">New here? Register your business</p>
                                    <p className="mt-0.5 text-xs text-brand-muted">
                                        Set up the administrator account and business details for this store. Takes about 3 minutes.
                                    </p>
                                    <Link
                                        href="/onboarding"
                                        className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-brand-primary px-4 py-2 text-sm font-semibold text-white hover:opacity-90"
                                    >
                                        Get started <ArrowRight className="h-4 w-4" aria-hidden="true" />
                                    </Link>
                                </div>
                            </div>
                        </div>
                    )}
                </div>
            </section>
        </div>
    );
}

function BackLink({ onClick, label = 'Back to sign in' }: { onClick: () => void; label?: string }) {
    return (
        <button type="button" onClick={onClick} className="inline-flex items-center gap-1 text-xs font-semibold text-brand-muted hover:text-brand-ink">
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" /> {label}
        </button>
    );
}
