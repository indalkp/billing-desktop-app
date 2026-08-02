import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { formatCurrency } from '../../../src/lib/formatters';
import { Badge } from '../../../src/components/ui/Badge';

export default function Products() {
  const [rows, setRows] = useState([]);

  useEffect(() => {
    api.products.list().then(setRows);
  }, []);

  return (
    <div>
      <div className="page-header"><h1>Products</h1></div>
      <div className="table-scroll">
        <table className="data-table">
          <thead><tr><th>Name</th><th>HSN</th><th>Sale Price</th><th>GST %</th><th>Stock</th></tr></thead>
          <tbody>
            {rows.map((p) => (
              <tr key={p.id}>
                <td>{p.name}</td><td className="text-muted">{p.hsn_code || '—'}</td>
                <td>{formatCurrency(p.sale_price)}</td><td>{p.gst_rate}%</td>
                <td>
                  {p.current_stock} {p.unit}{' '}
                  {Number(p.current_stock) < Number(p.min_stock_level) && <Badge variant="warning">Low</Badge>}
                </td>
              </tr>
            ))}
            {rows.length === 0 && <tr><td colSpan={5} className="text-muted">No products yet.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
