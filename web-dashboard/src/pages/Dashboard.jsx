import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { formatCurrency, formatDate } from '../../../src/lib/formatters';
import { BarChart } from '../../../src/components/ui/BarChart';

export default function Dashboard() {
  const [data, setData] = useState(null);
  const [salesTrend, setSalesTrend] = useState([]);

  useEffect(() => {
    api.dashboard().then(setData);
    api.reports.sales().then((res) => {
      // Build the same last-14-days trend the desktop Dashboard shows, from the daily rows.
      const byDate = {};
      res.rows.forEach((r) => { byDate[r.invoice_date] = r.total_sales; });
      const trend = Array.from({ length: 14 }, (_, i) => {
        const d = new Date();
        d.setDate(d.getDate() - (13 - i));
        const iso = d.toISOString().slice(0, 10);
        return { label: d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }), value: byDate[iso] || 0 };
      });
      setSalesTrend(trend);
    });
  }, []);

  if (!data) return <p className="text-muted">Loading…</p>;

  return (
    <div>
      <div className="page-header"><h1>Dashboard</h1></div>

      <div className="stat-grid">
        <div className="card">
          <p className="card-title">Today's Sales</p>
          <p className="card-value">{formatCurrency(data.todaysSales)}</p>
        </div>
        <div className="card">
          <p className="card-title">Low Stock Alerts</p>
          <p className="card-value">{data.lowStockCount}</p>
        </div>
      </div>

      <div className="card mb-1">
        <p className="card-title">Sales Trend (Last 14 Days)</p>
        <BarChart data={salesTrend} valueFormatter={(v) => (v > 0 ? formatCurrency(v).replace('.00', '') : '')} />
      </div>

      <div className="card">
        <p className="card-title">Recent Invoices</p>
        {(data.recentInvoices || []).length === 0 && <p className="text-muted">No invoices yet.</p>}
        {(data.recentInvoices || []).map((inv) => (
          <div key={inv.invoice_number} className="flex-row" style={{ justifyContent: 'space-between', padding: '8px 0', borderBottom: '1px solid var(--color-border)' }}>
            <div>
              <strong>{inv.invoice_number}</strong>
              <div className="text-muted">{formatDate(inv.invoice_date)}</div>
            </div>
            <div>{formatCurrency(inv.total)}</div>
          </div>
        ))}
      </div>
    </div>
  );
}
