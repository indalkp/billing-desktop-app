import { useEffect, useState } from 'react';
import { api } from '../../lib/api';
import { useToast } from '../../components/ui/Toast';
import { Button } from '../../components/ui/Button';
import { CategoryForm } from '../../components/inventory/CategoryForm';

export default function Categories() {
  const toast = useToast();
  const [categories, setCategories] = useState([]);
  const [modal, setModal] = useState(null); // null | 'new' | category object

  async function reload() {
    setCategories(await api.categories.list());
  }

  useEffect(() => {
    reload();
  }, []);

  async function save(data) {
    try {
      if (modal && modal !== 'new') await api.categories.update(modal.id, data);
      else await api.categories.create(data);
      toast.success('Category saved');
      await reload();
    } catch (e) {
      toast.error(e.message);
    }
  }

  async function remove(cat) {
    if (!confirm(`Delete category "${cat.name}"? Products in it will keep their data, just uncategorised.`)) return;
    try {
      await api.categories.delete(cat.id);
      toast.success('Category deleted');
      await reload();
    } catch (e) {
      toast.error(e.message);
    }
  }

  return (
    <div>
      <div className="page-header">
        <h1>Categories</h1>
        <Button onClick={() => setModal('new')}>+ Add Category</Button>
      </div>

      <table className="data-table">
        <thead>
          <tr>
            <th>Name</th>
            <th>Description</th>
            <th>Products</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {categories.map((c) => (
            <tr key={c.id}>
              <td>{c.name}</td>
              <td className="text-muted">{c.description || '—'}</td>
              <td>{c.product_count}</td>
              <td>
                <Button size="sm" variant="secondary" onClick={() => setModal(c)}>Edit</Button>{' '}
                <Button size="sm" variant="danger" onClick={() => remove(c)}>Delete</Button>
              </td>
            </tr>
          ))}
          {categories.length === 0 && (
            <tr><td colSpan={4} className="text-muted">No categories yet.</td></tr>
          )}
        </tbody>
      </table>

      {modal && (
        <CategoryForm
          initial={modal === 'new' ? null : modal}
          onSave={save}
          onClose={() => setModal(null)}
        />
      )}
    </div>
  );
}
