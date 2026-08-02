import { useState } from 'react';
import { Modal } from '../ui/Modal';
import { Button } from '../ui/Button';
import { Field } from '../ui/Field';
import { api } from '../../lib/api';
import { formatCurrency } from '../../lib/formatters';

// Closes the loop for credit sales: an invoice can be reminded (Customer Detail) and then,
// once the customer actually pays, recorded here — the only place invoices.addPayment is called.
export function RecordPaymentModal({ invoice, onDone, onClose }) {
  const pending = +(invoice.total - invoice.amount_paid).toFixed(2);
  const [amount, setAmount] = useState(pending);
  const [mode, setMode] = useState(invoice.payment_mode === 'credit' ? 'cash' : invoice.payment_mode);
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  async function submit() {
    const amt = Number(amount);
    if (!amt || amt <= 0) { setError('Enter a valid amount.'); return; }
    setSaving(true);
    setError('');
    try {
      const updated = await api.invoices.addPayment(invoice.id, { amount: amt, payment_mode: mode, notes: notes.trim() || null });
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
      title={`Record Payment — ${invoice.invoice_number}`}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button onClick={submit} disabled={saving}>Save Payment</Button>
        </>
      }
    >
      <p className="text-muted">Pending: {formatCurrency(pending)} of {formatCurrency(invoice.total)}</p>
      <Field label="Amount Received ₹">
        <input type="number" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} autoFocus />
      </Field>
      <Field label="Payment Mode">
        <select value={mode} onChange={(e) => setMode(e.target.value)}>
          <option value="cash">Cash</option>
          <option value="upi">UPI</option>
        </select>
      </Field>
      <Field label="Notes (optional)">
        <input value={notes} onChange={(e) => setNotes(e.target.value)} />
      </Field>
      {error && <p className="field-error">{error}</p>}
    </Modal>
  );
}
