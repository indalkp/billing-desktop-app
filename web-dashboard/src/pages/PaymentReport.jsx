import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { formatCurrency } from '../../../src/lib/formatters';
import { defaultFrom } from '../lib/dateRange';

export default function PaymentReport() {
  const [from, setFrom] = useState(defaultFrom);
  const [to, setTo] = useState('');
  const [rows, setRows] = useState([]);

  useEffect(() => {
    api.reports.payment({ from, to }).then(setRows);
  }, [from, to]);

  return (
    <div>
      <div className="page-header"><h1>Payment Report</h1></div>
      <div className="flex-row mb-1">
        <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
        <input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
        {from && <button className="btn btn-ghost btn-sm" onClick={() => setFrom('')}>Show all time</button>}
      </div>
      <p className="text-muted" style={{ fontSize: 11.5, marginTop: -4 }}>Defaults to the last 30 days for faster loading — widen the range or clear it anytime.</p>
      <div className="table-scroll">
        <table className="data-table">
          <thead><tr><th>Payment Mode</th><th>Status</th><th>Count</th><th>Total</th></tr></thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i}><td>{r.payment_mode}</td><td>{r.payment_status}</td><td>{r.count}</td><td>{formatCurrency(r.total)}</td></tr>
            ))}
            {rows.length === 0 && <tr><td colSpan={4} className="text-muted">No payments in this range.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
