import { useEffect, useState } from 'react';
import { api } from '../../lib/api';
import { formatCurrency, formatDate } from '../../lib/formatters';
import { useToast } from '../../components/ui/Toast';
import { Button } from '../../components/ui/Button';
import { CancelInvoiceModal } from '../../components/billing/CancelInvoiceModal';
import { EditInvoiceModal } from '../../components/billing/EditInvoiceModal';
import { RecordPaymentModal } from '../../components/billing/RecordPaymentModal';
import { PrintPreviewModal } from '../../components/ui/PrintPreviewModal';
import { buildInvoiceHtml } from '../../lib/printTemplates';

export default function InvoiceHistory() {
  const toast = useToast();
  const [invoices, setInvoices] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [company, setCompany] = useState(null);
  const [filters, setFilters] = useState({ from: '', to: '', customerId: '', invoiceType: '', status: '' });
  const [cancelTarget, setCancelTarget] = useState(null);
  const [editTarget, setEditTarget] = useState(null);
  const [paymentTarget, setPaymentTarget] = useState(null);
  const [printTarget, setPrintTarget] = useState(null);

  async function reload() {
    setInvoices(
      await api.invoices.list({
        from: filters.from || undefined,
        to: filters.to || undefined,
        customerId: filters.customerId || undefined,
        invoiceType: filters.invoiceType || undefined,
        status: filters.status || undefined,
      })
    );
  }

  useEffect(() => {
    api.customers.list().then(setCustomers);
    api.company.get().then(setCompany);
  }, []);

  useEffect(() => {
    reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filters]);

  async function doPrint(invoiceId) {
    const invoice = await api.invoices.get(invoiceId);
    setPrintTarget(invoice);
  }

  function customerFor(inv) {
    return customers.find((c) => c.id === inv.customer_id);
  }

  function isOverLimit(inv) {
    const c = customerFor(inv);
    return !!c && c.credit_limit != null && c.outstanding > c.credit_limit;
  }

  async function sendReminder(inv) {
    try {
      const res = await api.customers.sendCreditReminder(inv.customer_id);
      if (!res.sent_to.whatsapp && !res.sent_to.email) {
        toast.error('This customer has no mobile number or email on file — nothing to send to.');
      } else {
        toast.success(`Reminder sent via ${[res.sent_to.whatsapp && 'WhatsApp', res.sent_to.email && 'Email'].filter(Boolean).join(' & ')}`);
      }
    } catch (e) {
      toast.error(e.message);
    }
  }

  function onStatusClick(inv) {
    if (inv.status !== 'active') return; // Cancelled is informational only
    if (company?.invoice_edit_locked) setCancelTarget(inv);
    else setEditTarget(inv);
  }

  function onPaymentClick(inv) {
    if (inv.status === 'active' && inv.payment_status !== 'paid') setPaymentTarget(inv);
  }

  return (
    <div>
      <div className="page-header"><h1>Invoice History</h1></div>

      <div className="flex-row mb-1" style={{ flexWrap: 'wrap' }}>
        <input type="date" value={filters.from} onChange={(e) => setFilters((f) => ({ ...f, from: e.target.value }))} />
        <input type="date" value={filters.to} onChange={(e) => setFilters((f) => ({ ...f, to: e.target.value }))} />
        <select value={filters.customerId} onChange={(e) => setFilters((f) => ({ ...f, customerId: e.target.value }))}>
          <option value="">All Customers</option>
          {customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <select value={filters.invoiceType} onChange={(e) => setFilters((f) => ({ ...f, invoiceType: e.target.value }))}>
          <option value="">GST + Non-GST</option>
          <option value="gst">GST Only</option>
          <option value="nongst">Non-GST Only</option>
        </select>
        <select value={filters.status} onChange={(e) => setFilters((f) => ({ ...f, status: e.target.value }))}>
          <option value="">All Status</option>
          <option value="active">Active</option>
          <option value="cancelled">Cancelled</option>
        </select>
      </div>

      <table className="data-table">
        <thead>
          <tr><th>Invoice #</th><th>Date</th><th>Customer</th><th>Type</th><th>Total</th><th>Payment</th><th>Status</th><th></th></tr>
        </thead>
        <tbody>
          {invoices.map((inv) => (
            <tr key={inv.id}>
              <td>{inv.invoice_number}</td>
              <td>{formatDate(inv.invoice_date)}</td>
              <td>{inv.customer_name || 'Walk-in Customer'}</td>
              <td>{inv.invoice_type === 'gst' ? 'GST' : 'Non-GST'}</td>
              <td>{formatCurrency(inv.total)}</td>
              <td>
                <button
                  className={`badge badge-${inv.payment_status === 'paid' ? 'success' : inv.payment_status === 'partial' ? 'warning' : 'danger'}`}
                  style={{ border: 'none', cursor: inv.status === 'active' && inv.payment_status !== 'paid' ? 'pointer' : 'default' }}
                  onClick={() => onPaymentClick(inv)}
                  title={inv.status === 'active' && inv.payment_status !== 'paid' ? 'Click to record a payment' : ''}
                >
                  {inv.payment_status}
                </button>
              </td>
              <td className="flex-row" style={{ gap: 6 }}>
                <button
                  className={`badge badge-${inv.status === 'cancelled' ? 'danger' : 'success'}`}
                  style={{ border: 'none', cursor: inv.status === 'active' ? 'pointer' : 'default' }}
                  onClick={() => onStatusClick(inv)}
                  title={inv.status === 'active' ? 'Click to edit or cancel this invoice' : ''}
                >
                  {inv.status === 'cancelled' ? 'Cancelled' : 'Active'}
                </button>
                {isOverLimit(inv) && (
                  <button
                    className="badge badge-danger"
                    style={{ border: 'none', cursor: 'pointer' }}
                    title="This customer is over their credit limit — click to send a payment reminder"
                    onClick={() => sendReminder(inv)}
                  >
                    🔔
                  </button>
                )}
              </td>
              <td>
                <Button size="sm" variant="secondary" onClick={() => doPrint(inv.id)}>Print</Button>
              </td>
            </tr>
          ))}
          {invoices.length === 0 && <tr><td colSpan={8} className="text-muted">No invoices found.</td></tr>}
        </tbody>
      </table>

      {cancelTarget && (
        <CancelInvoiceModal
          invoice={cancelTarget}
          onDone={() => { toast.success('Invoice cancelled, stock reversed'); reload(); }}
          onClose={() => setCancelTarget(null)}
        />
      )}
      {editTarget && (
        <EditInvoiceModal
          invoice={editTarget}
          onDone={() => { toast.success('Invoice updated'); reload(); }}
          onClose={() => setEditTarget(null)}
        />
      )}
      {paymentTarget && (
        <RecordPaymentModal
          invoice={paymentTarget}
          onDone={() => { toast.success('Payment recorded'); reload(); }}
          onClose={() => setPaymentTarget(null)}
        />
      )}
      {printTarget && (
        <PrintPreviewModal
          title={`Invoice ${printTarget.invoice_number}`}
          defaultPaperSize={company?.print_size || 'a4'}
          defaultOrientation={company?.print_orientation || 'portrait'}
          defaultTemplateStyle={company?.template_style || 'modern'}
          buildHtml={(paperSize, copyType, templateStyle) => buildInvoiceHtml(printTarget, company || {}, paperSize, copyType, templateStyle)}
          onClose={() => setPrintTarget(null)}
          onPrinted={({ paperSize, orientation }) => api.company.update({ print_size: paperSize, print_orientation: orientation })}
        />
      )}
    </div>
  );
}
