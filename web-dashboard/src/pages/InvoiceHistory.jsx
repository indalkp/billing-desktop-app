import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { formatCurrency, formatDate } from '../../../src/lib/formatters';
import { Badge } from '../../../src/components/ui/Badge';
import { defaultFrom } from '../lib/dateRange';

const PAGE_SIZE = 50;

// Same columns as the desktop InvoiceHistory, minus every action (Print/Record Payment/Cancel/
// Edit/reminder) — this is a view-only mirror, billing/editing stays on desktop. Page-wise
// loading (not just the 30-day default) is the reliable way to handle a genuinely large invoice
// history without ever shipping thousands of rows to the browser in one response.
export default function InvoiceHistory() {
  const [invoices, setInvoices] = useState([]);
  const [filters, setFilters] = useState({ from: defaultFrom(), to: '', invoiceType: '', status: '' });
  const [page, setPage] = useState(1);
  const [meta, setMeta] = useState({ total: 0, totalPages: 1 });
  const [loading, setLoading] = useState(true);

  useEffect(() => { setPage(1); }, [filters]);

  useEffect(() => {
    setLoading(true);
    api.invoices
      .list({ ...filters, page, pageSize: PAGE_SIZE })
      .then((res) => {
        setInvoices(res.rows);
        setMeta({ total: res.total, totalPages: res.totalPages });
        setLoading(false);
      });
  }, [filters, page]);

  return (
    <div>
      <div className="page-header"><h1>Invoice History</h1></div>

      <div className="flex-row mb-1" style={{ flexWrap: 'wrap' }}>
        <input type="date" value={filters.from} onChange={(e) => setFilters((f) => ({ ...f, from: e.target.value }))} />
        <input type="date" value={filters.to} onChange={(e) => setFilters((f) => ({ ...f, to: e.target.value }))} />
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
        {filters.from && <button className="btn btn-ghost btn-sm" onClick={() => setFilters((f) => ({ ...f, from: '' }))}>Show all time</button>}
      </div>
      <p className="text-muted" style={{ fontSize: 11.5, marginTop: -4 }}>Defaults to the last 30 days, {PAGE_SIZE} invoices per page — widen or clear the range anytime.</p>

      {loading ? (
        <p className="text-muted">Loading…</p>
      ) : (
        <>
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr><th>Invoice #</th><th>Date</th><th>Customer</th><th>Type</th><th>Total</th><th>Payment</th><th>Status</th></tr>
              </thead>
              <tbody>
                {invoices.map((inv) => (
                  <tr key={inv.id}>
                    <td>{inv.invoice_number}</td>
                    <td>{formatDate(inv.invoice_date)}</td>
                    <td>{inv.customer_name || 'Walk-in Customer'}</td>
                    <td>{inv.invoice_type === 'gst' ? 'GST' : 'Non-GST'}</td>
                    <td>{formatCurrency(inv.total)}</td>
                    <td><Badge variant={inv.payment_status === 'paid' ? 'success' : inv.payment_status === 'partial' ? 'warning' : 'danger'}>{inv.payment_status}</Badge></td>
                    <td>{inv.status === 'cancelled' ? <Badge variant="danger">Cancelled</Badge> : <Badge variant="success">Active</Badge>}</td>
                  </tr>
                ))}
                {invoices.length === 0 && <tr><td colSpan={7} className="text-muted">No invoices found.</td></tr>}
              </tbody>
            </table>
          </div>

          {meta.totalPages > 1 && (
            <div className="flex-row mt-1" style={{ justifyContent: 'center' }}>
              <button className="btn btn-secondary btn-sm" onClick={() => setPage((p) => Math.max(p - 1, 1))} disabled={page <= 1}>← Prev</button>
              <span className="text-muted" style={{ fontSize: 12.5 }}>Page {page} of {meta.totalPages} ({meta.total} invoices)</span>
              <button className="btn btn-secondary btn-sm" onClick={() => setPage((p) => Math.min(p + 1, meta.totalPages))} disabled={page >= meta.totalPages}>Next →</button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
