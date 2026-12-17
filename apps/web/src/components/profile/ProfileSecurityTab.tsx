'use client';

import React, { useState } from 'react';
import {
  AlertTriangle,
  Eye,
  EyeOff,
  KeyRound,
  ShieldAlert,
} from 'lucide-react';
import { changeCustomerPassword, closeCustomerAccount } from '@/lib/api-client';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/primitives';

export function ProfileSecurityTab({ token }: { token: string }) {
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [showPwd, setShowPwd] = useState(false);
  const [pwdBusy, setPwdBusy] = useState(false);
  const [pwdMsg, setPwdMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwdMsg(null);
    if (newPassword !== confirmNewPassword) {
      setPwdMsg({ type: 'err', text: 'New password and confirmation do not match.' });
      return;
    }
    setPwdBusy(true);
    try {
      await changeCustomerPassword({ currentPassword, newPassword }, token);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmNewPassword('');
      setPwdMsg({ type: 'ok', text: 'Password updated cleanly. Use your new password on your next sign-in.' });
    } catch (err) {
      setPwdMsg({ type: 'err', text: err instanceof Error ? err.message : 'Unable to update password' });
    } finally {
      setPwdBusy(false);
    }
  };

  return (
    <Card className="p-6">
      <div className="flex items-center gap-2">
        <KeyRound className="h-5 w-5 text-brand-primary" aria-hidden="true" />
        <h2 className="text-lg font-bold text-brand-ink">Change Password</h2>
      </div>
      <p className="mt-1 text-xs text-brand-muted">
        Choose a strong password of at least 8 characters to protect your account and wallet.
      </p>

      {pwdMsg && (
        <div
          role="status"
          className={`mt-4 rounded-xl border px-4 py-2.5 text-xs font-semibold ${
            pwdMsg.type === 'ok'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
              : 'border-red-200 bg-red-50 text-red-800'
          }`}
        >
          {pwdMsg.text}
        </div>
      )}

      <form onSubmit={handlePasswordChange} className="mt-4 max-w-md space-y-3.5">
        <div>
          <label className="block text-xs font-semibold text-brand-muted">Current Password *</label>
          <div className="relative mt-1">
            <input
              type={showPwd ? 'text' : 'password'}
              required
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className="h-10 w-full rounded-lg border border-brand-border pl-3 pr-10 text-sm"
            />
            <button
              type="button"
              onClick={() => setShowPwd(!showPwd)}
              aria-label={showPwd ? 'Hide passwords' : 'Show passwords'}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-brand-ink"
            >
              {showPwd ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
        </div>
        <div>
          <label className="block text-xs font-semibold text-brand-muted">New Password (min 8 chars) *</label>
          <input
            type={showPwd ? 'text' : 'password'}
            required
            minLength={8}
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            className="mt-1 h-10 w-full rounded-lg border border-brand-border px-3 text-sm"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold text-brand-muted">Confirm New Password *</label>
          <input
            type={showPwd ? 'text' : 'password'}
            required
            minLength={8}
            value={confirmNewPassword}
            onChange={(e) => setConfirmNewPassword(e.target.value)}
            className="mt-1 h-10 w-full rounded-lg border border-brand-border px-3 text-sm"
          />
        </div>
        <Button type="submit" disabled={pwdBusy}>
          {pwdBusy ? 'Updating Password...' : 'Update Password'}
        </Button>
      </form>
    </Card>
  );
}

export function CloseAccountSection({
  token,
  onLogout,
  stats,
}: {
  token: string;
  onLogout: () => void;
  stats?: {
    ordersCount: number;
    addressesCount: number;
    paymentMethodsCount: number;
    giftCardBalanceCents: number;
    wishlistCount: number;
    activityCount: number;
  };
}) {
  const [closeDialogOpen, setCloseDialogOpen] = useState(false);
  const [closePassword, setClosePassword] = useState('');
  const [closeConfirmText, setCloseConfirmText] = useState('');
  const [closeBusy, setCloseBusy] = useState(false);
  const [closeError, setCloseError] = useState<string | null>(null);

  const handleCloseAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setCloseError(null);
    setCloseBusy(true);
    try {
      await closeCustomerAccount(
        { password: closePassword, confirmText: closeConfirmText },
        token,
      );
      onLogout();
    } catch (err) {
      setCloseError(err instanceof Error ? err.message : 'Unable to close account');
      setCloseBusy(false);
    }
  };

  return (
    <>
      <Card className="border-red-200 bg-red-50/40 p-6">
        <div className="flex items-start gap-3">
          <ShieldAlert className="mt-0.5 h-6 w-6 shrink-0 text-red-600" aria-hidden="true" />
          <div className="flex-1">
            <h2 className="text-base font-bold text-red-900">Close Your Account</h2>
            <p className="mt-1 text-xs leading-relaxed text-red-800">
              Permanently closing your Clickcart account cannot be undone.{' '}
              <strong>You&apos;ll miss everything</strong> — all saved addresses, gift card wallet balance,
              saved payment options, wishlist items, Buy Again suggestions, and order tracking access will be permanently lost.
            </p>
            <Button
              type="button"
              variant="danger"
              size="sm"
              className="mt-4"
              onClick={() => {
                setCloseError(null);
                setClosePassword('');
                setCloseConfirmText('');
                setCloseDialogOpen(true);
              }}
            >
              Close My Account
            </Button>
          </div>
        </div>
      </Card>

      {closeDialogOpen && (
        <div
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="close-acct-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
        >
          <Card className="w-full max-w-lg border-red-200 bg-white p-6 shadow-2xl">
            <div className="flex items-start gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-red-100 text-red-600">
                <AlertTriangle className="h-5 w-5" aria-hidden="true" />
              </span>
              <div>
                <h3 id="close-acct-title" className="text-lg font-extrabold text-red-900">
                  Wait — you&apos;ll miss everything if you close your account!
                </h3>
                <p className="mt-1 text-xs text-brand-muted">
                  Closing your account permanently removes your Clickcart access. Here is what you will lose right away:
                </p>
              </div>
            </div>

            <ul className="mt-4 space-y-1.5 rounded-xl border border-red-200 bg-red-50 p-4 text-xs font-medium text-red-900">
              <li>• All {stats?.ordersCount ?? 0} order(s) tracking access &amp; Buy Again quick reorders</li>
              <li>• All {stats?.addressesCount ?? 0} saved delivery address(es) &amp; express checkout details</li>
              <li>• All {stats?.paymentMethodsCount ?? 0} saved UPI / card / NetBanking payment option(s)</li>
              <li>• Active Gift Card wallet balance (₹{Math.round((stats?.giftCardBalanceCents ?? 0) / 100).toLocaleString('en-IN')})</li>
              <li>• All {stats?.wishlistCount ?? 0} wishlisted items, shopping bag, and browsing activity</li>
            </ul>

            {closeError && (
              <div role="alert" className="mt-3 rounded-lg border border-red-200 bg-red-50 p-3 text-xs font-semibold text-red-800">
                {closeError}
              </div>
            )}

            <form onSubmit={handleCloseAccount} className="mt-4 space-y-3">
              <div>
                <label className="block text-xs font-semibold text-brand-muted">
                  Enter your current password to verify *
                </label>
                <input
                  type="password"
                  required
                  value={closePassword}
                  onChange={(e) => setClosePassword(e.target.value)}
                  className="mt-1 h-10 w-full rounded-lg border border-brand-border px-3 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-brand-muted">
                  Type <span className="font-mono font-bold text-red-700">CLOSE</span> to confirm *
                </label>
                <input
                  type="text"
                  required
                  value={closeConfirmText}
                  onChange={(e) => setCloseConfirmText(e.target.value)}
                  placeholder="CLOSE"
                  className="mt-1 h-10 w-full rounded-lg border border-brand-border px-3 font-mono text-sm uppercase"
                />
              </div>
              <div className="flex items-center justify-end gap-2.5 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setCloseDialogOpen(false)}
                  disabled={closeBusy}
                >
                  Keep My Account
                </Button>
                <Button
                  type="submit"
                  variant="danger"
                  disabled={closeBusy || closeConfirmText.trim().toUpperCase() !== 'CLOSE'}
                >
                  {closeBusy ? 'Closing Account...' : 'Permanently Close Account'}
                </Button>
              </div>
            </form>
          </Card>
        </div>
      )}
    </>
  );
}
