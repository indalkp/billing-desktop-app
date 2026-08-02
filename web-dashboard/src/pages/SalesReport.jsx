import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { formatCurrency, formatDate } from '../../../src/lib/formatters';
import { defaultFrom } from '../lib/dateRange';

export default function SalesReport() {
  const [from, setFrom] = useState(defaultFrom);
  const [to, setTo] = useState('');
  const [data, setData] = useState({ rows: [], summary: {} });

  useEffect(() => {
    api.reports.sales({ from, to }).then(setData);
  }, [from, to]);

  return (
    <div>
      <div className="page-header"><h1>Sales Report</h1></div>
      <div className="flex-row mb-1">
        <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
        <input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
        {from && <button className="btn btn-ghost btn-sm" onClick={() => setFrom('')}>Show all time</button>}
      </div>
      <p className="text-muted" style={{ fontSize: 11.5, marginTop: -4 }}>Defaults to the last 30 days for faster loading — widen the range or clear it anytime.</p>
      <div className="stat-grid">
        <div className="card"><p className="card-title">Invoices</p><p className="card-value">{data.summary.invoice_count || 0}</p></div>
        <div className="card"><p className="card-title">Total Sales</p><p className="card-value">{formatCurrency(data.summary.total_sales)}</p></div>
        <div className="card"><p className="card-title">Total GST</p><p className="card-value">{formatCurrency(data.summary.total_gst)}</p></div>
      </div>
      <div className="table-scroll">
        <table className="data-table">
          <thead><tr><th>Date</th><th>Invoices</th><th>Total Sales</th><th>Total GST</th></tr></thead>
          <tbody>
            {data.rows.map((r) => (
              <tr key={r.invoice_date}><td>{formatDate(r.invoice_date)}</td><td>{r.invoice_count}</td><td>{formatCurrency(r.total_sales)}</td><td>{formatCurrency(r.total_gst)}</td></tr>
            ))}
            {data.rows.length === 0 && <tr><td colSpan={4} className="text-muted">No sales in this range.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
