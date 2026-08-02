import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { formatCurrency } from '../../../src/lib/formatters';

export default function Customers() {
  const [rows, setRows] = useState([]);

  useEffect(() => {
    api.customers.list().then(setRows);
  }, []);

  return (
    <div>
      <div className="page-header"><h1>Customers</h1></div>
      <div className="table-scroll">
        <table className="data-table">
          <thead><tr><th>Name</th><th>Mobile</th><th>State</th><th>GSTIN</th><th>Credit Limit</th></tr></thead>
          <tbody>
            {rows.map((c) => (
              <tr key={c.id}>
                <td>{c.name}</td><td className="text-muted">{c.mobile || '—'}</td><td>{c.state || '—'}</td>
                <td className="text-muted">{c.gstin || '—'}</td>
                <td>{c.credit_limit ? formatCurrency(c.credit_limit) : '—'}</td>
              </tr>
            ))}
            {rows.length === 0 && <tr><td colSpan={5} className="text-muted">No customers yet.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
