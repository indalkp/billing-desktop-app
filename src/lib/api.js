// Thin wrapper around window.api.call that unwraps { ok, data } / throws on { ok:false, error }
async function call(moduleName, methodName, ...args) {
  const res = await window.api.call(moduleName, methodName, ...args);
  if (!res.ok) throw new Error(res.error);
  return res.data;
}

export const api = {
  auth: {
    listUsers: () => call('auth', 'listUsers'),
    listStaff: () => call('auth', 'listStaff'),
    hasAnyUsers: () => call('auth', 'hasAnyUsers'),
    createAccount: (data) => call('auth', 'createAccount', data),
    startPreview: () => call('auth', 'startPreview'),
    resetToRealAccount: () => call('auth', 'resetToRealAccount'),
    resetInstall: () => call('auth', 'resetInstall'),
    login: (username, pin) => call('auth', 'login', username, pin),
    createUser: (username, pin, role) => call('auth', 'createUser', username, pin, role),
    verifyAdminPin: (username, pin) => call('auth', 'verifyAdminPin', username, pin),
    verifyAnyAdminPin: (pin) => call('auth', 'verifyAnyAdminPin', pin),
    setAdminPassword: (username, currentPin, newPassword) => call('auth', 'setAdminPassword', username, currentPin, newPassword),
    // Password recovery
    setSecurityQuestions: (username, currentSecret, qa) => call('auth', 'setSecurityQuestions', username, currentSecret, qa),
    getRecoveryOptions: (username) => call('auth', 'getRecoveryOptions', username),
    resetPasswordViaAnswers: (username, answers, newPassword) => call('auth', 'resetPasswordViaAnswers', username, answers, newPassword),
    resetPasswordLocal: (username, businessNameConfirm, newPassword) => call('auth', 'resetPasswordLocal', username, businessNameConfirm, newPassword),
    requestPasswordOtp: (username) => call('auth', 'requestPasswordOtp', username),
    verifyOtpAndReset: (username, otp, newPassword) => call('auth', 'verifyOtpAndReset', username, otp, newPassword),
    // Staff management
    resetUserPin: (userId, newPin) => call('auth', 'resetUserPin', userId, newPin),
    setUserRole: (userId, role) => call('auth', 'setUserRole', userId, role),
    setUserActive: (userId, active) => call('auth', 'setUserActive', userId, active),
    deleteUser: (userId) => call('auth', 'deleteUser', userId),
  },
  company: {
    get: () => call('company', 'get'),
    update: (fields) => call('company', 'update', fields),
    pickLogo: () => window.api.pickCompanyLogo(),
  },
  cloud: {
    activate: (productKey) => call('cloud', 'activate', productKey),
    requestKey: () => call('cloud', 'requestKey'),
    setMobileCredentials: (data) => call('cloud', 'setMobileCredentials', data),
  },
  categories: {
    list: () => call('categories', 'list'),
    create: (data) => call('categories', 'create', data),
    update: (id, data) => call('categories', 'update', id, data),
    delete: (id) => call('categories', 'delete', id),
  },
  products: {
    list: (filters) => call('products', 'list', filters),
    lowStock: () => call('products', 'lowStock'),
    create: (data) => call('products', 'create', data),
    update: (id, data) => call('products', 'update', id, data),
    delete: (id) => call('products', 'delete', id),
    bulkImport: (rows) => call('products', 'bulkImport', rows),
  },
  customers: {
    list: (filters) => call('customers', 'list', filters),
    get: (id) => call('customers', 'get', id),
    create: (data) => call('customers', 'create', data),
    update: (id, data) => call('customers', 'update', id, data),
    delete: (id) => call('customers', 'delete', id),
    purchaseHistory: (id) => call('customers', 'purchaseHistory', id),
    getOutstanding: (id) => call('customers', 'getOutstanding', id),
    sendCreditReminder: (id) => call('customers', 'sendCreditReminder', id),
    bulkImport: (rows) => call('customers', 'bulkImport', rows),
  },
  invoices: {
    list: (filters) => call('invoices', 'list', filters),
    get: (id) => call('invoices', 'get', id),
    create: (data) => call('invoices', 'create', data),
    cancel: (id, data) => call('invoices', 'cancel', id, data),
    update: (id, data) => call('invoices', 'update', id, data),
    addPayment: (id, data) => call('invoices', 'addPayment', id, data),
  },
  stock: {
    adjust: (data) => call('stock', 'adjust', data),
    history: (productId) => call('stock', 'history', productId),
  },
  reports: {
    sales: (filters) => call('reports', 'sales', filters),
    customerSummary: (filters) => call('reports', 'customerSummary', filters),
    stock: () => call('reports', 'stock'),
    gstSummary: (filters) => call('reports', 'gstSummary', filters),
    payment: (filters) => call('reports', 'payment', filters),
  },
  print: {
    document: (html, paperSize, orientation) => window.api.printDocument(html, paperSize, orientation),
    savePdf: (html, paperSize, orientation, suggestedName) => window.api.savePdf(html, paperSize, orientation, suggestedName),
    openInBrowser: (html) => window.api.openInBrowser(html),
  },
  backup: {
    export: (password) => window.api.exportBackup(password),
    import: (password) => window.api.importBackup(password),
  },
  sync: {
    now: () => window.api.syncNow(),
    status: () => window.api.syncStatus(),
  },
};
