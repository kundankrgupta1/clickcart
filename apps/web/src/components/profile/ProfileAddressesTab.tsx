'use client';

import React, { useState } from 'react';
import { CheckCircle2, MapPin, Pencil, Plus, Trash2 } from 'lucide-react';
import {
  addCustomerAddress,
  deleteCustomerAddress,
  setDefaultCustomerAddress,
  updateCustomerAddress,
} from '@/lib/api-client';
import { UserAddress } from '@/lib/types';
import { Badge, Card } from '@/components/ui/primitives';
import { Button } from '@/components/ui/button';

interface Props {
  token: string;
  addresses: UserAddress[];
  onChange: (next: UserAddress[]) => void;
  defaultFullName?: string;
  defaultPhone?: string;
}

const EMPTY_FORM = {
  label: 'Home',
  fullName: '',
  phone: '',
  addressLine1: '',
  addressLine2: '',
  city: '',
  stateProvince: '',
  postalCode: '',
  countryCode: 'IN',
  isDefault: false,
};

export function ProfileAddressesTab({
  token,
  addresses,
  onChange,
  defaultFullName = '',
  defaultPhone = '',
}: Props) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({
    ...EMPTY_FORM,
    fullName: defaultFullName,
    phone: defaultPhone,
  });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const openNew = () => {
    setEditingId(null);
    setForm({
      ...EMPTY_FORM,
      fullName: defaultFullName,
      phone: defaultPhone,
      isDefault: addresses.length === 0,
    });
    setShowForm(true);
    setMsg(null);
  };

  const openEdit = (addr: UserAddress) => {
    setEditingId(addr.id);
    setForm({
      label: addr.label,
      fullName: addr.fullName,
      phone: addr.phone,
      addressLine1: addr.addressLine1,
      addressLine2: addr.addressLine2 || '',
      city: addr.city,
      stateProvince: addr.stateProvince,
      postalCode: addr.postalCode || '',
      countryCode: addr.countryCode || 'IN',
      isDefault: addr.isDefault,
    });
    setShowForm(true);
    setMsg(null);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      if (editingId) {
        await updateCustomerAddress(editingId, form, token);
      } else {
        await addCustomerAddress(form, token);
      }
      const { fetchCustomerAddresses } = await import('@/lib/api-client');
      const fresh = await fetchCustomerAddresses(token);
      onChange(fresh);
      setShowForm(false);
      setMsg(editingId ? 'Delivery address updated.' : 'New delivery address added.');
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Unable to save address');
    } finally {
      setBusy(false);
    }
  };

  const handleDefault = async (id: string) => {
    setBusy(true);
    try {
      const updated = await setDefaultCustomerAddress(id, token);
      onChange(updated);
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (id: string) => {
    setBusy(true);
    try {
      await deleteCustomerAddress(id, token);
      const { fetchCustomerAddresses } = await import('@/lib/api-client');
      onChange(await fetchCustomerAddresses(token));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-brand-ink">Manage Addresses</h2>
        </div>
        <Button size="sm" onClick={openNew}>
          <Plus className="h-4 w-4" />
          Add New Address
        </Button>
      </div>

      {msg && (
        <p className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-2.5 text-xs font-semibold text-blue-900">
          {msg}
        </p>
      )}

      {showForm && (
        <Card className="bg-brand-subtle p-5">
          <h3 className="text-sm font-bold text-brand-ink">
            {editingId ? 'Edit Delivery Address' : 'Add New Delivery Address'}
          </h3>
          <form onSubmit={handleSave} className="mt-4 grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-brand-muted">Address Label *</label>
              <select
                value={form.label}
                onChange={(e) => setForm({ ...form, label: e.target.value })}
                className="mt-1 h-10 w-full rounded-lg border border-brand-border bg-white px-3 text-sm"
              >
                <option value="Home">Home</option>
                <option value="Work">Work</option>
                <option value="Parents">Parents</option>
                <option value="Other">Other</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-brand-muted">Recipient Full Name *</label>
              <input
                type="text"
                required
                value={form.fullName}
                onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                className="mt-1 h-10 w-full rounded-lg border border-brand-border bg-white px-3 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-brand-muted">Mobile Number *</label>
              <input
                type="tel"
                required
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                placeholder="+91 98765 43210"
                className="mt-1 h-10 w-full rounded-lg border border-brand-border bg-white px-3 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-brand-muted">PIN Code</label>
              <input
                type="text"
                value={form.postalCode}
                onChange={(e) => setForm({ ...form, postalCode: e.target.value })}
                placeholder="560038"
                className="mt-1 h-10 w-full rounded-lg border border-brand-border bg-white px-3 text-sm"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-brand-muted">House No., Building, Street *</label>
              <input
                type="text"
                required
                value={form.addressLine1}
                onChange={(e) => setForm({ ...form, addressLine1: e.target.value })}
                className="mt-1 h-10 w-full rounded-lg border border-brand-border bg-white px-3 text-sm"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-brand-muted">Landmark / Apartment (Optional)</label>
              <input
                type="text"
                value={form.addressLine2}
                onChange={(e) => setForm({ ...form, addressLine2: e.target.value })}
                className="mt-1 h-10 w-full rounded-lg border border-brand-border bg-white px-3 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-brand-muted">City *</label>
              <input
                type="text"
                required
                value={form.city}
                onChange={(e) => setForm({ ...form, city: e.target.value })}
                className="mt-1 h-10 w-full rounded-lg border border-brand-border bg-white px-3 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-brand-muted">State *</label>
              <input
                type="text"
                required
                value={form.stateProvince}
                onChange={(e) => setForm({ ...form, stateProvince: e.target.value })}
                className="mt-1 h-10 w-full rounded-lg border border-brand-border bg-white px-3 text-sm"
              />
            </div>
            <label className="flex items-center gap-2 text-xs font-semibold text-brand-ink sm:col-span-2">
              <input
                type="checkbox"
                checked={form.isDefault}
                onChange={(e) => setForm({ ...form, isDefault: e.target.checked })}
                className="h-4 w-4 accent-brand-primary"
              />
              Set as my default delivery address
            </label>
            <div className="flex items-center gap-2 sm:col-span-2">
              <Button type="submit" size="sm" disabled={busy}>
                {busy ? 'Saving...' : 'Save Address'}
              </Button>
              <Button type="button" size="sm" variant="outline" onClick={() => setShowForm(false)}>
                Cancel
              </Button>
            </div>
          </form>
        </Card>
      )}

      {addresses.length === 0 && !showForm ? (
        <Card className="p-10 text-center">
          <MapPin className="mx-auto h-9 w-9 text-slate-300" aria-hidden="true" />
          <p className="mt-2 text-sm font-bold text-brand-ink">No saved delivery addresses</p>
          <p className="mt-1 text-xs text-brand-muted">
            Add Home, Work, or family addresses to auto-fill Express Checkout.
          </p>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {addresses.map((addr) => (
            <Card key={addr.id} className="flex flex-col justify-between p-5">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Badge variant={addr.isDefault ? 'accent' : 'neutral'}>{addr.label}</Badge>
                    {addr.isDefault && (
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                        Default
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => openEdit(addr)}
                      aria-label={`Edit ${addr.label} address`}
                      className="rounded-lg p-1.5 text-brand-muted hover:bg-brand-subtle hover:text-brand-ink"
                    >
                      <Pencil className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleDelete(addr.id)}
                      aria-label={`Delete ${addr.label} address`}
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
                <p className="mt-3 text-sm font-bold text-brand-ink">{addr.fullName}</p>
                <p className="mt-1 text-xs leading-relaxed text-brand-muted">
                  {addr.addressLine1}
                  {addr.addressLine2 ? `, ${addr.addressLine2}` : ''}
                  <br />
                  {addr.city}, {addr.stateProvince} {addr.postalCode || ''} · {addr.countryCode}
                </p>
                <p className="mt-1.5 text-xs font-medium text-brand-ink">Phone: {addr.phone}</p>
              </div>
              {!addr.isDefault && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleDefault(addr.id)}
                  className="mt-4 self-start text-xs font-semibold text-brand-primary hover:underline"
                >
                  Set as Default Address
                </button>
              )}
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
