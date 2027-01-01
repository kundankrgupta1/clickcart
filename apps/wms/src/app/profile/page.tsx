'use client';

import { Avatar } from '@/components/Avatar';
import { Button } from '@/components/ui/button';
import { ErrorNote, Field, inputClass, SuccessNote } from '@/components/ui/form';
import { Badge, Card, Skeleton } from '@/components/ui/primitives';
import { useWmsAuth } from '@/context/AuthContext';
import { changePassword, fetchProfile, updateProfile } from '@/lib/api';
import { fmtDate, fmtDateTime, ROLE_DUTY, ROLE_LABEL } from '@/lib/format';
import { useAction, useLoad } from '@/lib/useLoad';
import { KeyRound, LogOut, Save } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';

export default function ProfilePage() {
    const router = useRouter();
    const { me, token, setSession, logout } = useWmsAuth();
    const { data: profile, error, setData } = useLoad(fetchProfile, []);

    // ---- details form
    const save = useAction();
    const [name, setName] = useState('');
    const [phone, setPhone] = useState('');
    const [saved, setSaved] = useState<string | null>(null);
    useEffect(() => {
        if (profile) {
            setName(profile.name);
            setPhone(profile.phone ?? '');
        }
    }, [profile]);
    const dirty = !!profile && (name.trim() !== profile.name || phone.trim() !== (profile.phone ?? ''));

    const onSave = async (e: React.FormEvent) => {
        e.preventDefault();
        setSaved(null);
        if (name.trim().length < 2) {
            save.setError('Name must be at least 2 characters.');
            return;
        }
        const next = await save.run((t) => updateProfile(t, { name: name.trim(), phone: phone.trim() || null }));
        if (next) {
            setData(next);
            if (me && token) setSession(token, { ...me, name: next.name }); // header avatar updates at once
            setSaved('Profile updated.');
        }
    };

    // ---- password form
    const pw = useAction();
    const [current, setCurrent] = useState('');
    const [next, setNext] = useState('');
    const [confirm, setConfirm] = useState('');
    const [pwDone, setPwDone] = useState<string | null>(null);

    const onChangePassword = async (e: React.FormEvent) => {
        e.preventDefault();
        setPwDone(null);
        if (!/^(?=.*[A-Za-z])(?=.*\d).{8,72}$/.test(next)) return pw.setError('New password needs at least 8 characters, with a letter and a number.');
        if (next !== confirm) return pw.setError('New password and confirmation do not match.');
        const res = await pw.run((t) => changePassword(t, { currentPassword: current, newPassword: next }));
        if (res) {
            // Sessions from before the change stop working: keep this one with the new token.
            if (res.accessToken && me) setSession(res.accessToken, me);
            setCurrent('');
            setNext('');
            setConfirm('');
            setPwDone('Password changed. You were signed out on your other devices.');
        }
    };

    const role = profile?.role ?? me?.role;

    return (
        <div className="mx-auto max-w-3xl">
            <div className="mb-3">
                <ErrorNote message={error} />
            </div>

            <Card className="mb-4 p-5">
                {!profile && !me ? (
                    <Skeleton className="h-16 w-full" />
                ) : (
                    <div className="flex flex-wrap items-center gap-4">
                        <Avatar name={profile?.name ?? me?.name ?? ''} size="lg" />
                        <div className="min-w-0 flex-1">
                            <p className="truncate text-lg font-extrabold text-brand-ink">{profile?.name ?? me?.name}</p>
                            <p className="truncate text-sm text-brand-muted">{profile?.email ?? me?.email}</p>
                            {role && (
                                <Badge variant="accent" className="mt-1.5">
                                    {ROLE_LABEL[role]}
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

                <dl className="mt-5 grid gap-4 border-t border-brand-border pt-4 text-sm sm:grid-cols-2">
                    <Detail label="Warehouse">
                        {profile?.warehouse
                            ? `${profile.warehouse.code} · ${profile.warehouse.name}, ${profile.warehouse.city}`
                            : me
                                ? `${me.warehouseCode} · ${me.warehouseName}, ${me.warehouseCity}`
                                : '—'}
                    </Detail>
                    <Detail label="Responsibilities">{role ? ROLE_DUTY[role] : '—'}</Detail>
                    <Detail label="Member since">{profile ? fmtDate(profile.createdAt) : '—'}</Detail>
                    <Detail label="Last sign-in">{profile ? fmtDateTime(profile.lastLoginAt) : '—'}</Detail>
                </dl>
            </Card>

            <div className="grid gap-4 md:grid-cols-2">
                <Card className="p-5">
                    <h2 className="text-sm font-bold text-brand-ink">Personal details</h2>
                    <form onSubmit={onSave} className="mt-4 space-y-3">
                        <Field label="Full name" htmlFor="pf-name">
                            <input id="pf-name" className={inputClass} value={name} onChange={(e) => setName(e.target.value)} maxLength={160} autoComplete="name" required />
                        </Field>
                        <Field label="Phone" htmlFor="pf-phone" hint="Optional. Visible to your manager.">
                            <input id="pf-phone" className={inputClass} value={phone} onChange={(e) => setPhone(e.target.value)} maxLength={30} autoComplete="tel" inputMode="tel" />
                        </Field>
                        <Field label="Email" htmlFor="pf-email" hint="Used to sign in. Ask your manager to change it.">
                            <input id="pf-email" className={`${inputClass} bg-brand-subtle text-brand-muted`} value={profile?.email ?? me?.email ?? ''} readOnly />
                        </Field>
                        <ErrorNote message={save.error} />
                        <SuccessNote message={saved} />
                        <Button type="submit" size="sm" disabled={!dirty || save.busy}>
                            <Save className="h-3.5 w-3.5" aria-hidden="true" /> {save.busy ? 'Saving…' : 'Save changes'}
                        </Button>
                    </form>
                </Card>

                <Card className="p-5">
                    <h2 className="text-sm font-bold text-brand-ink">Change password</h2>
                    <form onSubmit={onChangePassword} className="mt-4 space-y-3">
                        <Field label="Current password" htmlFor="pw-current">
                            <input id="pw-current" type="password" className={inputClass} value={current} onChange={(e) => setCurrent(e.target.value)} autoComplete="current-password" required />
                        </Field>
                        <Field label="New password" htmlFor="pw-new" hint="At least 8 characters.">
                            <input id="pw-new" type="password" className={inputClass} value={next} onChange={(e) => setNext(e.target.value)} autoComplete="new-password" minLength={8} required />
                        </Field>
                        <Field label="Confirm new password" htmlFor="pw-confirm">
                            <input id="pw-confirm" type="password" className={inputClass} value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" minLength={8} required />
                        </Field>
                        <ErrorNote message={pw.error} />
                        <SuccessNote message={pwDone} />
                        <Button type="submit" size="sm" disabled={pw.busy || !current || !next || !confirm}>
                            <KeyRound className="h-3.5 w-3.5" aria-hidden="true" /> {pw.busy ? 'Updating…' : 'Update password'}
                        </Button>
                    </form>
                </Card>
            </div>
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
