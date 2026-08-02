import { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { api } from '../../lib/api';
import { formatCurrency, formatDate } from '../../lib/formatters';
import { PurchaseHistory } from '../../components/customers/PurchaseHistory';
import { RecordPaymentModal } from '../../components/billing/RecordPaymentModal';
import { Button } from '../../components/ui/Button';
import { useToast } from '../../components/ui/Toast';

export default function CustomerDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const [customer, setCustomer] = useState(null);
  const [invoices, setInvoices] = useState([]);
  const [paymentTarget, setPaymentTarget] = useState(null);

  function reload() {
    api.customers.get(id).then(setCustomer);
    api.customers.purchaseHistory(id).then(setInvoices);
  }

  useEffect(() => {
    reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  if (!customer) return <p className="text-muted">Loading…</p>;

  const totalPurchased = invoices.filter((i) => i.status === 'active').reduce((s, i) => s + i.total, 0);
  const totalPaid = invoices.filter((i) => i.status === 'active').reduce((s, i) => s + i.amount_paid, 0);
  const outstanding = +(totalPurchased + customer.opening_balance - totalPaid).toFixed(2);
  const unpaidInvoices = invoices.filter((i) => i.status === 'active' && i.payment_status !== 'paid').sort((a, b) => (a.due_date || '9999').localeCompare(b.due_date || '9999'));

  const waLink = customer.mobile
    ? `https://wa.me/91${customer.mobile}?text=${encodeURIComponent(`Hi ${customer.name}, this is a reminder about your outstanding balance of ${formatCurrency(outstanding)}. Please pay at your convenience. Thank you!`)}`
    : null;
  const smsLink = customer.mobile ? `sms:${customer.mobile}` : null;
  const mailLink = customer.email ? `mailto:${customer.email}?subject=${encodeURIComponent('Payment Reminder')}` : null;

  return (
    <div>
      <div className="page-header">
        <Button variant="ghost" onClick={() => navigate('/customers')}>← Back</Button>
      </div>
      <h1>{customer.name}</h1>
      <p className="text-muted">{customer.mobile || 'No mobile (walk-in)'} · {customer.state || 'No state'} · {customer.gstin || 'No GSTIN'}</p>

      <div className="stat-grid">
        <div className="card"><p className="card-title">Total Purchased</p><p className="card-value">{formatCurrency(totalPurchased)}</p></div>
        <div className="card"><p className="card-title">Total Paid</p><p className="card-value">{formatCurrency(totalPaid)}</p></div>
        <div className="card"><p className="card-title">Outstanding</p><p className="card-value">{formatCurrency(outstanding)}</p></div>
      </div>

      <div className="card mb-1" style={{ marginBottom: 18 }}>
        <p className="card-title">Communication</p>
        <div className="flex-row">
          <Button variant="secondary" disabled={!waLink} onClick={() => waLink && window.open(waLink, '_blank')}>📱 WhatsApp</Button>
          <Button variant="secondary" disabled={!smsLink} onClick={() => smsLink && window.open(smsLink)}>💬 SMS</Button>
          <Button variant="secondary" disabled={!mailLink} onClick={() => mailLink && window.open(mailLink)}>📧 Email</Button>
        </div>
        {unpaidInvoices.length > 0 && (
          <div className="mt-1">
            <p className="text-muted" style={{ fontSize: 12.5 }}>Payment Reminders — {unpaidInvoices.length} unpaid invoice(s), soonest due first:</p>
            {unpaidInvoices.slice(0, 5).map((i) => (
              <div key={i.id} className="flex-row" style={{ justifyContent: 'space-between', fontSize: 13, padding: '4px 0' }}>
                <span>{i.invoice_number} — {formatCurrency(i.total - i.amount_paid)} pending</span>
                <div className="flex-row">
                  <span className="text-muted">{i.due_date ? `Due ${formatDate(i.due_date)}` : 'No due date'}</span>
                  <Button size="sm" onClick={() => setPaymentTarget(i)}>Record Payment</Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <p className="card-title">Purchase History</p>
      <PurchaseHistory invoices={invoices} />

      {paymentTarget && (
        <RecordPaymentModal
          invoice={paymentTarget}
          onDone={() => { toast.success('Payment recorded'); reload(); }}
          onClose={() => setPaymentTarget(null)}
        />
      )}
    </div>
  );
}
