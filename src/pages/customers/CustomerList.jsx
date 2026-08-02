import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../../lib/api';
import { formatCurrency } from '../../lib/formatters';
import { useToast } from '../../components/ui/Toast';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { CustomerForm } from '../../components/customers/CustomerForm';

export default function CustomerList() {
  const toast = useToast();
  const navigate = useNavigate();
  const [customers, setCustomers] = useState([]);
  const [search, setSearch] = useState('');
  const [hasBalance, setHasBalance] = useState(false);
  const [modal, setModal] = useState(null);

  async function reload() {
    setCustomers(await api.customers.list({ search: search || undefined, hasBalance: hasBalance || undefined }));
  }

  useEffect(() => {
    reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search, hasBalance]);

  async function save(data) {
    try {
      if (modal && modal !== 'new') await api.customers.update(modal.id, data);
      else await api.customers.create(data);
      toast.success('Customer saved');
      await reload();
    } catch (e) {
      toast.error(e.message);
    }
  }

  return (
    <div>
      <div className="page-header">
        <h1>Customers</h1>
        <Button onClick={() => setModal('new')}>+ Add Customer</Button>
      </div>

      <div className="flex-row" style={{ marginBottom: 14 }}>
        <input placeholder="Search by name, mobile, GSTIN…" value={search} onChange={(e) => setSearch(e.target.value)} style={{ maxWidth: 280, padding: '8px 10px', border: '1px solid var(--color-border)', borderRadius: 6 }} />
        <label className="flex-row" style={{ fontSize: 13 }}>
          <input type="checkbox" checked={hasBalance} onChange={(e) => setHasBalance(e.target.checked)} /> Has Outstanding Balance
        </label>
      </div>

      <table className="data-table">
        <thead>
          <tr><th>Name</th><th>Mobile</th><th>State</th><th>Purchased</th><th>Outstanding</th><th></th></tr>
        </thead>
        <tbody>
          {customers.map((c) => (
            <tr key={c.id} style={{ cursor: 'pointer' }} onClick={() => navigate(`/customers/${c.id}`)}>
              <td>{c.name}</td>
              <td className="text-muted">{c.mobile || '—'}</td>
              <td className="text-muted">{c.state || '—'}</td>
              <td>{formatCurrency(c.total_purchased)}</td>
              <td>{c.outstanding > 0 ? <Badge variant="warning">{formatCurrency(c.outstanding)}</Badge> : formatCurrency(0)}</td>
              <td onClick={(e) => e.stopPropagation()}>
                <Button size="sm" variant="secondary" onClick={() => setModal(c)}>Edit</Button>
              </td>
            </tr>
          ))}
          {customers.length === 0 && <tr><td colSpan={6} className="text-muted">No customers found.</td></tr>}
        </tbody>
      </table>

      {modal && <CustomerForm initial={modal === 'new' ? null : modal} onSave={save} onClose={() => setModal(null)} />}
    </div>
  );
}
