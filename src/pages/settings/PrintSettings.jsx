import { useEffect, useState } from 'react';
import { api } from '../../lib/api';
import { useToast } from '../../components/ui/Toast';
import { Button } from '../../components/ui/Button';
import { Field } from '../../components/ui/Field';

// Dedicated home for everything about how a printed invoice looks — pulled out of Company Profile
// so "who we are" (identity) and "how invoices print" (format) are no longer mixed on one screen.
// Persists the invoice template style, brand colour, default paper size/orientation, terms, the
// optional-section toggles, and the bank details that print on the invoice.
const PRINT_TOGGLES = [
  ['show_logo', 'Company logo', 'Shown in the invoice header when a logo is set in Company Profile.'],
  ['show_upi_qr', 'UPI QR code', 'Shown when a UPI ID is set in Company Profile.'],
  ['show_bank_details', 'Bank details', 'Shown when at least one bank field below is filled in.'],
  ['show_signature', 'Signature line', '"Authorised Signatory" line at the bottom (A4/A5 only).'],
  ['show_amount_words', 'Amount in words', 'e.g. "Eleven Thousand Fifty-Two Rupees Only" (A4/A5 only).'],
  ['show_copy_label', 'Copy-type label', 'e.g. "ORIGINAL FOR RECIPIENT" — the exact copy is chosen per print in Print Preview.'],
];

export default function PrintSettings({ onSaved }) {
  const toast = useToast();
  const [form, setForm] = useState(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => { api.company.get().then(setForm); }, []);
  function set(field, value) { setForm((f) => ({ ...f, [field]: value })); }

  async function save() {
    setSaving(true);
    try {
      const updated = await api.company.update(form);
      onSaved?.(updated);
      toast.success('Print settings saved');
    } catch (e) {
      toast.error(e.message);
    } finally {
      setSaving(false);
    }
  }

  if (!form) return <p className="text-muted">Loading…</p>;

  return (
    <div>
      <div className="page-header"><h1>Print Settings</h1></div>
      <p className="text-muted" style={{ marginTop: -8, marginBottom: 14, fontSize: 12.5 }}>
        Controls how your printed invoices and PDFs look. These apply to every invoice from now on; you can still override paper size and copy type per-print in the Print Preview screen.
      </p>

      <div className="card" style={{ maxWidth: 640 }}>
        <h2 style={{ marginTop: 0 }}>Invoice Template</h2>
        <div className="form-grid">
          <Field label="Style">
            <select value={form.template_style || 'modern'} onChange={(e) => set('template_style', e.target.value)}>
              <option value="modern">Colored (Brand)</option>
              <option value="classic">Classic (Black & White)</option>
            </select>
          </Field>
          <Field label="Brand / Accent Colour">
            <div className="flex-row" style={{ alignItems: 'center' }}>
              <input type="color" value={form.brand_color || '#00A97A'} onChange={(e) => set('brand_color', e.target.value)} style={{ width: 44, height: 34, padding: 0, border: 'none', background: 'none' }} />
              <input value={form.brand_color || ''} onChange={(e) => set('brand_color', e.target.value)} placeholder="#00A97A" style={{ maxWidth: 120 }} />
              {form.brand_color && <Button variant="ghost" size="sm" onClick={() => set('brand_color', null)}>Reset</Button>}
            </div>
            <p className="text-muted" style={{ fontSize: 12 }}>Used on the colored template's header band, table and totals. Match it to your logo.</p>
          </Field>
          <Field label="Default Paper Size">
            <select value={form.print_size || 'a4'} onChange={(e) => set('print_size', e.target.value)}>
              <option value="a4">A4</option>
              <option value="a5">A5</option>
              <option value="thermal_80">Thermal 80mm</option>
              <option value="thermal_58">Thermal 58mm</option>
            </select>
          </Field>
          <Field label="Default Orientation">
            <select value={form.print_orientation || 'portrait'} onChange={(e) => set('print_orientation', e.target.value)}>
              <option value="portrait">Portrait</option>
              <option value="landscape">Landscape</option>
            </select>
          </Field>
        </div>
        <Field label="Terms & Conditions / Declaration (optional)">
          <textarea rows={3} value={form.invoice_terms || ''} onChange={(e) => set('invoice_terms', e.target.value)} placeholder="e.g. Goods once sold will not be taken back. Subject to Pune jurisdiction." />
        </Field>
        <Button onClick={save} disabled={saving}>Save</Button>
      </div>

      <div className="card" style={{ maxWidth: 640, marginTop: 16 }}>
        <h2 style={{ marginTop: 0 }}>Sections to Show</h2>
        <p className="text-muted" style={{ fontSize: 12 }}>Turn optional parts of the printed invoice on or off.</p>
        {PRINT_TOGGLES.map(([field, label, desc]) => (
          <div key={field} style={{ marginBottom: 10 }}>
            <label className="flex-row" style={{ gap: 8, alignItems: 'center' }}>
              <input type="checkbox" checked={form[field] !== 0} onChange={(e) => set(field, e.target.checked ? 1 : 0)} />
              <span>{label}</span>
            </label>
            <p className="text-muted" style={{ fontSize: 12, marginLeft: 24 }}>{desc}</p>
          </div>
        ))}
        <Button onClick={save} disabled={saving}>Save</Button>
      </div>

      <div className="card" style={{ maxWidth: 640, marginTop: 16 }}>
        <h2 style={{ marginTop: 0 }}>Bank Details (optional)</h2>
        <p className="text-muted" style={{ fontSize: 12 }}>Printed on invoices (next to the UPI QR) so customers can pay by bank transfer too.</p>
        <div className="form-grid">
          <Field label="Bank Name"><input value={form.bank_name || ''} onChange={(e) => set('bank_name', e.target.value)} /></Field>
          <Field label="Account Name"><input value={form.bank_account_name || ''} onChange={(e) => set('bank_account_name', e.target.value)} /></Field>
          <Field label="Account Number"><input value={form.bank_account_number || ''} onChange={(e) => set('bank_account_number', e.target.value)} /></Field>
          <Field label="IFSC"><input value={form.bank_ifsc || ''} onChange={(e) => set('bank_ifsc', e.target.value.toUpperCase())} /></Field>
          <Field label="Branch"><input value={form.bank_branch || ''} onChange={(e) => set('bank_branch', e.target.value)} /></Field>
        </div>
        <Button onClick={save} disabled={saving}>Save</Button>
      </div>
    </div>
  );
}
