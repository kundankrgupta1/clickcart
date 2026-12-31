'use client';

import { useState } from 'react';
import { KeyRound, UserPlus } from 'lucide-react';
import { createStaff, fetchStaff, resetStaffPassword, updateStaff } from '@/lib/api';
import { useAction, useLoad } from '@/lib/useLoad';
import { useWmsAuth } from '@/context/AuthContext';
import { can, fmtDate, ROLE_DUTY, ROLE_LABEL } from '@/lib/format';
import type { StaffMember, StaffRole } from '@/lib/types';
import { Badge, Card, Skeleton } from '@/components/ui/primitives';
import { Button } from '@/components/ui/button';
import { ErrorNote, Field, Modal, PageHeader, SuccessNote, inputClass } from '@/components/ui/form';

const ASSIGNABLE: StaffRole[] = ['INVENTORY', 'PICKER', 'PACKER', 'DISPATCHER'];

export default function StaffPage() {
  const { me } = useWmsAuth();
  const { data, error, reload } = useLoad(fetchStaff, []);
  const action = useAction();
  const [notice, setNotice] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [resetFor, setResetFor] = useState<StaffMember | null>(null);

  if (!can(me?.role, 'MANAGER')) {
    return <ErrorNote message="Only the warehouse manager can manage staff." />;
  }

  const change = async (s: StaffMember, body: { role?: StaffRole; isActive?: boolean }, message: string) => {
    setNotice(null);
    const res = await action.run((t) => updateStaff(t, s.id, body));
    if (res) {
      setNotice(message);
      void reload();
    }
  };

  return (
    <div>
      <PageHeader
        title="Staff"
        subtitle=""
        actions={
          <Button size="sm" onClick={() => setAdding(true)}>
            <UserPlus className="h-3.5 w-3.5" aria-hidden="true" /> Add employee
          </Button>
        }
      />
      <div className="mb-3 space-y-2">
        <ErrorNote message={error ?? action.error} />
        <SuccessNote message={notice} />
      </div>

      <Card className="mb-4 p-4">
        <h2 className="mb-2 text-sm font-bold text-brand-ink">Roles</h2>
        <dl className="grid gap-2 text-xs sm:grid-cols-2 lg:grid-cols-5">
          {(Object.keys(ROLE_LABEL) as StaffRole[]).map((r) => (
            <div key={r}>
              <dt className="font-semibold">{ROLE_LABEL[r]}</dt>
              <dd className="text-brand-muted">{ROLE_DUTY[r]}</dd>
            </div>
          ))}
        </dl>
      </Card>

      {!data ? (
        <Skeleton className="h-48" />
      ) : (
        <Card className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead className="border-b border-brand-border bg-brand-subtle text-xs uppercase tracking-wide text-brand-muted">
              <tr>
                <th className="px-4 py-3 font-semibold">Name</th>
                <th className="px-4 py-3 font-semibold">Role</th>
                <th className="px-4 py-3 font-semibold">Status</th>
                <th className="px-4 py-3 font-semibold">Since</th>
                <th className="px-4 py-3 font-semibold">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-brand-border">
              {data.map((s) => {
                const locked = s.role === 'MANAGER' || s.id === me?.adminId;
                return (
                  <tr key={s.id} className={s.isActive ? '' : 'opacity-60'}>
                    <td className="px-4 py-3">
                      <span className="block font-semibold">{s.name}</span>
                      <span className="text-xs text-brand-muted">
                        {s.email}
                        {s.phone ? ` · ${s.phone}` : ''}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      {locked ? (
                        <Badge variant="accent">{ROLE_LABEL[s.role]}</Badge>
                      ) : (
                        <select
                          aria-label={`Role for ${s.name}`}
                          value={s.role}
                          disabled={action.busy}
                          onChange={(e) =>
                            change(s, { role: e.target.value as StaffRole }, `${s.name} is now ${ROLE_LABEL[e.target.value as StaffRole]}.`)
                          }
                          className="h-8 rounded-lg border border-brand-border bg-white px-2 text-xs"
                        >
                          {ASSIGNABLE.map((r) => (
                            <option key={r} value={r}>
                              {ROLE_LABEL[r]}
                            </option>
                          ))}
                        </select>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant={s.isActive ? 'trust' : 'neutral'}>{s.isActive ? 'Active' : 'Deactivated'}</Badge>
                    </td>
                    <td className="px-4 py-3 text-xs">{fmtDate(s.createdAt)}</td>
                    <td className="px-4 py-3">
                      {locked ? (
                        <span className="text-xs text-brand-muted">{s.id === me?.adminId ? 'You' : 'Managed by admin'}</span>
                      ) : (
                        <div className="flex gap-1">
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={action.busy}
                            onClick={() =>
                              change(
                                s,
                                { isActive: !s.isActive },
                                s.isActive ? `${s.name} can no longer sign in.` : `${s.name} can sign in again.`,
                              )
                            }
                          >
                            {s.isActive ? 'Deactivate' : 'Reactivate'}
                          </Button>
                          <Button size="sm" variant="ghost" onClick={() => setResetFor(s)}>
                            <KeyRound className="h-3.5 w-3.5" aria-hidden="true" /> Reset password
                          </Button>
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Card>
      )}

      {adding && (
        <AddStaffDialog
          onClose={() => setAdding(false)}
          onDone={(s) => {
            setAdding(false);
            setNotice(`Account created for ${s.name} (${ROLE_LABEL[s.role]}). Share the sign-in details with them securely.`);
            void reload();
          }}
        />
      )}
      {resetFor && (
        <ResetDialog
          member={resetFor}
          onClose={() => setResetFor(null)}
          onDone={() => {
            setNotice(`Password reset for ${resetFor.name}.`);
            setResetFor(null);
          }}
        />
      )}
    </div>
  );
}

function AddStaffDialog({ onClose, onDone }: { onClose: () => void; onDone: (s: StaffMember) => void }) {
  const action = useAction();
  const [form, setForm] = useState({ fullName: '', email: '', phone: '', password: '', role: 'PICKER' as StaffRole });
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  return (
    <Modal title="Add employee" onClose={onClose}>
      <form
        className="space-y-3"
        onSubmit={async (e) => {
          e.preventDefault();
          const res = await action.run((t) =>
            createStaff(t, {
              fullName: form.fullName.trim(),
              email: form.email.trim(),
              phone: form.phone.trim() || undefined,
              password: form.password,
              role: form.role,
            }),
          );
          if (res) onDone(res);
        }}
      >
        <ErrorNote message={action.error} />
        <Field label="Full name" htmlFor="name">
          <input id="name" required maxLength={160} value={form.fullName} onChange={set('fullName')} className={inputClass} />
        </Field>
        <Field label="Work email (used to sign in)" htmlFor="email">
          <input id="email" type="email" required value={form.email} onChange={set('email')} className={inputClass} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Phone" htmlFor="phone">
            <input id="phone" value={form.phone} onChange={set('phone')} className={inputClass} />
          </Field>
          <Field label="Role" htmlFor="role">
            <select id="role" value={form.role} onChange={set('role')} className={inputClass}>
              {ASSIGNABLE.map((r) => (
                <option key={r} value={r}>
                  {ROLE_LABEL[r]}
                </option>
              ))}
            </select>
          </Field>
        </div>
        <p className="text-[11px] text-brand-muted">{ROLE_DUTY[form.role]}</p>
        <Field label="Temporary password" htmlFor="pwd" hint="At least 8 characters with a letter and a number.">
          <input
            id="pwd"
            type="text"
            required
            minLength={8}
            autoComplete="new-password"
            value={form.password}
            onChange={set('password')}
            className={`${inputClass} font-mono`}
          />
        </Field>
        <div className="flex justify-end gap-2 pt-1">
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={action.busy}>
            {action.busy ? 'Creating...' : 'Create account'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

function ResetDialog({ member, onClose, onDone }: { member: StaffMember; onClose: () => void; onDone: () => void }) {
  const action = useAction();
  const [pwd, setPwd] = useState('');
  return (
    <Modal title={`Reset password — ${member.name}`} onClose={onClose}>
      <form
        className="space-y-3"
        onSubmit={async (e) => {
          e.preventDefault();
          const res = await action.run((t) => resetStaffPassword(t, member.id, pwd));
          if (res) onDone();
        }}
      >
        <ErrorNote message={action.error} />
        <Field label="New temporary password" htmlFor="newpwd" hint="At least 8 characters with a letter and a number.">
          <input
            id="newpwd"
            type="text"
            required
            minLength={8}
            autoComplete="new-password"
            value={pwd}
            onChange={(e) => setPwd(e.target.value)}
            className={`${inputClass} font-mono`}
          />
        </Field>
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={action.busy}>
            {action.busy ? 'Saving...' : 'Reset password'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
