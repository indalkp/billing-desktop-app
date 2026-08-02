import { formatCurrency } from '../../lib/formatters';

export function InvoiceItemRow({ row, products, onChange, onRemove }) {
  const product = products.find((p) => p.id === Number(row.product_id));

  function set(field, value) {
    onChange({ ...row, [field]: value });
  }

  function selectProduct(productId) {
    const p = products.find((pp) => pp.id === Number(productId));
    onChange({ ...row, product_id: productId, rate: p ? p.sale_price : row.rate });
  }

  return (
    <tr>
      <td style={{ minWidth: 180 }}>
        <select value={row.product_id} onChange={(e) => selectProduct(e.target.value)}>
          <option value="">— Select product —</option>
          {products.map((p) => (
            <option key={p.id} value={p.id}>{p.name} ({p.current_stock} {p.unit} avail.)</option>
          ))}
        </select>
      </td>
      <td className="text-muted">{product?.hsn_code || '—'}</td>
      <td style={{ width: 90 }}>
        <input type="number" step="0.01" value={row.quantity} onChange={(e) => set('quantity', e.target.value)} />
      </td>
      <td style={{ width: 100 }}>
        <input type="number" step="0.01" value={row.rate} onChange={(e) => set('rate', e.target.value)} />
      </td>
      <td style={{ width: 90 }}>
        <input type="number" step="0.01" value={row.discount} onChange={(e) => set('discount', e.target.value)} />
      </td>
      <td>{product ? `${product.gst_rate}%` : '—'}</td>
      <td>{formatCurrency(row.lineTotal || 0)}</td>
      <td><button className="btn btn-ghost btn-sm" onClick={onRemove}>✕</button></td>
    </tr>
  );
}
