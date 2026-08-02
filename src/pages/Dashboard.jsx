import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../lib/api';
import { formatCurrency, formatDate, todayISO } from '../lib/formatters';
import { useI18n } from '../lib/i18n';
import { Button } from '../components/ui/Button';
import { Badge } from '../components/ui/Badge';
import { BarChart } from '../components/ui/BarChart';

export default function Dashboard({ company }) {
  const { t } = useI18n();
  const navigate = useNavigate();
  const [invoices, setInvoices] = useState([]);
  const [lowStock, setLowStock] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([api.invoices.list({ status: 'active' }), api.products.lowStock()]).then(([inv, low]) => {
      setInvoices(inv);
      setLowStock(low);
      setLoading(false);
    });
  }, []);

  if (loading) return <p className="text-muted">Loading…</p>;

  const today = todayISO();
  const monthPrefix = today.slice(0, 7);
  const todaysSales = invoices.filter((i) => i.invoice_date === today).reduce((s, i) => s + i.total, 0);
  const monthlyRevenue = invoices.filter((i) => i.invoice_date?.startsWith(monthPrefix)).reduce((s, i) => s + i.total, 0);
  const pending = invoices.filter((i) => i.payment_status !== 'paid');
  const pendingTotal = pending.reduce((s, i) => s + (i.total - i.amount_paid), 0);
  const recent = invoices.slice(0, 5);

  const salesTrend = Array.from({ length: 14 }, (_, i) => {
    const d = new Date();
    d.setDate(d.getDate() - (13 - i));
    const iso = d.toISOString().slice(0, 10);
    const value = invoices.filter((inv) => inv.invoice_date === iso).reduce((s, inv) => s + inv.total, 0);
    return { label: d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }), value };
  });

  const setupIncomplete = company && !company.name;

  return (
    <div>
      <div className="page-header">
        <h1>{t('dashboard')}</h1>
      </div>

      {setupIncomplete && (
        <div className="setup-banner">
          <span>Complete Company Profile & GST Config first, so invoicing works correctly →</span>
          <Button size="sm" onClick={() => navigate('/settings/company')}>Go to Settings</Button>
        </div>
      )}

      <div className="stat-grid">
        <div className="card">
          <p className="card-title">{t('todays_sales')}</p>
          <p className="card-value">{formatCurrency(todaysSales)}</p>
        </div>
        <div className="card">
          <p className="card-title">{t('monthly_revenue')}</p>
          <p className="card-value">{formatCurrency(monthlyRevenue)}</p>
        </div>
        <div className="card">
          <p className="card-title">{t('pending_payments')}</p>
          <p className="card-value">{formatCurrency(pendingTotal)}</p>
          <p className="text-muted">{pending.length} invoice(s)</p>
        </div>
        <div className="card">
          <p className="card-title">{t('low_stock_alerts')}</p>
          <p className="card-value">{lowStock.length}</p>
        </div>
      </div>

      <div className="flex-row mb-1" style={{ marginBottom: 18 }}>
        <Button onClick={() => navigate('/billing/new-gst')}>+ {t('new_gst_invoice')}</Button>
        <Button variant="secondary" onClick={() => navigate('/billing/new-nongst')}>+ {t('new_nongst_invoice')}</Button>
        <Button variant="secondary" onClick={() => navigate('/inventory/products')}>+ Add Product</Button>
        <Button variant="secondary" onClick={() => navigate('/customers')}>+ Add Customer</Button>
        <Button variant="secondary" onClick={() => navigate('/inventory/stock')}>+ Add Stock</Button>
      </div>

      <div className="card mb-1">
        <p className="card-title">Sales Trend (Last 14 Days)</p>
        <BarChart data={salesTrend} valueFormatter={(v) => (v > 0 ? formatCurrency(v).replace('.00', '') : '')} />
      </div>

      <div className="form-grid">
        <div className="card">
          <p className="card-title">{t('recent_invoices')}</p>
          {recent.length === 0 && <p className="text-muted">No invoices yet.</p>}
          {recent.map((inv) => (
            <div key={inv.id} className="flex-row" style={{ justifyContent: 'space-between', padding: '8px 0', borderBottom: '1px solid var(--color-border)' }}>
              <div>
                <strong>{inv.invoice_number}</strong>
                <div className="text-muted">{inv.customer_name || t('walk_in_customer')} · {formatDate(inv.invoice_date)}</div>
              </div>
              <div style={{ textAlign: 'right' }}>
                <div>{formatCurrency(inv.total)}</div>
                <Badge variant={inv.payment_status === 'paid' ? 'success' : inv.payment_status === 'partial' ? 'warning' : 'danger'}>
                  {inv.payment_status}
                </Badge>
              </div>
            </div>
          ))}
        </div>

        <div className="card">
          <div className="flex-row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
            <p className="card-title" style={{ margin: 0 }}>{t('low_stock_alerts')}</p>
            <Button size="sm" onClick={() => navigate('/inventory/stock')}>+ Add Stock</Button>
          </div>
          {lowStock.length === 0 && <p className="text-muted">All stock levels healthy.</p>}
          {lowStock.map((p) => (
            <div key={p.id} className="flex-row" style={{ justifyContent: 'space-between', padding: '8px 0', borderBottom: '1px solid var(--color-border)' }}>
              <span>{p.name}</span>
              <Badge variant="warning">{p.current_stock} {p.unit} left</Badge>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
