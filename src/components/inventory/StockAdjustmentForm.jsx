import { useState } from 'react';
import { Field } from '../ui/Field';
import { Button } from '../ui/Button';
import { Modal } from '../ui/Modal';
import { useAuth } from '../../lib/AuthContext';

// `product` is optional — when opened from a specific row (StockTracking's "Adjust" button) it's
// preselected and locked; when opened from a general "+ Add Stock" CTA (Dashboard, or
// StockTracking's page-level button), `productList` is provided instead and the user picks which
// product from a dropdown first.
export function StockAdjustmentForm({ product, productList, onSave, onClose }) {
  const { user } = useAuth();
  const [selectedId, setSelectedId] = useState(product?.id || '');
  const [direction, setDirection] = useState('add');
  const [quantity, setQuantity] = useState('');
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);

  const selected = product || (productList || []).find((p) => p.id === Number(selectedId));

  async function submit() {
    const qty = Number(quantity);
    if (!qty || !selected) return;
    setSaving(true);
    try {
      await onSave({
        product_id: selected.id,
        quantity: direction === 'add' ? qty : -qty,
        reason: reason.trim() || null,
        adjusted_by: user?.username,
      });
      onClose();
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      title={product ? `Adjust Stock — ${product.name}` : 'Add / Adjust Stock'}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button onClick={submit} disabled={saving || !quantity || !selected}>Save</Button>
        </>
      }
    >
      {!product && (
        <Field label="Product">
          <select value={selectedId} onChange={(e) => setSelectedId(e.target.value)} autoFocus>
            <option value="">— Select a product —</option>
            {(productList || []).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </Field>
      )}
      {selected && <p className="text-muted">Current stock: {selected.current_stock} {selected.unit}</p>}
      <Field label="Direction">
        <select value={direction} onChange={(e) => setDirection(e.target.value)}>
          <option value="add">Add Stock (+)</option>
          <option value="reduce">Reduce Stock (−)</option>
        </select>
      </Field>
      <Field label="Quantity">
        <input type="number" step="0.01" value={quantity} onChange={(e) => setQuantity(e.target.value)} autoFocus={!!product} />
      </Field>
      <Field label="Reason">
        <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. New stock purchased, Damaged goods, Correction" />
      </Field>
      {direction === 'add' && (
        <p className="text-muted" style={{ fontSize: 12 }}>Adding stock sends an email notification to the owner (as configured in Settings).</p>
      )}
    </Modal>
  );
}
