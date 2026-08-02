import { useNavigate } from 'react-router-dom';
import { formatCurrency, formatDate } from '../../lib/formatters';
import { Badge } from '../ui/Badge';

export function PurchaseHistory({ invoices }) {
  const navigate = useNavigate();
  if (invoices.length === 0) return <p className="text-muted">No invoices for this customer yet.</p>;

  return (
    <table className="data-table">
      <thead>
        <tr><th>Invoice #</th><th>Date</th><th>Total</th><th>Status</th><th>Due</th></tr>
      </thead>
      <tbody>
        {invoices.map((i) => (
          <tr key={i.id} style={{ cursor: 'pointer' }} onClick={() => navigate('/billing/history')}>
            <td>{i.invoice_number}</td>
            <td>{formatDate(i.invoice_date)}</td>
            <td>{formatCurrency(i.total)}</td>
            <td>
              {i.status === 'cancelled'
                ? <Badge variant="danger">Cancelled</Badge>
                : <Badge variant={i.payment_status === 'paid' ? 'success' : i.payment_status === 'partial' ? 'warning' : 'danger'}>{i.payment_status}</Badge>}
            </td>
            <td className="text-muted">{i.due_date ? formatDate(i.due_date) : '—'}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
