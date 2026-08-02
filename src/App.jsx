import { useEffect, useState } from 'react';
import { Routes, Route, Navigate, Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from './lib/AuthContext';
import { useTheme } from './lib/theme';
import { useI18n } from './lib/i18n';
import { api } from './lib/api';
import Login from './pages/Login.jsx';
import CreateAccount from './pages/CreateAccount.jsx';
import { Sidebar } from './components/layout/Sidebar.jsx';
import { TopBar } from './components/layout/TopBar.jsx';
import { Footer } from './components/layout/Footer.jsx';
import { SettingsGate } from './components/layout/SettingsGate.jsx';
import Dashboard from './pages/Dashboard.jsx';
import NewGstInvoice from './pages/billing/NewGstInvoice.jsx';
import NewNonGstInvoice from './pages/billing/NewNonGstInvoice.jsx';
import InvoiceHistory from './pages/billing/InvoiceHistory.jsx';
import Products from './pages/inventory/Products.jsx';
import Categories from './pages/inventory/Categories.jsx';
import StockTracking from './pages/inventory/StockTracking.jsx';
import CustomerList from './pages/customers/CustomerList.jsx';
import CustomerDetail from './pages/customers/CustomerDetail.jsx';
import SalesReport from './pages/reports/SalesReport.jsx';
import CustomerSummaryReport from './pages/reports/CustomerSummary.jsx';
import StockReport from './pages/reports/StockReport.jsx';
import GstSummary from './pages/reports/GstSummary.jsx';
import PaymentReport from './pages/reports/PaymentReport.jsx';
import CompanyProfile from './pages/settings/CompanyProfile.jsx';
import GstConfig from './pages/settings/GstConfig.jsx';
import PrintSettings from './pages/settings/PrintSettings.jsx';
import Appearance from './pages/settings/Appearance.jsx';
import SecuritySettings from './pages/settings/SecuritySettings.jsx';
import Staff from './pages/settings/Users.jsx';
import BackupRestore from './pages/settings/BackupRestore.jsx';
import CloudBackup from './pages/settings/CloudBackup.jsx';
import WhatsApp from './pages/settings/WhatsApp.jsx';
import ImportData from './pages/settings/ImportData.jsx';
import HelpGlossary from './pages/settings/HelpGlossary.jsx';

export default function App() {
  const { user, locked } = useAuth();
  const { applyFromCompany, mode, setTheme } = useTheme();
  const { lang, setLang } = useI18n();
  const navigate = useNavigate();
  const [company, setCompany] = useState(null);
  const [hasAnyUsers, setHasAnyUsers] = useState(null); // null = still checking
  const [settingsUnlocked, setSettingsUnlocked] = useState(false);

  useEffect(() => {
    if (user) api.company.get().then((c) => { setCompany(c); applyFromCompany(c); });
  }, [user, applyFromCompany]);

  // Native menu bar → renderer actions (see electron/main.js buildAppMenu + preload onMenu).
  useEffect(() => {
    if (!window.api?.onMenu) return;
    const unsub = window.api.onMenu((msg) => {
      if (!msg) return;
      if (msg.type === 'navigate') navigate(msg.payload);
      else if (msg.type === 'toggle-theme') setTheme({ mode: mode === 'dark' ? 'light' : 'dark' });
      else if (msg.type === 'toggle-language') setLang(lang === 'en' ? 'hi' : 'en');
    });
    return unsub;
  }, [navigate, mode, setTheme, lang, setLang]);

  useEffect(() => {
    if (!user) api.auth.hasAnyUsers().then(setHasAnyUsers);
  }, [user]);

  // Settings PIN gate resets on every fresh login and every lock — same lifecycle as the login
  // itself, so a re-authenticated session always has to re-enter the admin PIN before Settings.
  useEffect(() => {
    setSettingsUnlocked(false);
  }, [user, locked]);

  if (!user || locked) {
    if (!user && hasAnyUsers === false) {
      return <CreateAccount onCreated={() => setHasAnyUsers(true)} />;
    }
    if (!user && hasAnyUsers === null) {
      return null; // brief check on launch, avoids a flash of the wrong screen
    }
    return <Login />;
  }

  return (
    <div className="app-shell">
      <Sidebar />
      <div className="app-main">
        <TopBar company={company} />
        <div className="app-content scroll-modern">
          <Routes>
            <Route path="/" element={<Dashboard company={company} />} />
            <Route path="/billing/new-gst" element={<NewGstInvoice />} />
            <Route path="/billing/new-nongst" element={<NewNonGstInvoice />} />
            <Route path="/billing/history" element={<InvoiceHistory />} />
            <Route path="/inventory/products" element={<Products />} />
            <Route path="/inventory/categories" element={<Categories />} />
            <Route path="/inventory/stock" element={<StockTracking />} />
            <Route path="/customers" element={<CustomerList />} />
            <Route path="/customers/:id" element={<CustomerDetail />} />
            <Route path="/reports/sales" element={<SalesReport />} />
            <Route path="/reports/customers" element={<CustomerSummaryReport />} />
            <Route path="/reports/stock" element={<StockReport />} />
            <Route path="/reports/gst" element={<GstSummary />} />
            <Route path="/reports/payment" element={<PaymentReport />} />
            <Route path="/settings" element={<SettingsGate unlocked={settingsUnlocked} onUnlock={() => setSettingsUnlocked(true)}><Outlet /></SettingsGate>}>
              <Route path="company" element={<CompanyProfile onSaved={setCompany} />} />
              <Route path="gst-config" element={<GstConfig company={company} onSaved={setCompany} />} />
              <Route path="print" element={<PrintSettings onSaved={setCompany} />} />
              <Route path="appearance" element={<Appearance company={company} onSaved={setCompany} />} />
              <Route path="security" element={<SecuritySettings company={company} onSaved={setCompany} />} />
              <Route path="users" element={<Staff />} />
              <Route path="cloud" element={<CloudBackup company={company} onSaved={setCompany} />} />
              <Route path="whatsapp" element={<WhatsApp company={company} onSaved={setCompany} />} />
              <Route path="backup" element={<BackupRestore />} />
              <Route path="import" element={<ImportData />} />
              <Route path="sync" element={<Navigate to="/settings/cloud" replace />} />
              <Route path="help" element={<HelpGlossary />} />
            </Route>
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </div>
        <Footer company={company} />
      </div>
    </div>
  );
}
