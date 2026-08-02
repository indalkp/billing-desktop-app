import { useEffect, useState } from 'react';
import { api } from '../../lib/api';
import { Field } from '../ui/Field';
import { Button } from '../ui/Button';
import { Modal } from '../ui/Modal';

const UNITS = ['Kg', 'Litre', 'Pcs', 'Pack', 'Box', 'Dozen'];
const GST_RATES = [0, 5, 12, 18, 28];

export function ProductForm({ initial, onSave, onClose }) {
  const [categories, setCategories] = useState([]);
  const [form, setForm] = useState({
    category_id: initial?.category_id || '',
    name: initial?.name || '',
    hsn_code: initial?.hsn_code || '',
    unit: initial?.unit || 'Pcs',
    sale_price: initial?.sale_price ?? '',
    purchase_price: initial?.purchase_price ?? '',
    gst_rate: initial?.gst_rate ?? 0,
    current_stock: initial?.current_stock ?? 0,
    min_stock_level: initial?.min_stock_level ?? 0,
  });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    api.categories.list().then(setCategories);
  }, []);

  function set(field, value) {
    setForm((f) => ({ ...f, [field]: value }));
  }

  async function submit() {
    if (!form.name.trim()) return;
    setSaving(true);
    try {
      await onSave({
        ...form,
        category_id: form.category_id || null,
        sale_price: Number(form.sale_price) || 0,
        purchase_price: form.purchase_price === '' ? null : Number(form.purchase_price),
        gst_rate: Number(form.gst_rate),
        current_stock: Number(form.current_stock) || 0,
        min_stock_level: Number(form.min_stock_level) || 0,
      });
      onClose();
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      title={initial ? 'Edit Product' : 'Add Product'}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button onClick={submit} disabled={saving || !form.name.trim()}>Save</Button>
        </>
      }
    >
      <Field label="Name">
        <input value={form.name} onChange={(e) => set('name', e.target.value)} autoFocus />
      </Field>
      <div className="form-grid">
        <Field label="Category">
          <select value={form.category_id} onChange={(e) => set('category_id', e.target.value)}>
            <option value="">— None —</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
        </Field>
        <Field label="HSN Code" hint="hsn_code">
          <input value={form.hsn_code} onChange={(e) => set('hsn_code', e.target.value)} />
        </Field>
        <Field label="Unit">
          <select value={form.unit} onChange={(e) => set('unit', e.target.value)}>
            {UNITS.map((u) => <option key={u} value={u}>{u}</option>)}
          </select>
        </Field>
        <Field label="GST Rate %" hint="gst_rate">
          <select value={form.gst_rate} onChange={(e) => set('gst_rate', e.target.value)}>
            {GST_RATES.map((r) => <option key={r} value={r}>{r}%</option>)}
          </select>
        </Field>
        <Field label="Sale Price ₹">
          <input type="number" step="0.01" value={form.sale_price} onChange={(e) => set('sale_price', e.target.value)} />
        </Field>
        <Field label="Purchase Price ₹ (optional)">
          <input type="number" step="0.01" value={form.purchase_price} onChange={(e) => set('purchase_price', e.target.value)} />
        </Field>
        <Field label="Current Stock">
          <input type="number" step="0.01" value={form.current_stock} onChange={(e) => set('current_stock', e.target.value)} disabled={!!initial} />
        </Field>
        <Field label="Min Stock Level" hint="min_stock_level">
          <input type="number" step="0.01" value={form.min_stock_level} onChange={(e) => set('min_stock_level', e.target.value)} />
        </Field>
      </div>
      {initial && <p className="text-muted" style={{ fontSize: 12 }}>To change stock quantity, use Stock Tracking → Adjust (keeps an audit trail).</p>}
    </Modal>
  );
}
