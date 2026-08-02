import { useEffect, useState } from 'react';
import { api } from '../../lib/api';
import { formatCurrency } from '../../lib/formatters';
import { useToast } from '../../components/ui/Toast';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { ProductForm } from '../../components/inventory/ProductForm';

export default function Products() {
  const toast = useToast();
  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [search, setSearch] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [modal, setModal] = useState(null);

  async function reload() {
    setProducts(await api.products.list({ search: search || undefined, categoryId: categoryId || undefined }));
  }

  useEffect(() => {
    api.categories.list().then(setCategories);
  }, []);

  useEffect(() => {
    reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search, categoryId]);

  async function save(data) {
    try {
      if (modal && modal !== 'new') await api.products.update(modal.id, data);
      else await api.products.create(data);
      toast.success('Product saved');
      await reload();
    } catch (e) {
      toast.error(e.message);
    }
  }

  async function remove(p) {
    if (!confirm(`Remove "${p.name}" from active products?`)) return;
    try {
      await api.products.delete(p.id);
      toast.success('Product removed');
      await reload();
    } catch (e) {
      toast.error(e.message);
    }
  }

  return (
    <div>
      <div className="page-header">
        <h1>Products</h1>
        <Button onClick={() => setModal('new')}>+ Add Product</Button>
      </div>

      <div className="flex-row" style={{ marginBottom: 14 }}>
        <input placeholder="Search by name or HSN…" value={search} onChange={(e) => setSearch(e.target.value)} style={{ maxWidth: 260, padding: '8px 10px', border: '1px solid var(--color-border)', borderRadius: 6 }} />
        <select value={categoryId} onChange={(e) => setCategoryId(e.target.value)} style={{ padding: '8px 10px', border: '1px solid var(--color-border)', borderRadius: 6 }}>
          <option value="">All Categories</option>
          {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      </div>

      <table className="data-table">
        <thead>
          <tr>
            <th>Name</th><th>Category</th><th>HSN</th><th>Unit</th><th>Sale Price</th><th>GST%</th><th>Stock</th><th></th>
          </tr>
        </thead>
        <tbody>
          {products.map((p) => (
            <tr key={p.id}>
              <td>{p.name}</td>
              <td className="text-muted">{p.category_name || '—'}</td>
              <td className="text-muted">{p.hsn_code || '—'}</td>
              <td>{p.unit}</td>
              <td>{formatCurrency(p.sale_price)}</td>
              <td>{p.gst_rate}%</td>
              <td>
                {p.current_stock} {p.current_stock < p.min_stock_level && <Badge variant="warning">Low</Badge>}
              </td>
              <td>
                <Button size="sm" variant="secondary" onClick={() => setModal(p)}>Edit</Button>{' '}
                <Button size="sm" variant="danger" onClick={() => remove(p)}>Delete</Button>
              </td>
            </tr>
          ))}
          {products.length === 0 && <tr><td colSpan={8} className="text-muted">No products found.</td></tr>}
        </tbody>
      </table>

      {modal && (
        <ProductForm initial={modal === 'new' ? null : modal} onSave={save} onClose={() => setModal(null)} />
      )}
    </div>
  );
}
