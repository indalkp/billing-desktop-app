import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { formatCurrency, formatDate } from '../../../src/lib/formatters';
import { DonutChart } from '../../../src/components/ui/DonutChart';
import { defaultFrom } from '../lib/dateRange';

export default function GstSummary() {
  const [from, setFrom] = useState(defaultFrom);
  const [to, setTo] = useState('');
  const [rows, setRows] = useState([]);

  useEffect(() => {
    api.reports.gstSummary({ from, to }).then(setRows);
  }, [from, to]);

  const totals = rows.reduce((acc, r) => ({ cgst: acc.cgst + r.cgst, sgst: acc.sgst + r.sgst, igst: acc.igst + r.igst }), { cgst: 0, sgst: 0, igst: 0 });

  return (
    <div>
      <div className="page-header"><h1>GST Summary</h1></div>
      <div className="flex-row mb-1">
        <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
        <input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
        {from && <button className="btn btn-ghost btn-sm" onClick={() => setFrom('')}>Show all time</button>}
      </div>
      <p className="text-muted" style={{ fontSize: 11.5, marginTop: -4 }}>Defaults to the last 30 days for faster loading — widen the range or clear it anytime.</p>
      <div className="stat-grid">
        <div className="card"><p className="card-title">CGST</p><p className="card-value">{formatCurrency(totals.cgst)}</p></div>
        <div className="card"><p className="card-title">SGST</p><p className="card-value">{formatCurrency(totals.sgst)}</p></div>
        <div className="card"><p className="card-title">IGST</p><p className="card-value">{formatCurrency(totals.igst)}</p></div>
      </div>
      <div className="card mb-1">
        <p className="card-title">GST Breakdown</p>
        <DonutChart
          data={[
            { label: 'CGST', value: totals.cgst, color: '#00BA8B', displayValue: formatCurrency(totals.cgst) },
            { label: 'SGST', value: totals.sgst, color: '#2F80ED', displayValue: formatCurrency(totals.sgst) },
            { label: 'IGST', value: totals.igst, color: '#F2994A', displayValue: formatCurrency(totals.igst) },
          ]}
        />
      </div>
      <div className="table-scroll">
        <table className="data-table">
          <thead><tr><th>Date</th><th>CGST</th><th>SGST</th><th>IGST</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.invoice_date}><td>{formatDate(r.invoice_date)}</td><td>{formatCurrency(r.cgst)}</td><td>{formatCurrency(r.sgst)}</td><td>{formatCurrency(r.igst)}</td></tr>
            ))}
            {rows.length === 0 && <tr><td colSpan={4} className="text-muted">No GST invoices in this range.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
