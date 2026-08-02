import { useEffect, useState } from 'react';
import { api } from '../../lib/api';
import { useToast } from '../../components/ui/Toast';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { StockAdjustmentForm } from '../../components/inventory/StockAdjustmentForm';

export default function StockTracking() {
  const toast = useToast();
  const [products, setProducts] = useState([]);
  const [modal, setModal] = useState(null);
  const [addingStock, setAddingStock] = useState(false);

  async function reload() {
    setProducts(await api.products.list());
  }

  useEffect(() => {
    reload();
  }, []);

  async function adjust(data) {
    try {
      await api.stock.adjust(data);
      toast.success('Stock adjusted');
      await reload();
    } catch (e) {
      toast.error(e.message);
    }
  }

  return (
    <div>
      <div className="page-header">
        <h1>Stock Tracking</h1>
        <Button onClick={() => setAddingStock(true)}>+ Add Stock</Button>
      </div>
      <table className="data-table">
        <thead>
          <tr><th>Product</th><th>Current Stock</th><th>Min Level</th><th>Status</th><th></th></tr>
        </thead>
        <tbody>
          {products.map((p) => (
            <tr key={p.id}>
              <td>{p.name}</td>
              <td>{p.current_stock} {p.unit}</td>
              <td className="text-muted">{p.min_stock_level} {p.unit}</td>
              <td>
                {p.current_stock < p.min_stock_level
                  ? <Badge variant="warning">Low Stock</Badge>
                  : <Badge variant="success">OK</Badge>}
              </td>
              <td><Button size="sm" onClick={() => setModal(p)}>Adjust</Button></td>
            </tr>
          ))}
        </tbody>
      </table>

      {modal && <StockAdjustmentForm product={modal} onSave={adjust} onClose={() => setModal(null)} />}
      {addingStock && <StockAdjustmentForm productList={products} onSave={adjust} onClose={() => setAddingStock(false)} />}
    </div>
  );
}
