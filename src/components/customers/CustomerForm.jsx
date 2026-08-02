import { useState } from 'react';
import { Field } from '../ui/Field';
import { Button } from '../ui/Button';
import { Modal } from '../ui/Modal';
import { isValidGSTIN, isValidMobile, INDIAN_STATES } from '../../lib/gstCalc';

export function CustomerForm({ initial, onSave, onClose }) {
  const [form, setForm] = useState({
    name: initial?.name || '',
    mobile: initial?.mobile || '',
    email: initial?.email || '',
    address: initial?.address || '',
    gstin: initial?.gstin || '',
    state: initial?.state || '',
    opening_balance: initial?.opening_balance ?? 0,
    credit_limit: initial?.credit_limit ?? '',
  });
  const [saving, setSaving] = useState(false);

  function set(field, value) { setForm((f) => ({ ...f, [field]: value })); }

  const mobileError = form.mobile && !isValidMobile(form.mobile) ? '10-digit Indian mobile number expected' : null;
  const gstinError = form.gstin && !isValidGSTIN(form.gstin) ? 'Not a valid 15-character GSTIN format' : null;
  const canSave = form.name.trim() && !mobileError && !gstinError;

  async function submit() {
    if (!canSave) return;
    setSaving(true);
    try {
      await onSave({
        ...form,
        mobile: form.mobile.trim() || null,
        gstin: form.gstin.trim().toUpperCase() || null,
        opening_balance: Number(form.opening_balance) || 0,
        credit_limit: form.credit_limit === '' ? null : Number(form.credit_limit),
      });
      onClose();
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      title={initial ? 'Edit Customer' : 'Add Customer'}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button onClick={submit} disabled={saving || !canSave}>Save</Button>
        </>
      }
    >
      <Field label="Name">
        <input value={form.name} onChange={(e) => set('name', e.target.value)} autoFocus />
      </Field>
      <div className="form-grid">
        <Field label="Mobile (optional for walk-in sales)" error={mobileError}>
          <input value={form.mobile} onChange={(e) => set('mobile', e.target.value)} placeholder="9876543210" />
        </Field>
        <Field label="Email (optional)">
          <input value={form.email} onChange={(e) => set('email', e.target.value)} />
        </Field>
        <Field label="GSTIN (optional)" hint="gstin" error={gstinError}>
          <input value={form.gstin} onChange={(e) => set('gstin', e.target.value.toUpperCase())} />
        </Field>
        <Field label="State" hint="home_state">
          <select value={form.state} onChange={(e) => set('state', e.target.value)}>
            <option value="">— Select —</option>
            {INDIAN_STATES.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </Field>
        <Field label="Opening Balance ₹" hint="opening_balance">
          <input type="number" step="0.01" value={form.opening_balance} onChange={(e) => set('opening_balance', e.target.value)} />
        </Field>
        <Field label="Credit Limit ₹ (optional)" hint="credit_limit">
          <input type="number" step="0.01" value={form.credit_limit} onChange={(e) => set('credit_limit', e.target.value)} placeholder="No limit" />
        </Field>
      </div>
      <Field label="Address">
        <textarea rows={2} value={form.address} onChange={(e) => set('address', e.target.value)} />
      </Field>
    </Modal>
  );
}
