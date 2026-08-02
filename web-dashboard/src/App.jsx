import { useEffect, useState } from 'react';
import { Routes, Route, Navigate, NavLink } from 'react-router-dom';
import { getStoredCredentials, storeCredentials, clearCredentials, api } from './lib/api';
import { IconDashboard, IconInvoice, IconBox, IconUsers, IconChart } from '../../src/components/ui/Icons';
import Login from './pages/Login.jsx';
import Dashboard from './pages/Dashboard.jsx';
import InvoiceHistory from './pages/InvoiceHistory.jsx';
import SalesReport from './pages/SalesReport.jsx';
import CustomerSummaryReport from './pages/CustomerSummaryReport.jsx';
import StockReport from './pages/StockReport.jsx';
import GstSummary from './pages/GstSummary.jsx';
import PaymentReport from './pages/PaymentReport.jsx';
import Customers from './pages/Customers.jsx';
import Products from './pages/Products.jsx';

// Same nav grouping/order as the desktop app's Sidebar.jsx, minus Settings (nothing there applies
// to a read-only web view) and minus any create/edit actions (Billing only keeps Invoice History).
const NAV = [
  { to: '/', label: 'Dashboard', Icon: IconDashboard, end: true },
  { to: '/invoices', label: 'Invoice History', Icon: IconInvoice },
  { to: '/customers', label: 'Customers', Icon: IconUsers },
  { to: '/products', label: 'Products', Icon: IconBox },
  {
    label: 'Reports', Icon: IconChart,
    children: [
      { to: '/reports/sales', label: 'Sales Report' },
      { to: '/reports/customers', label: 'Customer-wise Summary' },
      { to: '/reports/stock', label: 'Stock Report' },
      { to: '/reports/gst', label: 'GST Summary' },
      { to: '/reports/payment', label: 'Payment Report' },
    ],
  },
];

export default function App() {
  const [session, setSession] = useState(() => getStoredCredentials());
  const [error, setError] = useState('');
  const [sidebarOpen, setSidebarOpen] = useState(false);

  useEffect(() => {
    // Re-verify stored credentials still work on load — Code.gs is the real authority, this just
    // avoids showing a broken dashboard if a password was changed/revoked since the last visit.
    if (session) {
      api.dashboard().catch(() => { clearCredentials(); setSession(null); });
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  function handleSignIn(username, password) {
    storeCredentials(username, password);
    setSession({ username, password });
    setError('');
  }

  function signOut() {
    clearCredentials();
    setSession(null);
  }

  if (!session) return <Login onSignIn={handleSignIn} error={error} setError={setError} />;

  // Closing the drawer on every navigation (rather than leaving it open) matters specifically on
  // mobile/tablet, where the sidebar is an overlay drawer, not a permanent column like on desktop.
  function navigateAndClose() {
    setSidebarOpen(false);
  }

  return (
    <div className="app-shell">
      <div className={`sidebar-overlay ${sidebarOpen ? 'sidebar-open' : ''}`} onClick={() => setSidebarOpen(false)} />
      <aside className={`sidebar ${sidebarOpen ? 'sidebar-open' : ''}`}>
        <div className="sidebar-logo">🧾 Billing Dashboard</div>
        <nav className="sidebar-nav scroll-modern" onClick={navigateAndClose}>
          {NAV.map((item) =>
            !item.children ? (
              <NavLink key={item.to} to={item.to} end={item.end} className={({ isActive }) => `sidebar-link ${isActive ? 'active' : ''}`}>
                <item.Icon /> {item.label}
              </NavLink>
            ) : (
              <div key={item.label}>
                <div className="sidebar-link sidebar-group-header" style={{ cursor: 'default' }}>
                  <item.Icon /> <span style={{ flex: 1, textAlign: 'left' }}>{item.label}</span>
                </div>
                {item.children.map((child) => (
                  <NavLink key={child.to} to={child.to} className={({ isActive }) => `sidebar-link sidebar-sublink ${isActive ? 'active' : ''}`}>
                    {child.label}
                  </NavLink>
                ))}
              </div>
            )
          )}
        </nav>
      </aside>
      <div className="app-main">
        <header className="topbar">
          <div className="flex-row">
            <button className="hamburger-btn" onClick={() => setSidebarOpen((v) => !v)} aria-label="Toggle menu">☰</button>
            <strong className="topbar-user">{session.username} <span className="badge badge-muted">Read-only</span></strong>
          </div>
          <div className="topbar-right">
            <button className="topbar-link" onClick={signOut}>Sign Out</button>
          </div>
        </header>
        <div className="app-content scroll-modern">
          <Routes>
            <Route path="/" element={<Dashboard />} />
            <Route path="/invoices" element={<InvoiceHistory />} />
            <Route path="/customers" element={<Customers />} />
            <Route path="/products" element={<Products />} />
            <Route path="/reports/sales" element={<SalesReport />} />
            <Route path="/reports/customers" element={<CustomerSummaryReport />} />
            <Route path="/reports/stock" element={<StockReport />} />
            <Route path="/reports/gst" element={<GstSummary />} />
            <Route path="/reports/payment" element={<PaymentReport />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </div>
      </div>
    </div>
  );
}
