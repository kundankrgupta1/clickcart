'use client';

import { Avatar } from '@/components/Avatar';
import { Button } from '@/components/ui/button';
import { Badge, Card, Skeleton } from '@/components/ui/primitives';
import { useAdminAuth } from '@/context/AuthContext';
import { CodeInput, PASSWORD_HELP, PASSWORD_RULE, PasswordChecks, useCountdown } from '@/components/auth/AuthUi';
import {
    AdminProfile,
    changeAdminPassword,
    confirmEmailChange,
    fetchAdminProfile,
    requestEmailChange,
    updateAdminProfile,
} from '@/lib/api-client';
import { KeyRound, LogOut, Mail, Save, ShieldCheck } from 'lucide-react';
import { useRouter } from 'next/navigation';
import React, { useEffect, useState } from 'react';

const ROLE_LABEL: Record<string, string> = { SUPER_ADMIN: 'Super Admin', ADMIN: 'Admin' };
const ROLE_SCOPE: Record<string, string> = {
    SUPER_ADMIN: 'Full access to catalogue, orders, warehouses, banners and reports.',
    ADMIN: 'Manages catalogue, orders, warehouses, banners and reports.',
};
const inputClass =
    'h-10 w-full rounded-lg border border-brand-border bg-white px-3 text-sm text-brand-ink placeholder:text-slate-400 focus:border-brand-primary focus:outline-none';
const DATE = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
const DATE_TIME = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });
const fmt = (f: Intl.DateTimeFormat, v: string | null | undefined) => (v ? f.format(new Date(v)) : '—');

export default function AdminProfilePage() {
    const router = useRouter();
    const { user, token, setSession, logout } = useAdminAuth();
    const [profile, setProfile] = useState<AdminProfile | null>(null);
    const [loadError, setLoadError] = useState<string | null>(null);

    useEffect(() => {
        if (!token) return;
        fetchAdminProfile(token)
            .then(setProfile)
            .catch((e: Error) => setLoadError(e.message));
    }, [token]);

    // ---- details form
    const [name, setName] = useState('');
    const [phone, setPhone] = useState('');
    const [saving, setSaving] = useState(false);
    const [saveMsg, setSaveMsg] = useState<{ ok: boolean; text: string } | null>(null);
    useEffect(() => {
        if (profile) {
            setName(profile.name);
            setPhone(profile.phone ?? '');
        }
    }, [profile]);
    const dirty = !!profile && (name.trim() !== profile.name || phone.trim() !== (profile.phone ?? ''));

    const onSave = async (e: React.FormEvent) => {
        e.preventDefault();
        if (name.trim().length < 2) return setSaveMsg({ ok: false, text: 'Name must be at least 2 characters.' });
        setSaving(true);
        setSaveMsg(null);
        try {
            const next = await updateAdminProfile({ name: name.trim(), phone: phone.trim() || null }, token);
            setProfile(next);
            if (user && token) setSession(token, { ...user, name: next.name });
            setSaveMsg({ ok: true, text: 'Profile updated.' });
        } catch (err) {
            setSaveMsg({ ok: false, text: err instanceof Error ? err.message : 'Could not save' });
        } finally {
            setSaving(false);
        }
    };

    // ---- password form
    const [current, setCurrent] = useState('');
    const [next, setNext] = useState('');
    const [confirm, setConfirm] = useState('');
    const [pwBusy, setPwBusy] = useState(false);
    const [pwMsg, setPwMsg] = useState<{ ok: boolean; text: string } | null>(null);

    const onChangePassword = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!PASSWORD_RULE.test(next)) return setPwMsg({ ok: false, text: PASSWORD_HELP });
        if (next !== confirm) return setPwMsg({ ok: false, text: 'New password and confirmation do not match.' });
        setPwBusy(true);
        setPwMsg(null);
        try {
            const res = await changeAdminPassword({ currentPassword: current, newPassword: next }, token);
            // The old session token stops working once the password changes: keep this tab signed in with the new one.
            if (res.accessToken && user) setSession(res.accessToken, user);
            setCurrent('');
            setNext('');
            setConfirm('');
            setPwMsg({ ok: true, text: 'Password changed. You were signed out on your other devices.' });
        } catch (err) {
            setPwMsg({ ok: false, text: err instanceof Error ? err.message : 'Could not change password' });
        } finally {
            setPwBusy(false);
        }
    };

    const displayName = profile?.name ?? user?.name ?? '';
    const role = profile?.role ?? user?.role ?? '';

    return (
        <div className="max-w-4xl">
            
            <Note msg={loadError ? { ok: false, text: loadError } : null} />

            <Card className="mb-4 p-5">
                {!displayName ? (
                    <Skeleton className="h-16 w-full" />
                ) : (
                    <div className="flex flex-wrap items-center gap-4">
                        <Avatar name={displayName} size="lg" />
                        <div className="min-w-0 flex-1">
                            <p className="truncate text-lg font-extrabold text-brand-ink">{displayName}</p>
                            <p className="truncate text-sm text-brand-muted">{profile?.email ?? user?.email}</p>
                            {role && (
                                <Badge variant="accent" className="mt-1.5">
                                    {ROLE_LABEL[role] ?? role}
                                </Badge>
                            )}
                        </div>
                        <Button
                            variant="outline"
                            size="sm"
                            onClick={() => {
                                logout();
                                router.push('/login');
                            }}
                        >
                            <LogOut className="h-3.5 w-3.5" aria-hidden="true" /> Sign out
                        </Button>
                    </div>
                )}
                <dl className="mt-5 grid gap-4 border-t border-brand-border pt-4 text-sm sm:grid-cols-3">
                    <Detail label="Access">{ROLE_SCOPE[role] ?? '—'}</Detail>
                    <Detail label="Member since">{fmt(DATE, profile?.createdAt)}</Detail>
                    <Detail label="Last sign-in">{fmt(DATE_TIME, profile?.lastLoginAt)}</Detail>
                </dl>
            </Card>

            <div className="grid gap-4 md:grid-cols-2">
                <Card className="p-5">
                    <h2 className="text-sm font-bold text-brand-ink">Personal details</h2>
                    <form onSubmit={onSave} className="mt-4 space-y-3">
                        <Field label="Full name" htmlFor="pf-name">
                            <input id="pf-name" className={inputClass} value={name} onChange={(e) => setName(e.target.value)} maxLength={160} autoComplete="name" required />
                        </Field>
                        <Field label="Mobile number" htmlFor="pf-phone" hint="Optional. A 10-digit Indian mobile, saved as +91…">
                            <input id="pf-phone" className={inputClass} value={phone} onChange={(e) => setPhone(e.target.value)} maxLength={30} autoComplete="tel" inputMode="tel" />
                        </Field>
                        <Note msg={saveMsg} />
                        <Button type="submit" size="sm" disabled={!dirty || saving}>
                            <Save className="h-3.5 w-3.5" aria-hidden="true" /> {saving ? 'Saving…' : 'Save changes'}
                        </Button>
                    </form>
                </Card>

                <Card className="p-5">
                    <h2 className="text-sm font-bold text-brand-ink">Change password</h2>
                    <form onSubmit={onChangePassword} className="mt-4 space-y-3">
                        <Field label="Current password" htmlFor="pw-current">
                            <input id="pw-current" type="password" className={inputClass} value={current} onChange={(e) => setCurrent(e.target.value)} autoComplete="current-password" required />
                        </Field>
                        <Field label="New password" htmlFor="pw-new" hint={PASSWORD_HELP}>
                            <input id="pw-new" type="password" className={inputClass} value={next} onChange={(e) => setNext(e.target.value)} autoComplete="new-password" minLength={8} required />
                        </Field>
                        <Field label="Confirm new password" htmlFor="pw-confirm">
                            <input id="pw-confirm" type="password" className={inputClass} value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" minLength={8} required />
                        </Field>
                        {next && <PasswordChecks value={next} confirm={confirm} />}
                        <Note msg={pwMsg} />
                        <Button type="submit" size="sm" disabled={pwBusy || !current || !next || !confirm}>
                            <KeyRound className="h-3.5 w-3.5" aria-hidden="true" /> {pwBusy ? 'Updating…' : 'Update password'}
                        </Button>
                    </form>
                </Card>
            </div>

            {profile && (
                <EmailChangeCard
                    profile={profile}
                    token={token}
                    onChanged={(p) => {
                        setProfile(p);
                        if (user && token) setSession(token, { ...user, email: p.email });
                    }}
                />
            )}
        </div>
    );
}

/** Sign-in email: changed only after a code sent to the new address is entered. */
function EmailChangeCard({ profile, token, onChanged }: { profile: AdminProfile; token: string | null; onChanged: (p: AdminProfile) => void }) {
    const [editing, setEditing] = useState(false);
    const [newEmail, setNewEmail] = useState('');
    const [code, setCode] = useState('');
    const [sent, setSent] = useState(false);
    const [busy, setBusy] = useState(false);
    const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
    const [resendAt, setResendAt] = useState(0);
    const resendIn = useCountdown(resendAt);

    const reset = () => {
        setEditing(false);
        setNewEmail('');
        setCode('');
        setSent(false);
    };

    const send = async (e?: React.FormEvent) => {
        e?.preventDefault();
        setBusy(true);
        setMsg(null);
        try {
            const r = await requestEmailChange(newEmail.trim(), token);
            setSent(true);
            setCode('');
            setResendAt(Date.now() + r.resendAfterSeconds * 1000);
            setMsg({ ok: true, text: r.via === 'log' ? 'Email sending is not configured: the code is in the API log.' : `We sent a 6-digit code to ${newEmail.trim()}.` });
        } catch (err) {
            setMsg({ ok: false, text: err instanceof Error ? err.message : 'Could not send the code' });
        } finally {
            setBusy(false);
        }
    };

    const confirm = async (e: React.FormEvent) => {
        e.preventDefault();
        setBusy(true);
        setMsg(null);
        try {
            const p = await confirmEmailChange(newEmail.trim(), code, token);
            onChanged(p);
            reset();
            setMsg({ ok: true, text: `Your sign-in email is now ${p.email}.` });
        } catch (err) {
            setMsg({ ok: false, text: err instanceof Error ? err.message : 'That code did not work' });
        } finally {
            setBusy(false);
        }
    };

    return (
        <Card className="mt-4 p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                    <h2 className="flex items-center gap-2 text-sm font-bold text-brand-ink">
                        <Mail className="h-4 w-4 text-brand-primary" aria-hidden="true" /> Sign-in email
                    </h2>
                    <p className="mt-1 text-sm text-brand-ink">{profile.email}</p>
                    {profile.emailVerifiedAt && (
                        <p className="mt-0.5 flex items-center gap-1 text-xs text-emerald-700">
                            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" /> Verified {fmt(DATE, profile.emailVerifiedAt)}
                        </p>
                    )}
                </div>
                {!editing && (
                    <Button variant="outline" size="sm" onClick={() => { setEditing(true); setMsg(null); }}>
                        Change email
                    </Button>
                )}
            </div>
            {editing && (
                <div className="mt-4 max-w-md space-y-3">
                    {!sent ? (
                        <form onSubmit={send} className="space-y-3">
                            <Field label="New email" htmlFor="em-new" hint="We will send a code to this address to confirm it.">
                                <input id="em-new" type="email" required className={inputClass} value={newEmail} onChange={(e) => setNewEmail(e.target.value)} autoComplete="email" />
                            </Field>
                            <div className="flex gap-2">
                                <Button type="submit" size="sm" disabled={busy || !newEmail.trim()}>{busy ? 'Sending…' : 'Send code'}</Button>
                                <Button type="button" variant="ghost" size="sm" onClick={reset}>Cancel</Button>
                            </div>
                        </form>
                    ) : (
                        <form onSubmit={confirm} className="space-y-3">
                            <Field label={`Code sent to ${newEmail.trim()}`} htmlFor="em-code">
                                <CodeInput id="em-code" value={code} onChange={setCode} disabled={busy} />
                            </Field>
                            <div className="flex flex-wrap gap-2">
                                <Button type="submit" size="sm" disabled={busy || code.length !== 6}>{busy ? 'Checking…' : 'Confirm new email'}</Button>
                                <Button type="button" variant="outline" size="sm" onClick={() => send()} disabled={busy || resendIn > 0}>
                                    {resendIn > 0 ? `Resend in ${resendIn}s` : 'Resend code'}
                                </Button>
                                <Button type="button" variant="ghost" size="sm" onClick={reset}>Cancel</Button>
                            </div>
                        </form>
                    )}
                </div>
            )}
            <div className="mt-3"><Note msg={msg} /></div>
        </Card>
    );
}

function Field({ label, htmlFor, hint, children }: { label: string; htmlFor: string; hint?: string; children: React.ReactNode }) {
    return (
        <div>
            <label htmlFor={htmlFor} className="block text-xs font-semibold text-brand-muted">
                {label}
            </label>
            <div className="mt-1">{children}</div>
            {hint && <p className="mt-1 text-[11px] text-brand-muted">{hint}</p>}
        </div>
    );
}

function Note({ msg }: { msg: { ok: boolean; text: string } | null }) {
    if (!msg) return null;
    return (
        <div
            role={msg.ok ? 'status' : 'alert'}
            className={`mb-3 rounded-lg border p-3 text-xs ${
                msg.ok ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-red-200 bg-red-50 text-red-700'
            }`}
        >
            {msg.text}
        </div>
    );
}

function Detail({ label, children }: { label: string; children: React.ReactNode }) {
    return (
        <div>
            <dt className="text-xs font-semibold text-brand-muted">{label}</dt>
            <dd className="mt-0.5 text-brand-ink">{children}</dd>
        </div>
    );
}
