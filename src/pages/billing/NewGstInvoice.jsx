import { InvoiceForm } from '../../components/billing/InvoiceForm';

export default function NewGstInvoice() {
  return (
    <div>
      <div className="page-header"><h1>New GST Invoice</h1></div>
      <InvoiceForm invoiceType="gst" />
    </div>
  );
}
