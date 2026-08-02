import { useEffect, useState } from 'react';
import { Modal } from '../ui/Modal';
import { Button } from '../ui/Button';
import { api } from '../../lib/api';
import { useAuth } from '../../lib/AuthContext';
import { formatCurrency } from '../../lib/formatters';

// Only reachable when Admin has unlocked full editing in Settings → Security.
// Recomputes stock by delta on the server and writes to invoice_edit_log regardless.
export function EditInvoiceModal({ invoice, onDone, onClose }) {
  const { user } = useAuth();
  const [products, setProducts] = useState([]);
  const [rows, setRows] = useState(invoice.items.map((i) => ({ product_id: i.product_id, quantity: i.quantity, rate: i.rate, discount: i.discount })));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    api.products.list().then(setProducts);
  }, []);

  function setRow(idx, field, value) {
    setRows((rs) => rs.map((r, i) => (i === idx ? { ...r, [field]: value } : r)));
  }

  async function submit() {
    setSaving(true);
    setError('');
    try {
      const updated = await api.invoices.update(invoice.id, {
        items: rows.map((r) => ({ product_id: Number(r.product_id), quantity: Number(r.quantity), rate: Number(r.rate), discount: Number(r.discount) || 0 })),
        editedBy: user.username,
      });
      onDone(updated);
      onClose();
    } catch (e) {
      setError(e.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      title={`Edit Invoice ${invoice.invoice_number}`}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button onClick={submit} disabled={saving}>Save Changes</Button>
        </>
      }
    >
      <p className="text-muted">Editing recomputes stock by the difference and is logged for audit. Prefer Cancel/Void unless a genuine correction is needed.</p>
      <table className="data-table">
        <thead><tr><th>Product</th><th>Qty</th><th>Rate</th><th>Discount</th></tr></thead>
        <tbody>
          {rows.map((r, idx) => {
            const product = products.find((p) => p.id === Number(r.product_id));
            return (
              <tr key={idx}>
                <td>{product?.name || `#${r.product_id}`}</td>
                <td><input type="number" step="0.01" value={r.quantity} onChange={(e) => setRow(idx, 'quantity', e.target.value)} style={{ width: 70 }} /></td>
                <td><input type="number" step="0.01" value={r.rate} onChange={(e) => setRow(idx, 'rate', e.target.value)} style={{ width: 80 }} /></td>
                <td><input type="number" step="0.01" value={r.discount} onChange={(e) => setRow(idx, 'discount', e.target.value)} style={{ width: 80 }} /></td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="text-muted mt-1">Previous total: {formatCurrency(invoice.total)}</p>
      {error && <p className="field-error">{error}</p>}
    </Modal>
  );
}
