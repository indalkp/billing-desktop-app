import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../../lib/api';
import { Button } from '../ui/Button';
import { PrintPreviewModal } from '../ui/PrintPreviewModal';
import { buildInvoiceHtml } from '../../lib/printTemplates';
import { formatCurrency, formatDate } from '../../lib/formatters';

export function InvoicePreview({ invoice, company, onNew }) {
  const navigate = useNavigate();
  const [previewing, setPreviewing] = useState(false);

  const itemsSummary = invoice.items.map((i) => `${i.product_name} x${i.quantity}`).join(', ');
  const waText = encodeURIComponent(
    `🧾 ${company?.name || ''} — Invoice ${invoice.invoice_number}\nItems: ${itemsSummary}\nTotal: ${formatCurrency(invoice.total)}\nPayment: ${invoice.payment_mode}\nThank you for your purchase!`
  );
  const waLink = invoice.customer?.mobile ? `https://wa.me/91${invoice.customer.mobile}?text=${waText}` : null;
  const smsLink = invoice.customer?.mobile ? `sms:${invoice.customer.mobile}?body=${waText}` : null;
  const mailLink = invoice.customer?.email ? `mailto:${invoice.customer.email}?subject=${encodeURIComponent(`Invoice ${invoice.invoice_number}`)}&body=${waText}` : null;

  return (
    <div className="card">
      <div className="page-header">
        <h1>Invoice {invoice.invoice_number} Saved</h1>
      </div>

      <p>
        <strong>{invoice.customer?.name || 'Walk-in Customer'}</strong> · {formatDate(invoice.invoice_date)}
        {invoice.due_date && <> · Due {formatDate(invoice.due_date)}</>}
      </p>
      <table className="data-table">
        <thead><tr><th>Item</th><th>Qty</th><th>Rate</th><th>Total</th></tr></thead>
        <tbody>
          {invoice.items.map((i) => (
            <tr key={i.id}><td>{i.product_name}</td><td>{i.quantity}</td><td>{formatCurrency(i.rate)}</td><td>{formatCurrency(i.total)}</td></tr>
          ))}
        </tbody>
      </table>
      <p style={{ textAlign: 'right', fontWeight: 700, fontSize: 16 }}>Total: {formatCurrency(invoice.total)}</p>

      <p className="text-muted">Step 6 — Share / Print Invoice. WhatsApp was already auto-sent via your configured webhook provider if a customer mobile number was on file.</p>

      <div className="flex-row">
        <Button onClick={() => setPreviewing(true)}>🖨️ Print</Button>
        <Button variant="secondary" disabled={!waLink} onClick={() => waLink && window.open(waLink, '_blank')}>📱 WhatsApp (manual re-send)</Button>
        <Button variant="secondary" disabled={!smsLink} onClick={() => smsLink && window.open(smsLink)}>💬 SMS</Button>
        <Button variant="secondary" disabled={!mailLink} onClick={() => mailLink && window.open(mailLink)}>📧 Email</Button>
      </div>

      <div className="flex-row mt-1">
        <Button variant="secondary" onClick={onNew}>+ New Invoice</Button>
        <Button variant="ghost" onClick={() => navigate('/billing/history')}>Go to Invoice History</Button>
      </div>

      {previewing && (
        <PrintPreviewModal
          title={`Invoice ${invoice.invoice_number}`}
          defaultPaperSize={company?.print_size || 'a4'}
          defaultOrientation={company?.print_orientation || 'portrait'}
          defaultTemplateStyle={company?.template_style || 'modern'}
          buildHtml={(paperSize, copyType, templateStyle) => buildInvoiceHtml(invoice, company || {}, paperSize, copyType, templateStyle)}
          onClose={() => setPreviewing(false)}
          onPrinted={({ paperSize, orientation }) => api.company.update({ print_size: paperSize, print_orientation: orientation })}
        />
      )}
    </div>
  );
}
