// Fetch-based equivalent of the desktop app's src/lib/api.js — same shape of calls, but each one
// hits a Code.gs `?view=...` endpoint instead of Electron IPC. Read-only: there is deliberately no
// create/update/delete here at all, matching the "stays read-only" decision.
const APPS_SCRIPT_URL = 'https://script.google.com/macros/s/AKfycbwjhiZQkixMWbvssKuMBtmcldPgOZIEsGeUOwB3X1L2TckVK88E4VFpbwW7nsRl7wzs/exec';
const STORAGE_KEY = 'billing_web_credentials';

export function getStoredCredentials() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch (e) {
    return null;
  }
}

export function storeCredentials(username, password) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify({ username, password }));
}

export function clearCredentials() {
  localStorage.removeItem(STORAGE_KEY);
}

async function call(view, params = {}) {
  const creds = getStoredCredentials();
  if (!creds) throw new Error('Not signed in');
  const query = new URLSearchParams({ view, username: creds.username, password: creds.password, ...cleanParams(params) });
  const res = await fetch(`${APPS_SCRIPT_URL}?${query.toString()}`);
  const text = await res.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch (e) {
    throw new Error("The service didn't respond as expected. Please try again in a moment.");
  }
  if (!data.ok) throw new Error(data.error || 'Request failed');
  return data;
}

function cleanParams(params) {
  const out = {};
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== '') out[k] = v;
  });
  return out;
}

export const api = {
  dashboard: () => call('dashboard'),
  invoices: {
    // Returns the full paginated shape ({ rows, total, page, pageSize, totalPages }) rather than
    // just rows — the caller needs those to render page controls.
    list: (filters) => call('invoices', filters),
  },
  reports: {
    sales: (filters) => call('report_sales', filters),
    customerSummary: (filters) => call('report_customers', filters).then((d) => d.rows),
    stock: () => call('report_stock'),
    gstSummary: (filters) => call('report_gst', filters).then((d) => d.rows),
    payment: (filters) => call('report_payment', filters).then((d) => d.rows),
  },
  customers: {
    list: () => call('customers').then((d) => d.rows),
  },
  products: {
    list: () => call('products').then((d) => d.rows),
  },
};
