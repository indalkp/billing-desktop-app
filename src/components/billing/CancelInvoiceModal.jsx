import { useState } from 'react';
import { Field } from '../ui/Field';
import { Button } from '../ui/Button';
import { Modal } from '../ui/Modal';
import { api } from '../../lib/api';
import { useAuth } from '../../lib/AuthContext';

// Standard-practice safe path for a saved invoice: reason + admin PIN re-confirmation,
// stock is auto-reversed and the invoice number stays reserved (never reused).
export function CancelInvoiceModal({ invoice, onDone, onClose }) {
  const { user } = useAuth();
  const [reason, setReason] = useState('');
  const [adminPin, setAdminPin] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  async function submit() {
    if (!reason.trim()) { setError('A reason is required to cancel an invoice.'); return; }
    setSaving(true);
    setError('');
    try {
      // Checks the PIN against ANY admin account — the person cancelling need not be an admin
      // themselves, they just need an admin to authorize it (standard approval-gate pattern).
      const ok = await api.auth.verifyAnyAdminPin(adminPin);
      if (!ok) { setError('Incorrect admin PIN.'); setSaving(false); return; }
      const updated = await api.invoices.cancel(invoice.id, { reason: reason.trim(), cancelledBy: user.username });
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
      title={`Cancel / Void Invoice ${invoice.invoice_number}`}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Back</Button>
          <Button variant="danger" onClick={submit} disabled={saving}>Confirm Cancel</Button>
        </>
      }
    >
      <p className="text-muted">This will reverse stock for all items and mark the invoice as cancelled. The invoice number will not be reused (standard practice for audit integrity).</p>
      <Field label="Reason" error={error && error.includes('reason') ? error : null}>
        <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Customer returned goods, entry error" autoFocus />
      </Field>
      <Field label="Any Admin's PIN (to authorize)">
        <input type="password" value={adminPin} onChange={(e) => setAdminPin(e.target.value)} maxLength={6} autoComplete="off" />
      </Field>
      {error && !error.includes('reason') && <p className="field-error">{error}</p>}
    </Modal>
  );
}
