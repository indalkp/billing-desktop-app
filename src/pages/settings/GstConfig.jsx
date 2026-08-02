import { useState } from 'react';
import { api } from '../../lib/api';
import { useToast } from '../../components/ui/Toast';
import { Button } from '../../components/ui/Button';
import { Field } from '../../components/ui/Field';

export default function GstConfig({ company, onSaved }) {
  const toast = useToast();
  const [prefixGst, setPrefixGst] = useState(company?.invoice_prefix_gst || 'GST');
  const [prefixNonGst, setPrefixNonGst] = useState(company?.invoice_prefix_nongst || 'INV');
  const [allowNegative, setAllowNegative] = useState(!!company?.allow_negative_stock);
  const [saving, setSaving] = useState(false);

  async function save() {
    setSaving(true);
    try {
      const updated = await api.company.update({
        invoice_prefix_gst: prefixGst,
        invoice_prefix_nongst: prefixNonGst,
        allow_negative_stock: allowNegative ? 1 : 0,
      });
      onSaved?.(updated);
      toast.success('GST configuration saved');
    } catch (e) {
      toast.error(e.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div>
      <div className="page-header"><h1>Invoice & GST</h1></div>
      <div className="card" style={{ maxWidth: 480 }}>
        <Field label="GST Invoice Number Prefix" hint="invoice_series"><input value={prefixGst} onChange={(e) => setPrefixGst(e.target.value)} /></Field>
        <Field label="Non-GST Invoice Number Prefix"><input value={prefixNonGst} onChange={(e) => setPrefixNonGst(e.target.value)} /></Field>
        <Field label="Allow selling below available stock (negative stock)">
          <label className="flex-row"><input type="checkbox" checked={allowNegative} onChange={(e) => setAllowNegative(e.target.checked)} /> Allow negative stock</label>
        </Field>
        <p className="text-muted" style={{ fontSize: 12.5 }}>Home State (which decides CGST+SGST vs IGST) is set in Company Profile. How invoices look is in Print Settings.</p>
        <Button onClick={save} disabled={saving}>Save</Button>
      </div>
    </div>
  );
}
