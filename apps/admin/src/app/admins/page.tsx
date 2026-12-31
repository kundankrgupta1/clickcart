'use client';

import { Button } from '@/components/ui/button';
import { Badge, Card, Skeleton } from '@/components/ui/primitives';
import { useAdminAuth } from '@/context/AuthContext';
import { CentralAdminAccount, fetchAdminAccounts, resetAdminAccountPassword } from '@/lib/api-client';
import { KeyRound } from 'lucide-react';
import Link from 'next/link';
import React, { useCallback, useEffect, useState } from 'react';

const inputCls = 'mt-1 h-9 w-full rounded-lg border border-brand-border bg-white px-3 text-sm';
const labelCls = 'block text-xs font-semibold text-brand-muted';

/**
 * Central admin accounts (SUPER_ADMIN only). A Super Admin can set a temporary password for
 * another admin who has forgotten theirs. Every reset is written to the audit log.
 * Warehouse staff passwords are reset from the warehouse's team panel.
 */

const PASSWORD_RULE = /^(?=.*[A-Za-z])(?=.*\d).{8,72}$/;
const errMsg = (e: unknown, f: string) => (e instanceof Error ? e.message : f);
const fmt = (d: string | null) => (d ? new Date(d).toLocaleString() : 'Never');

export default function AdminAccountsPage() {
    const { token, user } = useAdminAuth();
    const isSuper = user?.role === 'SUPER_ADMIN';
    const [rows, setRows] = useState<CentralAdminAccount[] | null>(null);
    const [notice, setNotice] = useState<{ type: 'ok' | 'err'; msg: string } | null>(null);
    const [target, setTarget] = useState<CentralAdminAccount | null>(null);
    const [pwd, setPwd] = useState({ a: '', b: '' });
    const [busy, setBusy] = useState(false);

    const load = useCallback(async () => {
        try {
            setRows(await fetchAdminAccounts(token));
        } catch (e) {
            setNotice({ type: 'err', msg: errMsg(e, 'Unable to load admin accounts') });
        }
    }, [token]);

    useEffect(() => {
        if (token && isSuper) void load();
    }, [token, isSuper, load]);

    const problem = !pwd.a
        ? ''
        : !PASSWORD_RULE.test(pwd.a)
          ? 'Use 8 to 72 characters with at least one letter and one number.'
          : pwd.b && pwd.a !== pwd.b
            ? 'The two passwords do not match.'
            : '';

    const submit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!target || problem || pwd.a !== pwd.b) return;
        setBusy(true);
        try {
            await resetAdminAccountPassword(target.id, pwd.a, token);
            setNotice({ type: 'ok', msg: `Password reset for ${target.name}. Share it with them securely and ask them to change it after signing in.` });
            setTarget(null);
            setPwd({ a: '', b: '' });
        } catch (err) {
            setNotice({ type: 'err', msg: errMsg(err, 'Unable to reset the password') });
        } finally {
            setBusy(false);
        }
    };

    if (user && !isSuper) {
        return (
            <Card className="p-6 text-sm text-brand-muted">
                Only a Super Admin can manage admin accounts. To change your own password, open your{' '}
                <Link href="/profile" className="font-semibold text-brand-primary hover:underline">profile</Link>.
            </Card>
        );
    }

    return (
        <div className="space-y-6">
            <div>
                <h1 className="text-2xl font-extrabold tracking-tight text-brand-ink">Admin accounts</h1>
                <p className="mt-1 max-w-2xl text-sm text-brand-muted">
                    Super Admins and Admins of this console. If an admin has forgotten their password, set a temporary one here and
                    share it with them securely. Each reset is recorded in the audit log. To change your own password, use your{' '}
                    <Link href="/profile" className="font-semibold text-brand-primary hover:underline">profile</Link>.
                </p>
            </div>

            {notice && (
                <div role="status" className={`rounded-xl border px-4 py-3 text-sm font-medium ${notice.type === 'ok' ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-amber-200 bg-amber-50 text-amber-900'}`}>
                    {notice.msg}
                </div>
            )}

            <Card className="overflow-x-auto p-0">
                <table className="w-full text-left text-sm">
                    <caption className="sr-only">Admin accounts</caption>
                    <thead className="border-b border-brand-border bg-slate-50 text-xs uppercase tracking-wider text-brand-muted">
                        <tr>
                            <th scope="col" className="px-4 py-3">Name</th>
                            <th scope="col" className="px-4 py-3">Email</th>
                            <th scope="col" className="px-4 py-3">Role</th>
                            <th scope="col" className="px-4 py-3">Status</th>
                            <th scope="col" className="px-4 py-3">Last sign-in</th>
                            <th scope="col" className="px-4 py-3"><span className="sr-only">Actions</span></th>
                        </tr>
                    </thead>
                    <tbody>
                        {!rows ? (
                            <tr><td colSpan={6} className="p-4"><Skeleton className="h-8 w-full" /></td></tr>
                        ) : (
                            rows.map((a) => (
                                <tr key={a.id} className="border-b border-brand-border last:border-0">
                                    <td className="px-4 py-3 font-semibold text-brand-ink">{a.name}{a.id === user?.id ? ' (you)' : ''}</td>
                                    <td className="px-4 py-3">{a.email}</td>
                                    <td className="px-4 py-3"><Badge>{a.role === 'SUPER_ADMIN' ? 'Super Admin' : 'Admin'}</Badge></td>
                                    <td className="px-4 py-3">{a.isActive ? 'Active' : 'Inactive'}</td>
                                    <td className="px-4 py-3 text-brand-muted">{fmt(a.lastLoginAt)}</td>
                                    <td className="px-4 py-3 text-right">
                                        {a.id === user?.id ? (
                                            <Link href="/profile" className="text-xs font-semibold text-brand-primary hover:underline">Change my password</Link>
                                        ) : (
                                            <Button size="sm" variant="outline" disabled={busy} onClick={() => { setTarget(a); setPwd({ a: '', b: '' }); setNotice(null); }} aria-label={`Reset password for ${a.name}`}>
                                                <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
                                                Reset password
                                            </Button>
                                        )}
                                    </td>
                                </tr>
                            ))
                        )}
                    </tbody>
                </table>
            </Card>

            {target && (
                <Card className="max-w-lg p-5">
                    <form onSubmit={submit} className="space-y-4" aria-labelledby="reset-title">
                        <h2 id="reset-title" className="text-lg font-bold text-brand-ink">Reset password for {target.name}</h2>
                        <p className="text-sm text-brand-muted">{target.email}. Their current password stops working at once.</p>
                        <div>
                            <label htmlFor="new-pwd" className={labelCls}>New temporary password</label>
                            <input id="new-pwd" type="password" autoComplete="new-password" required value={pwd.a} onChange={(e) => setPwd({ ...pwd, a: e.target.value })} className={inputCls} aria-describedby="pwd-help" />
                            <p id="pwd-help" className="mt-1 text-xs text-brand-muted">8 to 72 characters, with at least one letter and one number.</p>
                        </div>
                        <div>
                            <label htmlFor="new-pwd-2" className={labelCls}>Type it again</label>
                            <input id="new-pwd-2" type="password" autoComplete="new-password" required value={pwd.b} onChange={(e) => setPwd({ ...pwd, b: e.target.value })} className={inputCls} />
                        </div>
                        {problem && <p role="alert" className="text-sm font-medium text-amber-800">{problem}</p>}
                        <div className="flex gap-2">
                            <Button type="submit" disabled={busy || !!problem || !pwd.a || pwd.a !== pwd.b}>{busy ? 'Resetting…' : 'Reset password'}</Button>
                            <Button type="button" variant="ghost" onClick={() => setTarget(null)}>Cancel</Button>
                        </div>
                    </form>
                </Card>
            )}
        </div>
    );
}
