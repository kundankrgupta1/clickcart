'use client';

import React, { useEffect, useState } from 'react';
import { ExternalLink, KeyRound, UserPlus, Users, X } from 'lucide-react';
import {
  createWarehouseStaff,
  fetchWarehouseStaff,
  resetWarehouseStaffPassword,
  updateWarehouseStaff,
  WarehouseStaffMember,
  WarehouseStaffRole,
  WMS_URL,
} from '@/lib/api-client';
import { useAdminAuth } from '@/context/AuthContext';
import { Warehouse } from '@/lib/types';
import { Badge, Card } from '@/components/ui/primitives';
import { Button } from '@/components/ui/button';

const ROLE_LABEL: Record<WarehouseStaffRole, string> = {
  MANAGER: 'Manager',
  INVENTORY: 'Inventory',
  PICKER: 'Picker',
  PACKER: 'Packer',
  DISPATCHER: 'Dispatcher',
};
const ROLES = Object.keys(ROLE_LABEL) as WarehouseStaffRole[];
const EMPTY = { fullName: '', email: '', phone: '', password: '', role: 'MANAGER' as WarehouseStaffRole };
const inputCls = 'mt-1 h-10 w-full rounded-lg border border-brand-border px-3 text-sm';

/**
 * Admin view of one warehouse's WMS accounts. Admin appoints the manager(s); the manager
 * then adds pickers, packers etc. from the WMS. Admin can still fix any account here.
 */
export function WarehouseTeamPanel({ warehouse, onClose }: { warehouse: Warehouse; onClose: () => void }) {
  const { token } = useAdminAuth();
  const [staff, setStaff] = useState<WarehouseStaffMember[] | null>(null);
  const [form, setForm] = useState(EMPTY);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; msg: string } | null>(null);

  const load = async () => {
    try {
      setStaff(await fetchWarehouseStaff(warehouse.id, token));
    } catch (err) {
      setNotice({ type: 'err', msg: err instanceof Error ? err.message : 'Unable to load team' });
    }
  };

  useEffect(() => {
    setStaff(null);
    setNotice(null);
    setForm(EMPTY);
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [warehouse.id, token]);

  const run = async (fn: () => Promise<unknown>, okMsg: string) => {
    setBusy(true);
    setNotice(null);
    try {
      await fn();
      setNotice({ type: 'ok', msg: okMsg });
      await load();
      return true;
    } catch (err) {
      setNotice({ type: 'err', msg: err instanceof Error ? err.message : 'Request failed' });
      return false;
    } finally {
      setBusy(false);
    }
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = await run(
      () =>
        createWarehouseStaff(
          warehouse.id,
          {
            fullName: form.fullName.trim(),
            email: form.email.trim(),
            phone: form.phone.trim() || undefined,
            password: form.password,
            role: form.role,
          },
          token,
        ),
      `${form.fullName.trim()} can now sign in to the WMS for ${warehouse.code} as ${ROLE_LABEL[form.role]}. Share the password securely.`,
    );
    if (ok) setForm(EMPTY);
  };

  const resetPassword = (s: WarehouseStaffMember) => {
    const pwd = window.prompt(`New temporary password for ${s.name} (8+ characters, a letter and a number):`);
    if (!pwd) return;
    void run(() => resetWarehouseStaffPassword(warehouse.id, s.id, pwd, token), `Password reset for ${s.name}.`);
  };

  const managers = staff?.filter((s) => s.role === 'MANAGER' && s.isActive).length ?? 0;

  return (
    <Card className="p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-base font-bold text-brand-ink">
            <Users className="h-4 w-4 text-brand-primary" aria-hidden="true" />
            {warehouse.code} team
          </h2>
          <p className="mt-0.5 text-xs text-brand-muted">
            Appoint a manager here (warehouse roles only). Managers add their own inventory, picking, packing and dispatch staff in the{' '}
            <a href={WMS_URL} target="_blank" rel="noreferrer" className="inline-flex items-center gap-0.5 font-semibold text-brand-primary hover:underline">
              WMS <ExternalLink className="h-3 w-3" aria-hidden="true" />
            </a>
            .
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close team panel"
          className="rounded-lg p-1.5 text-brand-muted hover:bg-brand-subtle hover:text-brand-ink"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {notice && (
        <div
          role={notice.type === 'err' ? 'alert' : 'status'}
          className={`mt-4 rounded-xl border px-4 py-3 text-sm font-medium ${
            notice.type === 'ok' ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-red-200 bg-red-50 text-red-800'
          }`}
        >
          {notice.msg}
        </div>
      )}

      {staff && managers === 0 && (
        <p className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          This warehouse has no active manager, so nobody can add staff or run it in the WMS yet.
        </p>
      )}

      <div className="mt-4 overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-brand-border text-[11px] uppercase text-brand-muted">
            <tr>
              <th className="py-2 pr-3">Employee</th>
              <th className="py-2 pr-3">Role</th>
              <th className="py-2 pr-3">Status</th>
              <th className="py-2">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-brand-border">
            {!staff ? (
              <tr>
                <td colSpan={4} className="py-4 text-center text-xs text-brand-muted">Loading team...</td>
              </tr>
            ) : staff.length === 0 ? (
              <tr>
                <td colSpan={4} className="py-4 text-center text-xs text-brand-muted">No WMS accounts yet.</td>
              </tr>
            ) : (
              staff.map((s) => (
                <tr key={s.id} className={s.isActive ? '' : 'opacity-60'}>
                  <td className="py-2.5 pr-3">
                    <p className="font-semibold text-brand-ink">{s.name}</p>
                    <p className="text-xs text-brand-muted">{s.email}</p>
                  </td>
                  <td className="py-2.5 pr-3">
                    <select
                      aria-label={`Role for ${s.name}`}
                      value={s.role}
                      disabled={busy}
                      onChange={(e) => {
                        const role = e.target.value as WarehouseStaffRole;
                        void run(() => updateWarehouseStaff(warehouse.id, s.id, { role }, token), `${s.name} is now ${ROLE_LABEL[role]}.`);
                      }}
                      className="h-8 rounded-lg border border-brand-border bg-white px-2 text-xs"
                    >
                      {ROLES.map((r) => (
                        <option key={r} value={r}>
                          {ROLE_LABEL[r]}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="py-2.5 pr-3">
                    <Badge variant={s.isActive ? 'trust' : 'neutral'}>{s.isActive ? 'Active' : 'Deactivated'}</Badge>
                  </td>
                  <td className="py-2.5">
                    <div className="flex flex-wrap gap-1">
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busy}
                        onClick={() =>
                          run(
                            () => updateWarehouseStaff(warehouse.id, s.id, { isActive: !s.isActive }, token),
                            s.isActive ? `${s.name} can no longer sign in.` : `${s.name} can sign in again.`,
                          )
                        }
                      >
                        {s.isActive ? 'Deactivate' : 'Reactivate'}
                      </Button>
                      <Button size="sm" variant="ghost" disabled={busy} onClick={() => resetPassword(s)}>
                        <KeyRound className="h-3.5 w-3.5" />
                        Reset password
                      </Button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <form onSubmit={submit} className="mt-6 space-y-3 border-t border-brand-border pt-5">
        <h3 className="flex items-center gap-1.5 text-sm font-bold text-brand-ink">
          <UserPlus className="h-4 w-4 text-brand-primary" aria-hidden="true" />
          Create WMS account
        </h3>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div>
            <label htmlFor="ts-name" className="block text-xs font-semibold text-brand-muted">Full name *</label>
            <input id="ts-name" required maxLength={160} value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} className={inputCls} />
          </div>
          <div>
            <label htmlFor="ts-email" className="block text-xs font-semibold text-brand-muted">Work email *</label>
            <input id="ts-email" type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className={inputCls} />
          </div>
          <div>
            <label htmlFor="ts-phone" className="block text-xs font-semibold text-brand-muted">Phone</label>
            <input id="ts-phone" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className={inputCls} />
          </div>
          <div>
            <label htmlFor="ts-role" className="block text-xs font-semibold text-brand-muted">Role</label>
            <select id="ts-role" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value as WarehouseStaffRole })} className={`${inputCls} bg-white`}>
              {ROLES.map((r) => (
                <option key={r} value={r}>
                  {ROLE_LABEL[r]}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="ts-pwd" className="block text-xs font-semibold text-brand-muted">Temporary password *</label>
            <input
              id="ts-pwd"
              type="text"
              required
              minLength={8}
              autoComplete="new-password"
              value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
              className={`${inputCls} font-mono`}
            />
          </div>
          <div className="flex items-end">
            <Button type="submit" disabled={busy} className="h-10 w-full">
              {busy ? 'Saving...' : 'Create account'}
            </Button>
          </div>
        </div>
        <p className="text-[11px] text-brand-muted">
          Staff accounts are separate from shopping accounts: the email only has to be unused by other staff, so a
          person can keep their customer account with the same email.
        </p>
      </form>
    </Card>
  );
}
