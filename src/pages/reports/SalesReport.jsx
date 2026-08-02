import { useEffect, useState } from 'react';
import { api } from '../../lib/api';
import { formatCurrency, formatDate } from '../../lib/formatters';
import { downloadCsv } from '../../lib/csv';
import { Button } from '../../components/ui/Button';
import { PrintPreviewModal } from '../../components/ui/PrintPreviewModal';
import { buildReportHtml } from '../../lib/printTemplates';

export default function SalesReport() {
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [data, setData] = useState({ rows: [], summary: {} });
  const [company, setCompany] = useState(null);
  const [previewing, setPreviewing] = useState(false);
  const [loaded, setLoaded] = useState(false);

  async function reload() {
    setData(await api.reports.sales({ from: from || undefined, to: to || undefined }));
    setLoaded(true);
  }

  useEffect(() => {
    api.company.get().then(setCompany);
  }, []);

  useEffect(() => {
    reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [from, to]);

  function buildHtml(paperSize) {
    return buildReportHtml(
      'Sales Report',
      from || to ? `${from ? formatDate(from) : 'Start'} – ${to ? formatDate(to) : 'Today'}` : 'All time',
      company || {},
      [
        { label: 'Invoices', value: String(data.summary.invoice_count || 0) },
        { label: 'Total Sales', value: formatCurrency(data.summary.total_sales) },
        { label: 'Total GST', value: formatCurrency(data.summary.total_gst) },
      ],
      [
        { key: 'invoice_date', label: 'Date' },
        { key: 'invoice_count', label: 'Invoices', num: true },
        { key: 'total_sales', label: 'Total Sales', num: true },
        { key: 'total_gst', label: 'Total GST', num: true },
      ],
      data.rows.map((r) => ({ invoice_date: formatDate(r.invoice_date), invoice_count: r.invoice_count, total_sales: formatCurrency(r.total_sales), total_gst: formatCurrency(r.total_gst) })),
      paperSize
    );
  }

  return (
    <div>
      <div className="page-header">
        <h1>Sales Report</h1>
        <div className="flex-row">
          <Button variant="secondary" onClick={() => setPreviewing(true)} disabled={!loaded || !company}>Print</Button>
          <Button variant="secondary" onClick={() => downloadCsv('sales-report.csv', data.rows)}>Export to Excel (CSV)</Button>
        </div>
      </div>
      <div className="flex-row mb-1">
        <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
        <input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
      </div>
      <div className="stat-grid">
        <div className="card"><p className="card-title">Invoices</p><p className="card-value">{data.summary.invoice_count || 0}</p></div>
        <div className="card"><p className="card-title">Total Sales</p><p className="card-value">{formatCurrency(data.summary.total_sales)}</p></div>
        <div className="card"><p className="card-title">Total GST</p><p className="card-value">{formatCurrency(data.summary.total_gst)}</p></div>
      </div>
      <table className="data-table">
        <thead><tr><th>Date</th><th>Invoices</th><th>Total Sales</th><th>Total GST</th></tr></thead>
        <tbody>
          {data.rows.map((r) => (
            <tr key={r.invoice_date}><td>{formatDate(r.invoice_date)}</td><td>{r.invoice_count}</td><td>{formatCurrency(r.total_sales)}</td><td>{formatCurrency(r.total_gst)}</td></tr>
          ))}
          {data.rows.length === 0 && <tr><td colSpan={4} className="text-muted">No sales in this range.</td></tr>}
        </tbody>
      </table>
      {previewing && (
        <PrintPreviewModal
          title="Sales Report"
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
