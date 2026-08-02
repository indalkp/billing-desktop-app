import { useEffect, useState } from 'react';
import { api } from '../../lib/api';
import { formatCurrency, formatDate } from '../../lib/formatters';
import { downloadCsv } from '../../lib/csv';
import { Button } from '../../components/ui/Button';
import { InfoTip } from '../../components/ui/InfoTip';
import { PrintPreviewModal } from '../../components/ui/PrintPreviewModal';
import { DonutChart } from '../../components/ui/DonutChart';
import { buildReportHtml } from '../../lib/printTemplates';

export default function GstSummary() {
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [rows, setRows] = useState([]);
  const [company, setCompany] = useState(null);
  const [previewing, setPreviewing] = useState(false);
  const [loaded, setLoaded] = useState(false);

  async function reload() {
    setRows(await api.reports.gstSummary({ from: from || undefined, to: to || undefined }));
    setLoaded(true);
  }

  useEffect(() => {
    api.company.get().then(setCompany);
  }, []);

  useEffect(() => {
    reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [from, to]);

  const totals = rows.reduce((acc, r) => ({ cgst: acc.cgst + r.cgst, sgst: acc.sgst + r.sgst, igst: acc.igst + r.igst }), { cgst: 0, sgst: 0, igst: 0 });

  function buildHtml(paperSize) {
    return buildReportHtml(
      'GST Summary',
      from || to ? `${from ? formatDate(from) : 'Start'} – ${to ? formatDate(to) : 'Today'}` : 'All time',
      company || {},
      [
        { label: 'CGST', value: formatCurrency(totals.cgst) },
        { label: 'SGST', value: formatCurrency(totals.sgst) },
        { label: 'IGST', value: formatCurrency(totals.igst) },
      ],
      [
        { key: 'invoice_date', label: 'Date' },
        { key: 'cgst', label: 'CGST', num: true },
        { key: 'sgst', label: 'SGST', num: true },
        { key: 'igst', label: 'IGST', num: true },
      ],
      rows.map((r) => ({ invoice_date: formatDate(r.invoice_date), cgst: formatCurrency(r.cgst), sgst: formatCurrency(r.sgst), igst: formatCurrency(r.igst) })),
      paperSize
    );
  }

  return (
    <div>
      <div className="page-header">
        <h1>GST Summary <InfoTip term="cgst_sgst" /> <InfoTip term="igst" /></h1>
        <div className="flex-row">
          <Button variant="secondary" onClick={() => setPreviewing(true)} disabled={!loaded || !company}>Print</Button>
          <Button variant="secondary" onClick={() => downloadCsv('gst-summary.csv', rows)}>Export to Excel (CSV)</Button>
        </div>
      </div>
      <div className="flex-row mb-1">
        <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
        <input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
      </div>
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
      <table className="data-table">
        <thead><tr><th>Date</th><th>CGST</th><th>SGST</th><th>IGST</th></tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.invoice_date}><td>{formatDate(r.invoice_date)}</td><td>{formatCurrency(r.cgst)}</td><td>{formatCurrency(r.sgst)}</td><td>{formatCurrency(r.igst)}</td></tr>
          ))}
          {rows.length === 0 && <tr><td colSpan={4} className="text-muted">No GST invoices in this range.</td></tr>}
        </tbody>
      </table>
      {previewing && (
        <PrintPreviewModal
          title="GST Summary"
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
