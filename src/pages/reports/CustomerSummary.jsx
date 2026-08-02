import { useEffect, useState } from 'react';
import { api } from '../../lib/api';
import { formatCurrency } from '../../lib/formatters';
import { downloadCsv } from '../../lib/csv';
import { Button } from '../../components/ui/Button';
import { PrintPreviewModal } from '../../components/ui/PrintPreviewModal';
import { buildReportHtml } from '../../lib/printTemplates';

export default function CustomerSummary() {
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [rows, setRows] = useState([]);
  const [company, setCompany] = useState(null);
  const [previewing, setPreviewing] = useState(false);
  const [loaded, setLoaded] = useState(false);

  async function reload() {
    setRows(await api.reports.customerSummary({ from: from || undefined, to: to || undefined }));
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
      'Customer-wise Summary',
      from || to ? `${from || 'Start'} – ${to || 'Today'}` : 'All time',
      company || {},
      null,
      [
        { key: 'name', label: 'Customer' },
        { key: 'mobile', label: 'Mobile' },
        { key: 'total_purchased', label: 'Total Purchased', num: true },
        { key: 'total_paid', label: 'Total Paid', num: true },
        { key: 'outstanding', label: 'Outstanding', num: true },
      ],
      rows.map((r) => ({ name: r.name, mobile: r.mobile || '—', total_purchased: formatCurrency(r.total_purchased), total_paid: formatCurrency(r.total_paid), outstanding: formatCurrency(r.total_purchased - r.total_paid) })),
      paperSize
    );
  }

  return (
    <div>
      <div className="page-header">
        <h1>Customer-wise Summary</h1>
        <div className="flex-row">
          <Button variant="secondary" onClick={() => setPreviewing(true)} disabled={!loaded || !company}>Print</Button>
          <Button variant="secondary" onClick={() => downloadCsv('customer-summary.csv', rows)}>Export to Excel (CSV)</Button>
        </div>
      </div>
      <div className="flex-row mb-1">
        <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
        <input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
      </div>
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
        </tbody>
      </table>
      {previewing && (
        <PrintPreviewModal
          title="Customer-wise Summary"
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
