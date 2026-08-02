import { useEffect, useMemo, useState } from 'react';
import { api } from '../../lib/api';
import { useAuth } from '../../lib/AuthContext';
import { useToast } from '../ui/Toast';
import { Button } from '../ui/Button';
import { Field } from '../ui/Field';
import { InfoTip } from '../ui/InfoTip';
import { InvoiceItemRow } from './InvoiceItemRow';
import { InvoicePreview } from './InvoicePreview';
import { CustomerForm } from '../customers/CustomerForm';
import { calcItem, calcInvoiceTotals } from '../../lib/gstCalc';
import { formatCurrency } from '../../lib/formatters';

let rowId = 0;
function emptyRow() {
  return { key: ++rowId, product_id: '', quantity: 1, rate: '', discount: 0 };
}

export function InvoiceForm({ invoiceType }) {
  const { user } = useAuth();
  const toast = useToast();
  const [company, setCompany] = useState(null);
  const [customers, setCustomers] = useState([]);
  const [products, setProducts] = useState([]);
  const [customerId, setCustomerId] = useState('');
  const [showAddCustomer, setShowAddCustomer] = useState(false);
  const [rows, setRows] = useState([emptyRow()]);
  const [paymentMode, setPaymentMode] = useState('cash');
  const [amountPaidOverride, setAmountPaidOverride] = useState(null);
  const [dueDate, setDueDate] = useState('');
  const [saving, setSaving] = useState(false);
  const [savedInvoice, setSavedInvoice] = useState(null);
  const [outstanding, setOutstanding] = useState(0);

  useEffect(() => {
    api.company.get().then(setCompany);
    api.customers.list().then(setCustomers);
    api.products.list().then(setProducts);
  }, []);

  useEffect(() => {
    if (customerId) api.customers.getOutstanding(Number(customerId)).then(setOutstanding);
    else setOutstanding(0);
  }, [customerId]);

  // Pre-fill a suggested due date the moment Credit is chosen (mirrors the backend's own
  // suggestDueDate() default of +15 days) — editable from there, never overwritten again.
  useEffect(() => {
    if (paymentMode === 'credit' && !dueDate) {
      const d = new Date();
      d.setDate(d.getDate() + 15);
      setDueDate(d.toISOString().slice(0, 10));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paymentMode]);

  const customer = customers.find((c) => c.id === Number(customerId));
  // Default to same-state (CGST+SGST) unless the customer's state is known AND differs from the
  // company's — most customers are local, so an unset state shouldn't silently produce IGST.
  const stateUnknown = !!customer && !customer.state;
  const sameState = !(customer && company?.state && customer.state && customer.state !== company.state);

  const computedRows = useMemo(
    () =>
      rows.map((row) => {
        const product = products.find((p) => p.id === Number(row.product_id));
        const rate = Number(row.rate) || (product ? product.sale_price : 0);
        const quantity = Number(row.quantity) || 0;
        const discount = Number(row.discount) || 0;
        const calc = product
          ? calcItem({ rate, quantity, discount, gstRate: product.gst_rate, invoiceType, sameState })
          : { taxable: 0, cgst: 0, sgst: 0, igst: 0, total: 0 };
        return { ...row, rate, quantity, discount, lineTotal: calc.total, calc, product };
      }),
    [rows, products, invoiceType, sameState]
  );

  const totals = useMemo(() => calcInvoiceTotals(computedRows.map((r) => r.calc)), [computedRows]);
  const amountPaid = amountPaidOverride !== null ? Number(amountPaidOverride) : paymentMode === 'credit' ? 0 : totals.total;

  const stockIssues = computedRows.filter((r) => r.product && r.quantity > r.product.current_stock && !company?.allow_negative_stock);

  // Part G: Customer Credit Limit — a soft, non-blocking heads-up, not a hard stop.
  const projectedOutstanding = outstanding + totals.total - amountPaid;
  const overCreditLimit =
    paymentMode === 'credit' && customer?.credit_limit != null && projectedOutstanding > customer.credit_limit;

  function updateRow(key, next) {
    setRows((rs) => rs.map((r) => (r.key === key ? next : r)));
  }
  function removeRow(key) {
    setRows((rs) => rs.filter((r) => r.key !== key));
  }
  function addRow() {
    setRows((rs) => [...rs, emptyRow()]);
  }

  async function handleAddCustomer(data) {
    const created = await api.customers.create(data);
    setCustomers((cs) => [...cs, created]);
    setCustomerId(String(created.id));
  }

  async function submit() {
    const validRows = computedRows.filter((r) => r.product_id && r.quantity > 0);
    if (validRows.length === 0) {
      toast.error('Add at least one product line');
      return;
    }
    if (stockIssues.length > 0) {
      toast.error(`Insufficient stock for: ${stockIssues.map((r) => r.product.name).join(', ')}`);
      return;
    }
    setSaving(true);
    try {
      const invoice = await api.invoices.create({
        customer_id: customerId ? Number(customerId) : null,
        user_id: user.id,
        invoice_type: invoiceType,
        payment_mode: paymentMode,
        amount_paid: amountPaid,
        items: validRows.map((r) => ({ product_id: Number(r.product_id), quantity: r.quantity, rate: r.rate, discount: r.discount })),
        due_date: paymentMode === 'credit' ? dueDate || undefined : undefined,
      });
      setSavedInvoice(invoice);
      toast.success(`Invoice ${invoice.invoice_number} saved`);
    } catch (e) {
      toast.error(e.message);
    } finally {
      setSaving(false);
    }
  }

  function startNew() {
    setSavedInvoice(null);
    setRows([emptyRow()]);
    setCustomerId('');
    setPaymentMode('cash');
    setAmountPaidOverride(null);
    api.products.list().then(setProducts); // refresh stock levels
  }

  if (savedInvoice) {
    return <InvoicePreview invoice={savedInvoice} company={company} onNew={startNew} />;
  }

  return (
    <div>
      <div className="card mb-1" style={{ marginBottom: 16 }}>
        <p className="card-title">Step 1 — Customer</p>
        <div className="flex-row">
          <select value={customerId} onChange={(e) => setCustomerId(e.target.value)} style={{ minWidth: 260 }}>
            <option value="">— Select customer —</option>
            {customers.map((c) => (
              <option key={c.id} value={c.id}>{c.name}{c.mobile ? ` (${c.mobile})` : ''}</option>
            ))}
          </select>
          <Button variant="secondary" size="sm" onClick={() => setShowAddCustomer(true)}>+ New Customer</Button>
        </div>
        {customer && company?.state && (
          stateUnknown ? (
            <p className="field-error mt-1">
              ⚠ This customer's state isn't set — assuming same-state (CGST + SGST) since that's the common case. Set their state in Customers for accurate GST if they're actually out of state.
            </p>
          ) : (
            <p className="text-muted mt-1">
              {sameState ? 'Same state as your business → CGST + SGST will apply.' : 'Different state → IGST will apply.'}
            </p>
          )
        )}
      </div>

      <div className="card mb-1" style={{ marginBottom: 16 }}>
        <p className="card-title">Step 2 — Items</p>
        <div className="scroll-modern" style={{ overflowX: 'auto' }}>
          <table className="data-table" style={{ minWidth: 720 }}>
            <thead>
              <tr><th>Product</th><th>HSN <InfoTip term="hsn_code" /></th><th>Qty</th><th>Rate</th><th>Discount</th><th>GST% <InfoTip term="gst_rate" /></th><th>Amount</th><th></th></tr>
            </thead>
            <tbody>
              {computedRows.map((row) => (
                <InvoiceItemRow key={row.key} row={row} products={products} onChange={(next) => updateRow(row.key, next)} onRemove={() => removeRow(row.key)} />
              ))}
            </tbody>
          </table>
        </div>
        <Button variant="secondary" size="sm" onClick={addRow} className="mt-1">+ Add Product Row</Button>
        {stockIssues.length > 0 && (
          <p className="field-error mt-1">Insufficient stock: {stockIssues.map((r) => `${r.product.name} (avail. ${r.product.current_stock})`).join(', ')}</p>
        )}
      </div>

      <div className="card mb-1" style={{ marginBottom: 16 }}>
        <p className="card-title">Step 3 — GST Auto-Calculation</p>
        <div className="totalline" style={{ display: 'flex', justifyContent: 'space-between' }}><span>Subtotal</span><span>{formatCurrency(totals.subtotal)}</span></div>
        {invoiceType === 'gst' && totals.cgst > 0 && <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>CGST <InfoTip term="cgst_sgst" /></span><span>{formatCurrency(totals.cgst)}</span></div>}
        {invoiceType === 'gst' && totals.sgst > 0 && <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>SGST <InfoTip term="cgst_sgst" /></span><span>{formatCurrency(totals.sgst)}</span></div>}
        {invoiceType === 'gst' && totals.igst > 0 && <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>IGST <InfoTip term="igst" /></span><span>{formatCurrency(totals.igst)}</span></div>}
        <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>Round Off <InfoTip term="round_off" /></span><span>{formatCurrency(totals.roundOff)}</span></div>
        <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700, fontSize: 16, marginTop: 6, borderTop: '1px solid var(--color-border)', paddingTop: 6 }}>
          <span>Total</span><span>{formatCurrency(totals.total)}</span>
        </div>
      </div>

      <div className="card mb-1" style={{ marginBottom: 16 }}>
        <p className="card-title">Step 4 — Payment</p>
        <div className="form-grid">
          <Field label="Payment Mode">
            <select value={paymentMode} onChange={(e) => setPaymentMode(e.target.value)}>
              <option value="cash">Cash</option>
              <option value="upi">UPI</option>
              <option value="credit">Credit</option>
            </select>
          </Field>
          <Field label="Amount Paid Now ₹" hint={paymentMode === 'credit' ? 'payment_mode_credit' : undefined}>
            <input type="number" step="0.01" value={amountPaid} onChange={(e) => setAmountPaidOverride(e.target.value)} />
          </Field>
          {paymentMode === 'credit' && (
            <Field label="Due Date">
              <input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
            </Field>
          )}
        </div>
        {overCreditLimit && (
          <p className="field-error mt-1">
            ⚠ This will put {customer.name} {formatCurrency(projectedOutstanding - customer.credit_limit)} over their {formatCurrency(customer.credit_limit)} credit limit <InfoTip term="credit_limit" /> — you can still save if that's fine.
          </p>
        )}
      </div>

      <Button onClick={submit} disabled={saving}>Step 5 — Save Invoice{invoiceType === 'gst' ? ' (GST)' : ''}</Button>

      {showAddCustomer && (
        <CustomerForm onSave={handleAddCustomer} onClose={() => setShowAddCustomer(false)} />
      )}
    </div>
  );
}
