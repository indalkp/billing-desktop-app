import { useEffect, useState } from 'react';
import { api } from '../../lib/api';
import { formatDate } from '../../lib/formatters';
import { downloadCsv } from '../../lib/csv';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { PrintPreviewModal } from '../../components/ui/PrintPreviewModal';
import { BarChart } from '../../components/ui/BarChart';
import { buildReportHtml } from '../../lib/printTemplates';

export default function StockReport() {
  const [data, setData] = useState({ levels: [], lowStock: [], movements: [] });
  const [company, setCompany] = useState(null);
  const [previewing, setPreviewing] = useState(false);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    api.reports.stock().then((d) => { setData(d); setLoaded(true); });
    api.company.get().then(setCompany);
  }, []);

  function buildHtml(paperSize) {
    return buildReportHtml(
      'Stock Report',
      `${data.lowStock.length} product(s) low on stock`,
      company || {},
      null,
      [
        { key: 'name', label: 'Product' },
        { key: 'stock', label: 'Stock', num: true },
        { key: 'min', label: 'Min Level', num: true },
        { key: 'status', label: 'Status' },
      ],
      data.levels.map((p) => ({ name: p.name, stock: `${p.current_stock} ${p.unit}`, min: p.min_stock_level, status: p.current_stock < p.min_stock_level ? 'Low' : 'OK' })),
      paperSize
    );
  }

  return (
    <div>
      <div className="page-header">
        <h1>Stock Report</h1>
        <div className="flex-row">
          <Button variant="secondary" onClick={() => setPreviewing(true)} disabled={!loaded || !company}>Print</Button>
          <Button variant="secondary" onClick={() => downloadCsv('stock-report.csv', data.levels)}>Export to Excel (CSV)</Button>
        </div>
      </div>

      <div className="card mb-1">
        <p className="card-title">Stock Levels by Product</p>
        <BarChart
          data={data.levels.slice(0, 10).map((p) => ({ label: p.name, value: p.current_stock }))}
          valueFormatter={(v) => String(v)}
          color={'#2F80ED'}
        />
      </div>

      <p className="card-title">Current Stock Levels ({data.lowStock.length} low)</p>
      <table className="data-table mb-1">
        <thead><tr><th>Product</th><th>Stock</th><th>Min Level</th><th>Status</th></tr></thead>
        <tbody>
          {data.levels.map((p) => (
            <tr key={p.id}>
              <td>{p.name}</td><td>{p.current_stock} {p.unit}</td><td className="text-muted">{p.min_stock_level}</td>
              <td>{p.current_stock < p.min_stock_level ? <Badge variant="warning">Low</Badge> : <Badge variant="success">OK</Badge>}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <p className="card-title mt-1">Recent Stock Movements</p>
      <table className="data-table">
        <thead><tr><th>Date</th><th>Product</th><th>Change</th><th>Reason</th><th>By</th></tr></thead>
        <tbody>
          {data.movements.map((m) => (
            <tr key={m.id}>
              <td>{formatDate(m.created_at)}</td><td>{m.product_name}</td>
              <td>{m.quantity > 0 ? `+${m.quantity}` : m.quantity}</td>
              <td className="text-muted">{m.reason || '—'}</td><td className="text-muted">{m.adjusted_by || '—'}</td>
            </tr>
          ))}
          {data.movements.length === 0 && <tr><td colSpan={5} className="text-muted">No adjustments recorded yet.</td></tr>}
        </tbody>
      </table>
      {previewing && (
        <PrintPreviewModal
          title="Stock Report"
          defaultPaperSize={company?.print_size || 'a4'}
          defaultOrientation={company?.print_orientation || 'portrait'}
          buildHtml={buildHtml}
          onClose={() => setPreviewing(false)}
          onPrinted={({ paperSize, orientation }) => api.company.update({ print_size: paperSize, print_orientation: orientation })}
        />
      )}
    </div>
  );
}
