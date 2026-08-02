import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { formatDate } from '../../../src/lib/formatters';
import { Badge } from '../../../src/components/ui/Badge';
import { BarChart } from '../../../src/components/ui/BarChart';

export default function StockReport() {
  const [data, setData] = useState({ levels: [], lowStock: [], movements: [] });

  useEffect(() => {
    api.reports.stock().then(setData);
  }, []);

  return (
    <div>
      <div className="page-header"><h1>Stock Report</h1></div>

      <div className="card mb-1">
        <p className="card-title">Stock Levels by Product</p>
        <BarChart data={data.levels.slice(0, 10).map((p) => ({ label: p.name, value: p.current_stock }))} valueFormatter={(v) => String(v)} color="#2F80ED" />
      </div>

      <p className="card-title">Current Stock Levels ({data.lowStock.length} low)</p>
      <div className="table-scroll mb-1">
        <table className="data-table">
          <thead><tr><th>Product</th><th>Stock</th><th>Min Level</th><th>Status</th></tr></thead>
          <tbody>
            {data.levels.map((p) => (
              <tr key={p.id}>
                <td>{p.name}</td><td>{p.current_stock} {p.unit}</td><td className="text-muted">{p.min_stock_level}</td>
                <td>{Number(p.current_stock) < Number(p.min_stock_level) ? <Badge variant="warning">Low</Badge> : <Badge variant="success">OK</Badge>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <p className="card-title mt-1">Recent Stock Movements</p>
      <div className="table-scroll">
        <table className="data-table">
          <thead><tr><th>Date</th><th>Product</th><th>Change</th><th>Reason</th><th>By</th></tr></thead>
          <tbody>
            {data.movements.map((m, i) => (
              <tr key={i}>
                <td>{formatDate(m.created_at)}</td><td>{m.product_name}</td>
                <td>{m.quantity > 0 ? `+${m.quantity}` : m.quantity}</td>
                <td className="text-muted">{m.reason || '—'}</td><td className="text-muted">{m.adjusted_by || '—'}</td>
              </tr>
            ))}
            {data.movements.length === 0 && <tr><td colSpan={5} className="text-muted">No adjustments recorded yet.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
