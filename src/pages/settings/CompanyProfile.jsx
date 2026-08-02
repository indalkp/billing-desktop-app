import { useEffect, useState } from 'react';
import { api } from '../../lib/api';
import { useToast } from '../../components/ui/Toast';
import { Button } from '../../components/ui/Button';
import { Field } from '../../components/ui/Field';
import { INDIAN_STATES } from '../../lib/gstCalc';

export default function CompanyProfile({ onSaved }) {
  const toast = useToast();
  const [form, setForm] = useState(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    api.company.get().then(setForm);
  }, []);

  function set(field, value) { setForm((f) => ({ ...f, [field]: value })); }

  async function pickLogo() {
    const res = await api.company.pickLogo();
    if (!res.ok) {
      if (res.error !== 'Cancelled') toast.error(res.error);
      return;
    }
    set('logo_path', res.data.logo_path);
  }

  async function save() {
    setSaving(true);
    try {
      const updated = await api.company.update(form);
      onSaved?.(updated);
      toast.success('Company profile saved');
    } catch (e) {
      toast.error(e.message);
    } finally {
      setSaving(false);
    }
  }

  if (!form) return <p className="text-muted">Loading…</p>;

  return (
    <div>
      <div className="page-header"><h1>Company Profile</h1></div>
      <p className="text-muted" style={{ marginTop: -8, marginBottom: 14, fontSize: 12.5 }}>
        Your business identity — appears on invoices and drives GST calculation. How invoices <em>look</em> (template, colour, bank details, sections) is under Settings → Print Settings.
      </p>
      <div className="card" style={{ maxWidth: 640 }}>
        <Field label="Company Name"><input value={form.name || ''} onChange={(e) => set('name', e.target.value)} /></Field>
        <div className="form-grid">
          <Field label="Mobile"><input value={form.mobile || ''} onChange={(e) => set('mobile', e.target.value)} /></Field>
          <Field label="Email (owner — for stock alerts)"><input value={form.email || ''} onChange={(e) => set('email', e.target.value)} /></Field>
          <Field label="GSTIN" hint="gstin"><input value={form.gstin || ''} onChange={(e) => set('gstin', e.target.value.toUpperCase())} /></Field>
          <Field label="Home State (decides CGST+SGST vs IGST)" hint="home_state">
            <select value={form.state || ''} onChange={(e) => set('state', e.target.value)}>
              <option value="">— Select —</option>
              {INDIAN_STATES.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          </Field>
          <Field label="UPI ID (optional)" hint="upi_id"><input value={form.upi_id || ''} onChange={(e) => set('upi_id', e.target.value)} placeholder="yourshop@upi" /></Field>
        </div>
        <Field label="Address"><textarea rows={2} value={form.address || ''} onChange={(e) => set('address', e.target.value)} /></Field>
        <Field label="Company Logo (optional)">
          <div className="flex-row" style={{ alignItems: 'center' }}>
            {form.logo_path && (
              <img src={`file://${form.logo_path.replace(/\\/g, '/')}`} alt="Logo" style={{ maxWidth: 48, maxHeight: 48, objectFit: 'contain' }} />
            )}
            <Button variant="secondary" size="sm" onClick={pickLogo}>{form.logo_path ? 'Change Logo' : 'Choose Logo'}</Button>
            {form.logo_path && <Button variant="ghost" size="sm" onClick={() => set('logo_path', null)}>Remove</Button>}
          </div>
          <p className="text-muted" style={{ fontSize: 12 }}>Shown on printed invoices when set. Not required.</p>
        </Field>
        <Button onClick={save} disabled={saving}>Save</Button>
      </div>
    </div>
  );
}
