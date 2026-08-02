import { useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { useI18n } from '../../lib/i18n';
import { IconDashboard, IconInvoice, IconBox, IconUsers, IconChart, IconSettings, IconChevron } from '../ui/Icons';

const NAV = [
  { to: '/', label: 'dashboard', Icon: IconDashboard, end: true },
  {
    label: 'billing', Icon: IconInvoice,
    children: [
      { to: '/billing/new-gst', label: 'new_gst_invoice' },
      { to: '/billing/new-nongst', label: 'new_nongst_invoice' },
      { to: '/billing/history', label: 'invoice_history' },
    ],
  },
  {
    label: 'inventory', Icon: IconBox,
    children: [
      { to: '/inventory/products', label: 'products' },
      { to: '/inventory/categories', label: 'categories' },
      { to: '/inventory/stock', label: 'stock_tracking' },
    ],
  },
  { to: '/customers', label: 'customers', Icon: IconUsers },
  {
    label: 'reports', Icon: IconChart,
    children: [
      { to: '/reports/sales', label: 'sales_report' },
      { to: '/reports/customers', label: 'customer_summary' },
      { to: '/reports/stock', label: 'stock_report' },
      { to: '/reports/gst', label: 'gst_summary' },
      { to: '/reports/payment', label: 'payment_report' },
    ],
  },
  {
    label: 'settings', Icon: IconSettings,
    children: [
      { to: '/settings/company', label: 'company_profile' },
      { to: '/settings/gst-config', label: 'gst_config' },
      { to: '/settings/print', label: 'print_settings' },
      { to: '/settings/appearance', label: 'appearance' },
      { to: '/settings/users', label: 'staff' },
      { to: '/settings/security', label: 'security' },
      { to: '/settings/cloud', label: 'cloud_backup' },
      { to: '/settings/whatsapp', label: 'whatsapp' },
      { to: '/settings/backup', label: 'manual_backup' },
      { to: '/settings/import', label: 'import_data' },
      { to: '/settings/help', label: 'help_glossary' },
    ],
  },
];

const STORAGE_KEY = 'sidebar-collapsed-groups';

function loadCollapsed() {
  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY));
    return stored || { settings: true }; // Settings starts collapsed by default; everything else stays expanded
  } catch (e) {
    return { settings: true };
  }
}

export function Sidebar() {
  const { t } = useI18n();
  const location = useLocation();
  const [collapsed, setCollapsed] = useState(loadCollapsed);

  function toggleGroup(label) {
    setCollapsed((prev) => {
      const next = { ...prev, [label]: !prev[label] };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      return next;
    });
  }

  return (
    <aside className="sidebar">
      <div className="sidebar-logo">🧾 {t('app_name')}</div>
      <nav className="sidebar-nav scroll-modern">
        {NAV.map((item) => {
          if (!item.children) {
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) => `sidebar-link ${isActive ? 'active' : ''}`}
              >
                <item.Icon /> {t(item.label)}
              </NavLink>
            );
          }

          const isGroupActive = item.children.some((c) => location.pathname.startsWith(c.to));
          const isCollapsed = !!collapsed[item.label] && !isGroupActive; // never hide the active section

          return (
            <div key={item.label}>
              <button className="sidebar-link sidebar-group-header" onClick={() => toggleGroup(item.label)}>
                <item.Icon /> <span style={{ flex: 1, textAlign: 'left' }}>{t(item.label)}</span>
                <IconChevron style={{ transform: isCollapsed ? 'rotate(0deg)' : 'rotate(90deg)', transition: 'transform 0.15s' }} />
              </button>
              {!isCollapsed &&
                item.children.map((child) => (
                  <NavLink
                    key={child.to}
                    to={child.to}
                    className={({ isActive }) => `sidebar-link sidebar-sublink ${isActive ? 'active' : ''}`}
                  >
                    {t(child.label)}
                  </NavLink>
                ))}
            </div>
          );
        })}
      </nav>
    </aside>
  );
}
