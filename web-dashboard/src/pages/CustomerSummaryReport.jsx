import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { formatCurrency } from '../../../src/lib/formatters';
import { defaultFrom } from '../lib/dateRange';

export default function CustomerSummaryReport() {
  const [from, setFrom] = useState(defaultFrom);
  const [to, setTo] = useState('');
  const [rows, setRows] = useState([]);

  useEffect(() => {
    api.reports.customerSummary({ from, to }).then(setRows);
  }, [from, to]);

  return (
    <div>
      <div className="page-header"><h1>Customer-wise Summary</h1></div>
      <div className="flex-row mb-1">
        <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
        <input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
        {from && <button className="btn btn-ghost btn-sm" onClick={() => setFrom('')}>Show all time</button>}
      </div>
      <p className="text-muted" style={{ fontSize: 11.5, marginTop: -4 }}>Defaults to the last 30 days for faster loading — widen the range or clear it anytime.</p>
      <div className="table-scroll">
        <table className="data-table">
          <thead><tr><th>Customer</th><th>Mobile</th><th>Total Purchased</th><th>Total Paid</th><th>Outstanding</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td>{r.name}</td><td className="text-muted">{r.mobile || '—'}</td>
                <td>{formatCurrency(r.total_purchased)}</td><td>{formatCurrency(r.total_paid)}</td>
                <td>{formatCurrency(r.total_purchased - r.total_paid)}</td>
              </tr>
            ))}
            {rows.length === 0 && <tr><td colSpan={5} className="text-muted">No customers yet.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
