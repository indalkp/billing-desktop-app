import { InvoiceForm } from '../../components/billing/InvoiceForm';

export default function NewNonGstInvoice() {
  return (
    <div>
      <div className="page-header"><h1>New Non-GST Invoice</h1></div>
      <p className="text-muted mb-1">Same flow as GST Invoice, but with no tax lines and a separate invoice number series (INV-0001, INV-0002…).</p>
      <InvoiceForm invoiceType="nongst" />
    </div>
  );
}
