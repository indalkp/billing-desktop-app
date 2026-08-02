import { useEffect, useState } from 'react';
import { api } from '../../lib/api';
import { formatCurrency } from '../../lib/formatters';
import { downloadCsv } from '../../lib/csv';
import { Button } from '../../components/ui/Button';
import { PrintPreviewModal } from '../../components/ui/PrintPreviewModal';
import { buildReportHtml } from '../../lib/printTemplates';

export default function PaymentReport() {
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [rows, setRows] = useState([]);
  const [company, setCompany] = useState(null);
  const [previewing, setPreviewing] = useState(false);
  const [loaded, setLoaded] = useState(false);

  async function reload() {
    setRows(await api.reports.payment({ from: from || undefined, to: to || undefined }));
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
      'Payment Report',
      from || to ? `${from || 'Start'} – ${to || 'Today'}` : 'All time',
      company || {},
      null,
      [
        { key: 'payment_mode', label: 'Payment Mode' },
        { key: 'payment_status', label: 'Status' },
        { key: 'count', label: 'Count', num: true },
        { key: 'total', label: 'Total', num: true },
      ],
      rows.map((r) => ({ payment_mode: r.payment_mode, payment_status: r.payment_status, count: r.count, total: formatCurrency(r.total) })),
      paperSize
    );
  }

  return (
    <div>
      <div className="page-header">
        <h1>Payment Report</h1>
        <div className="flex-row">
          <Button variant="secondary" onClick={() => setPreviewing(true)} disabled={!loaded || !company}>Print</Button>
          <Button variant="secondary" onClick={() => downloadCsv('payment-report.csv', rows)}>Export to Excel (CSV)</Button>
        </div>
      </div>
      <div className="flex-row mb-1">
        <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
        <input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
      </div>
      <table className="data-table">
        <thead><tr><th>Payment Mode</th><th>Status</th><th>Count</th><th>Total</th></tr></thead>
        <tbody>
          {rows.map((r, idx) => (
            <tr key={idx}><td style={{ textTransform: 'capitalize' }}>{r.payment_mode}</td><td style={{ textTransform: 'capitalize' }}>{r.payment_status}</td><td>{r.count}</td><td>{formatCurrency(r.total)}</td></tr>
          ))}
          {rows.length === 0 && <tr><td colSpan={4} className="text-muted">No data in this range.</td></tr>}
        </tbody>
      </table>
      {previewing && (
        <PrintPreviewModal
          title="Payment Report"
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
