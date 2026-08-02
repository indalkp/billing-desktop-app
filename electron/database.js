const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { app } = require('electron');
const Database = require('better-sqlite3');
const bcrypt = require('bcryptjs');

// Vendor: paste your deployed Code.gs /exec URL here before building — every real client install
// then starts pre-configured with zero manual setup on their end (Part F). Leave blank for local
// dev/testing; the app works fine offline-first regardless, sync just stays queued until set.
const DEFAULT_WEBHOOK_URL = 'https://script.google.com/macros/s/AKfycbwjhiZQkixMWbvssKuMBtmcldPgOZIEsGeUOwB3X1L2TckVK88E4VFpbwW7nsRl7wzs/exec';

// One fixed, well-known client_id shared by every install that chooses "Preview with sample
// data" at first run (see seedPreviewData() below). It's used only to look up the one static,
// vendor-seeded "Demo Showcase" Google Sheet for the mobile dashboard — preview installs never
// get a real webhook URL, so they never push anything to it themselves (see company.is_preview_mode).
const PREVIEW_CLIENT_ID = 'DEMO-SHOWCASE';

const dbDir = app.getPath('userData');
if (!fs.existsSync(dbDir)) fs.mkdirSync(dbDir, { recursive: true });
const dbPath = path.join(dbDir, 'billing.db');

const db = new Database(dbPath);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT UNIQUE NOT NULL,
  pin TEXT NOT NULL,
  role TEXT DEFAULT 'staff',
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS company (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  name TEXT NOT NULL DEFAULT '',
  address TEXT,
  mobile TEXT,
  email TEXT,
  gstin TEXT,
  state TEXT,
  logo_path TEXT,
  upi_id TEXT,
  invoice_prefix_gst TEXT DEFAULT 'GST',
  invoice_prefix_nongst TEXT DEFAULT 'INV',
  language TEXT DEFAULT 'en',
  print_size TEXT DEFAULT 'a4',
  print_orientation TEXT DEFAULT 'portrait',
  whatsapp_mode TEXT DEFAULT 'self_hosted_bridge',
  whatsapp_api_key TEXT,
  whatsapp_api_url TEXT,
  apps_script_webhook_url TEXT,
  allow_negative_stock INTEGER DEFAULT 0,
  invoice_edit_locked INTEGER DEFAULT 1,
  last_sync_at DATETIME,
  client_id TEXT,
  client_registered INTEGER DEFAULT 0,
  license_label TEXT,
  sync_failure_count INTEGER DEFAULT 0
);

CREATE TABLE IF NOT EXISTS categories (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE,
  description TEXT,
  sync_status INTEGER DEFAULT 0
);

CREATE TABLE IF NOT EXISTS products (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  category_id INTEGER REFERENCES categories(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  hsn_code TEXT,
  unit TEXT DEFAULT 'Pcs',
  sale_price REAL NOT NULL DEFAULT 0,
  purchase_price REAL,
  gst_rate REAL DEFAULT 0,
  current_stock REAL DEFAULT 0,
  min_stock_level REAL DEFAULT 0,
  is_active INTEGER DEFAULT 1,
  sync_status INTEGER DEFAULT 0
);

CREATE TABLE IF NOT EXISTS customers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  mobile TEXT,
  email TEXT,
  address TEXT,
  gstin TEXT,
  state TEXT,
  opening_balance REAL DEFAULT 0,
  credit_limit REAL,
  sync_status INTEGER DEFAULT 0
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_customers_mobile ON customers(mobile) WHERE mobile IS NOT NULL;

CREATE TABLE IF NOT EXISTS invoices (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  customer_id INTEGER REFERENCES customers(id),
  user_id INTEGER REFERENCES users(id),
  invoice_number TEXT NOT NULL UNIQUE,
  invoice_type TEXT NOT NULL,
  invoice_date DATE DEFAULT (date('now','localtime')),
  due_date DATE,
  subtotal REAL DEFAULT 0,
  discount REAL DEFAULT 0,
  cgst REAL DEFAULT 0,
  sgst REAL DEFAULT 0,
  igst REAL DEFAULT 0,
  round_off REAL DEFAULT 0,
  total REAL DEFAULT 0,
  payment_mode TEXT DEFAULT 'cash',
  payment_status TEXT DEFAULT 'paid',
  amount_paid REAL DEFAULT 0,
  status TEXT DEFAULT 'active',
  notes TEXT,
  whatsapp_sent INTEGER DEFAULT 0,
  sync_status INTEGER DEFAULT 0,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS invoice_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  invoice_id INTEGER REFERENCES invoices(id) ON DELETE CASCADE,
  product_id INTEGER REFERENCES products(id),
  product_name TEXT NOT NULL,
  hsn_code TEXT,
  quantity REAL NOT NULL,
  rate REAL NOT NULL,
  discount REAL DEFAULT 0,
  gst_rate REAL DEFAULT 0,
  taxable_amount REAL NOT NULL,
  cgst REAL DEFAULT 0,
  sgst REAL DEFAULT 0,
  igst REAL DEFAULT 0,
  total REAL NOT NULL
);

CREATE TABLE IF NOT EXISTS payments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  invoice_id INTEGER REFERENCES invoices(id),
  amount REAL NOT NULL,
  payment_mode TEXT DEFAULT 'cash',
  payment_date DATE DEFAULT (date('now','localtime')),
  notes TEXT,
  sync_status INTEGER DEFAULT 0
);

CREATE TABLE IF NOT EXISTS stock_adjustments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  product_id INTEGER REFERENCES products(id),
  quantity REAL NOT NULL,
  reason TEXT,
  adjusted_by TEXT,
  email_sent INTEGER DEFAULT 0,
  sync_status INTEGER DEFAULT 0,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS invoice_counters (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  counter_type TEXT NOT NULL,
  current_number INTEGER DEFAULT 0,
  financial_year TEXT
);

CREATE TABLE IF NOT EXISTS invoice_edit_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  invoice_id INTEGER REFERENCES invoices(id),
  action TEXT NOT NULL,
  edited_by TEXT,
  reason TEXT,
  old_total REAL,
  new_total REAL,
  edited_at DATETIME DEFAULT CURRENT_TIMESTAMP
);
`;

db.exec(SCHEMA);

// `CREATE TABLE IF NOT EXISTS` only helps brand-new installs — anyone who already had the app
// running before a given column was added needs it ALTERed in, or every query referencing that
// column breaks on their existing database. Safe to run on every launch: only adds what's missing.
function migrateColumns() {
  const migrations = [
    ['company', 'last_sync_at', 'DATETIME'],
    ['company', 'client_id', 'TEXT'],
    ['company', 'client_registered', 'INTEGER DEFAULT 0'],
    ['company', 'license_label', 'TEXT'],
    ['company', 'sync_failure_count', 'INTEGER DEFAULT 0'],
    ['company', 'is_preview_mode', 'INTEGER DEFAULT 0'],
    ['company', 'product_key', 'TEXT'],
    ['company', 'print_orientation', 'TEXT'],
    ['company', 'mobile_username', 'TEXT'],
    ['company', 'mobile_password_hash', 'TEXT'],
    ['company', 'mobile_password_salt', 'TEXT'],
    ['company', 'mobile_credentials_synced', 'INTEGER DEFAULT 0'],
    ['company', 'last_registration_error', 'TEXT'],
    ['customers', 'credit_limit', 'REAL'],
    ['company', 'bank_name', 'TEXT'],
    ['company', 'bank_account_name', 'TEXT'],
    ['company', 'bank_account_number', 'TEXT'],
    ['company', 'bank_ifsc', 'TEXT'],
    ['company', 'bank_branch', 'TEXT'],
    ['company', 'show_logo', 'INTEGER DEFAULT 1'],
    ['company', 'show_upi_qr', 'INTEGER DEFAULT 1'],
    ['company', 'show_bank_details', 'INTEGER DEFAULT 1'],
    ['company', 'show_signature', 'INTEGER DEFAULT 1'],
    ['company', 'show_amount_words', 'INTEGER DEFAULT 1'],
    ['company', 'show_copy_label', 'INTEGER DEFAULT 1'],
    // Print branding + invoice terms (colored professional invoice)
    ['company', 'brand_color', 'TEXT'],
    ['company', 'invoice_terms', 'TEXT'],
    ['company', 'template_style', "TEXT DEFAULT 'modern'"],
    // App colour theme (Phase 7)
    ['company', 'theme_id', 'TEXT'],
    ['company', 'theme_mode', 'TEXT'],
    ['company', 'custom_theme_json', 'TEXT'],
    // Password recovery: security questions + one-time reset OTP, on the admin user (Phase 2)
    ['users', 'security_q1', 'TEXT'],
    ['users', 'security_a1_hash', 'TEXT'],
    ['users', 'security_q2', 'TEXT'],
    ['users', 'security_a2_hash', 'TEXT'],
    ['users', 'reset_otp_hash', 'TEXT'],
    ['users', 'reset_otp_expires', 'INTEGER'],
    // Staff management: soft-deactivate instead of only create (Phase 4)
    ['users', 'active', 'INTEGER DEFAULT 1'],
  ];
  for (const [table, column, type] of migrations) {
    const existing = db.prepare(`PRAGMA table_info(${table})`).all();
    if (!existing.some((c) => c.name === column)) {
      db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${type}`);
    }
  }
}

migrateColumns();

function currentFinancialYear(date = new Date()) {
  const y = date.getFullYear();
  const m = date.getMonth() + 1; // 1-12
  // Indian FY: Apr 1 - Mar 31
  return m >= 4 ? `${y}-${String((y + 1) % 100).padStart(2, '0')}` : `${y - 1}-${String(y % 100).padStart(2, '0')}`;
}

function ensureSeedData() {
  const companyRow = db.prepare('SELECT id FROM company WHERE id = 1').get();
  if (!companyRow) {
    // Cloud Backup is no longer auto-registered on a fresh install — it's gated behind a
    // Registration Key (see queries.js's cloud.activate()), which is what sets client_id and
    // apps_script_webhook_url. A brand-new install just gets a bare company row until then.
    db.prepare(`INSERT INTO company (id, name) VALUES (1, '')`).run();
  }

  const walkIn = db.prepare(`SELECT id FROM customers WHERE name = 'Walk-in Customer' AND mobile IS NULL`).get();
  if (!walkIn) {
    db.prepare(`INSERT INTO customers (name, mobile) VALUES ('Walk-in Customer', NULL)`).run();
  }

  const fy = currentFinancialYear();
  for (const counterType of ['gst', 'nongst']) {
    const row = db
      .prepare(`SELECT * FROM invoice_counters WHERE counter_type = ? ORDER BY id DESC LIMIT 1`)
      .get(counterType);
    if (!row || row.financial_year !== fy) {
      db.prepare(`INSERT INTO invoice_counters (counter_type, current_number, financial_year) VALUES (?, 0, ?)`).run(
        counterType,
        fy
      );
    }
  }
}

// Realistic sample dairy-shop dataset covering a full month of activity, seeded on demand when
// a user picks "Preview with sample data" at first run (see queries.js's auth.startPreview()).
// The caller is responsible for the hasAnyUsers() guard — this always inserts unconditionally.
function seedPreviewData() {
  db.prepare(`INSERT INTO users (username, pin, role) VALUES ('demo', ?, 'admin')`).run(bcrypt.hashSync('0000', 10));
  db.prepare(`INSERT INTO users (username, pin, role) VALUES ('staff', ?, 'staff')`).run(bcrypt.hashSync('0000', 10));

  // is_preview_mode + the fixed PREVIEW_CLIENT_ID both point at the one static, vendor-seeded
  // "Demo Showcase" sheet, and apps_script_webhook_url IS set here (unlike a genuinely fresh
  // real account) — deliberately, so preview installs really do push to that shared sheet live.
  // This is what lets a prospect add their own product/customer here and then see it show up on
  // the mobile dashboard moments later, proving the sync actually works before they commit to a
  // real account + Registration Key. Known trade-off: every preview install everywhere shares
  // this same client_id/sheet, so two people separately adding new rows on the same day can end
  // up with colliding local auto-increment ids, and the later one's write wins (Code.gs upserts
  // by id) — acceptable for a low-traffic trust-building demo, not meant for real business data.
  db.prepare(
    `UPDATE company SET name=?, address=?, mobile=?, email=?, gstin=?, state=?, license_label=?, is_preview_mode=1, client_id=?, apps_script_webhook_url=? WHERE id = 1`
  ).run(
    'Shree Krishna Dairy',
    '12 MG Road, Shivaji Nagar, Pune',
    '9876500000',
    'demo@shreekrishnadairy.example',
    '27AABCS1234F1Z9',
    'Maharashtra',
    'Preview data — sample business, not a real one',
    PREVIEW_CLIENT_ID,
    DEFAULT_WEBHOOK_URL || null
  );

  const catId = (name, description) => db.prepare('INSERT INTO categories (name, description) VALUES (?, ?)').run(name, description).lastInsertRowid;
  const milkCat = catId('Milk Products', 'Fresh milk, curd, buttermilk');
  const gheeCat = catId('Ghee & Butter', 'Ghee, butter, paneer');
  const sweetsCat = catId('Paneer & Sweets', 'Sweets, snacks, cheese');

  const prod = (p) =>
    db
      .prepare(
        `INSERT INTO products (category_id, name, hsn_code, unit, sale_price, purchase_price, gst_rate, current_stock, min_stock_level)
         VALUES (@category_id, @name, @hsn_code, @unit, @sale_price, @purchase_price, @gst_rate, @current_stock, @min_stock_level)`
      )
      .run(p).lastInsertRowid;

  const milk = { id: prod({ category_id: milkCat, name: 'Milk 1L', hsn_code: '0401', unit: 'Litre', sale_price: 60, purchase_price: 50, gst_rate: 5, current_stock: 200, min_stock_level: 30 }), name: 'Milk 1L', hsn_code: '0401', sale_price: 60, gst_rate: 5 };
  const tonedMilk = { id: prod({ category_id: milkCat, name: 'Toned Milk 1L', hsn_code: '0401', unit: 'Litre', sale_price: 54, purchase_price: 45, gst_rate: 5, current_stock: 150, min_stock_level: 30 }), name: 'Toned Milk 1L', hsn_code: '0401', sale_price: 54, gst_rate: 5 };
  const curd = { id: prod({ category_id: milkCat, name: 'Curd 500g', hsn_code: '0403', unit: 'Pack', sale_price: 40, purchase_price: 32, gst_rate: 5, current_stock: 80, min_stock_level: 15 }), name: 'Curd 500g', hsn_code: '0403', sale_price: 40, gst_rate: 5 };
  const paneer = { id: prod({ category_id: gheeCat, name: 'Paneer 200g', hsn_code: '0406', unit: 'Pack', sale_price: 90, purchase_price: 70, gst_rate: 5, current_stock: 40, min_stock_level: 15 }), name: 'Paneer 200g', hsn_code: '0406', sale_price: 90, gst_rate: 5 };
  const ghee = { id: prod({ category_id: gheeCat, name: 'Ghee 1L', hsn_code: '0405', unit: 'Litre', sale_price: 650, purchase_price: 560, gst_rate: 12, current_stock: 12, min_stock_level: 15 }), name: 'Ghee 1L', hsn_code: '0405', sale_price: 650, gst_rate: 12 };
  const butter = { id: prod({ category_id: gheeCat, name: 'Butter 500g', hsn_code: '0405', unit: 'Pack', sale_price: 280, purchase_price: 230, gst_rate: 12, current_stock: 60, min_stock_level: 20 }), name: 'Butter 500g', hsn_code: '0405', sale_price: 280, gst_rate: 12 };
  const buttermilk = { id: prod({ category_id: milkCat, name: 'Buttermilk 500ml', hsn_code: '0403', unit: 'Pack', sale_price: 20, purchase_price: 15, gst_rate: 0, current_stock: 100, min_stock_level: 25 }), name: 'Buttermilk 500ml', hsn_code: '0403', sale_price: 20, gst_rate: 0 };
  const lassi = { id: prod({ category_id: sweetsCat, name: 'Sweet Lassi 200ml', hsn_code: '0403', unit: 'Pack', sale_price: 30, purchase_price: 22, gst_rate: 12, current_stock: 70, min_stock_level: 20 }), name: 'Sweet Lassi 200ml', hsn_code: '0403', sale_price: 30, gst_rate: 12 };
  const cheese = { id: prod({ category_id: sweetsCat, name: 'Cheese Slices 200g', hsn_code: '0406', unit: 'Pack', sale_price: 120, purchase_price: 95, gst_rate: 18, current_stock: 35, min_stock_level: 15 }), name: 'Cheese Slices 200g', hsn_code: '0406', sale_price: 120, gst_rate: 18 };
  const khoya = { id: prod({ category_id: sweetsCat, name: 'Khoya 250g', hsn_code: '0404', unit: 'Pack', sale_price: 150, purchase_price: 120, gst_rate: 5, current_stock: 8, min_stock_level: 15 }), name: 'Khoya 250g', hsn_code: '0404', sale_price: 150, gst_rate: 5 };

  const cust = (c) =>
    db
      .prepare(
        `INSERT INTO customers (name, mobile, email, address, gstin, state, opening_balance, credit_limit)
         VALUES (@name, @mobile, @email, @address, @gstin, @state, @opening_balance, @credit_limit)`
      )
      .run(c).lastInsertRowid;

  // state matches the company's own state ('Maharashtra') -> CGST+SGST; different state -> IGST.
  const ramesh = { id: cust({ name: 'Ramesh Kumar', mobile: '9876543210', email: null, address: 'Shivaji Nagar, Pune', gstin: null, state: 'Maharashtra', opening_balance: 0, credit_limit: null }), sameState: true };
  const suresh = { id: cust({ name: 'Suresh Traders', mobile: '9123456780', email: 'suresh@traders.example', address: 'Karol Bagh, Delhi', gstin: '07AAACS1234F1Z5', state: 'Delhi', opening_balance: 0, credit_limit: 10000 }), sameState: false };
  const priya = { id: cust({ name: 'Priya Sharma', mobile: '9988776655', email: 'priya.sharma@example.com', address: 'Kothrud, Pune', gstin: null, state: 'Maharashtra', opening_balance: 0, credit_limit: null }), sameState: true };
  const om = { id: cust({ name: 'Om Sweets & Snacks', mobile: '9812345670', email: 'om.sweets@example.com', address: 'FC Road, Pune', gstin: '27AAACO5678F1Z3', state: 'Maharashtra', opening_balance: 500, credit_limit: 5000 }), sameState: true };
  const anjali = { id: cust({ name: 'Anjali Distributors', mobile: '9765432109', email: 'anjali.dist@example.com', address: 'Ellis Bridge, Ahmedabad', gstin: '24AAACA4321F1Z7', state: 'Gujarat', opening_balance: 0, credit_limit: 15000 }), sameState: false };
  const walkIn = { id: db.prepare(`SELECT id FROM customers WHERE name = 'Walk-in Customer'`).get().id, sameState: null };

  const dateOffset = (daysAgo) => {
    const d = new Date();
    d.setDate(d.getDate() - daysAgo);
    return d.toISOString().slice(0, 10);
  };
  const dueDateFrom = (baseDaysAgo, plusDays) => dateOffset(baseDaysAgo - plusDays);

  const fy = currentFinancialYear();
  let gstCounter = 0;
  let nongstCounter = 0;

  const insertInvoice = (inv, items) => {
    const info = db
      .prepare(
        `INSERT INTO invoices (customer_id, invoice_number, invoice_type, invoice_date, due_date, subtotal, cgst, sgst, igst, round_off, total, payment_mode, payment_status, amount_paid, status)
         VALUES (@customer_id, @invoice_number, @invoice_type, @invoice_date, @due_date, @subtotal, @cgst, @sgst, @igst, @round_off, @total, @payment_mode, @payment_status, @amount_paid, @status)`
      )
      .run(inv);
    const invoiceId = info.lastInsertRowid;
    items.forEach((it) =>
      db
        .prepare(
          `INSERT INTO invoice_items (invoice_id, product_id, product_name, hsn_code, quantity, rate, gst_rate, taxable_amount, cgst, sgst, igst, total)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(invoiceId, it.product_id, it.product_name, it.hsn_code, it.quantity, it.rate, it.gst_rate, it.taxable, it.cgst || 0, it.sgst || 0, it.igst || 0, it.total)
    );
    return invoiceId;
  };

  // Builds one invoice's items + correct GST totals from a list of {product, qty}, given the
  // customer's GST treatment — avoids hand-computing CGST/SGST/IGST/round-off by hand for every
  // one of the ~30 invoices below, which is exactly the kind of arithmetic that's easy to get
  // subtly wrong when done manually at this volume.
  function buildLines(customer, lines) {
    const isGst = customer !== walkIn;
    let subtotal = 0, cgst = 0, sgst = 0, igst = 0;
    const items = lines.map(({ product, qty }) => {
      const taxable = +(product.sale_price * qty).toFixed(2);
      let lineCgst = 0, lineSgst = 0, lineIgst = 0;
      if (isGst && customer.sameState) {
        lineCgst = +(taxable * product.gst_rate / 200).toFixed(2);
        lineSgst = lineCgst;
      } else if (isGst && !customer.sameState) {
        lineIgst = +(taxable * product.gst_rate / 100).toFixed(2);
      }
      subtotal += taxable; cgst += lineCgst; sgst += lineSgst; igst += lineIgst;
      return { product_id: product.id, product_name: product.name, hsn_code: product.hsn_code, quantity: qty, rate: product.sale_price, gst_rate: isGst ? product.gst_rate : 0, taxable, cgst: lineCgst, sgst: lineSgst, igst: lineIgst, total: +(taxable + lineCgst + lineSgst + lineIgst).toFixed(2) };
    });
    const rawTotal = subtotal + cgst + sgst + igst;
    const total = Math.round(rawTotal);
    const roundOff = +(total - rawTotal).toFixed(2);
    return { items, subtotal: +subtotal.toFixed(2), cgst: +cgst.toFixed(2), sgst: +sgst.toFixed(2), igst: +igst.toFixed(2), round_off: roundOff, total };
  }

  function addInvoice(daysAgo, customer, lines, { paymentMode = 'cash', paymentStatus = 'paid', amountPaidRatio = 1, status = 'active', creditDueInDays = null } = {}) {
    const built = buildLines(customer, lines);
    const invoiceType = customer === walkIn ? 'nongst' : 'gst';
    const invoiceNumber = invoiceType === 'gst' ? `GST-${String(++gstCounter).padStart(4, '0')}` : `INV-${String(++nongstCounter).padStart(4, '0')}`;
    const amountPaid = paymentStatus === 'unpaid' ? 0 : +(built.total * amountPaidRatio).toFixed(2);
    const invoiceId = insertInvoice(
      {
        customer_id: customer.id,
        invoice_number: invoiceNumber,
        invoice_type: invoiceType,
        invoice_date: dateOffset(daysAgo),
        due_date: creditDueInDays != null ? dueDateFrom(daysAgo, -creditDueInDays) : null,
        subtotal: built.subtotal, cgst: built.cgst, sgst: built.sgst, igst: built.igst, round_off: built.round_off, total: built.total,
        payment_mode: paymentMode, payment_status: paymentStatus, amount_paid: amountPaid, status,
      },
      built.items
    );
    return { invoiceId, total: built.total };
  }

  // A month's worth of varied, plausible activity — busier some days, quiet others, a realistic
  // mix of customers/products/payment modes/statuses, spread across the last 30 days.
  addInvoice(29, ramesh, [{ product: milk, qty: 5 }], { paymentMode: 'cash' });
  addInvoice(29, om, [{ product: ghee, qty: 2 }, { product: butter, qty: 3 }], { paymentMode: 'credit', paymentStatus: 'partial', amountPaidRatio: 0.42, creditDueInDays: 15 });
  addInvoice(27, suresh, [{ product: cheese, qty: 10 }], { paymentMode: 'upi' });
  addInvoice(26, walkIn, [{ product: buttermilk, qty: 4 }], { paymentMode: 'cash' });
  addInvoice(26, priya, [{ product: curd, qty: 2 }, { product: paneer, qty: 1 }], { paymentMode: 'cash' });
  addInvoice(24, anjali, [{ product: khoya, qty: 5 }], { paymentMode: 'credit', paymentStatus: 'unpaid', creditDueInDays: 15 });
  addInvoice(23, ramesh, [{ product: lassi, qty: 3 }], { paymentMode: 'upi' });
  addInvoice(23, om, [{ product: butter, qty: 1 }], { paymentMode: 'cash', paymentStatus: 'unpaid', status: 'cancelled' });
  addInvoice(21, walkIn, [{ product: milk, qty: 3 }, { product: tonedMilk, qty: 2 }], { paymentMode: 'cash' });
  addInvoice(20, suresh, [{ product: paneer, qty: 6 }], { paymentMode: 'upi' });
  addInvoice(20, priya, [{ product: khoya, qty: 2 }], { paymentMode: 'cash' });
  addInvoice(18, ramesh, [{ product: curd, qty: 4 }], { paymentMode: 'cash' });
  addInvoice(17, om, [{ product: ghee, qty: 1 }, { product: cheese, qty: 2 }], { paymentMode: 'credit', paymentStatus: 'partial', amountPaidRatio: 0.6, creditDueInDays: 10 });
  addInvoice(16, anjali, [{ product: butter, qty: 4 }], { paymentMode: 'upi' });
  addInvoice(16, walkIn, [{ product: lassi, qty: 5 }], { paymentMode: 'cash' });
  addInvoice(14, priya, [{ product: milk, qty: 6 }], { paymentMode: 'cash' });
  addInvoice(13, suresh, [{ product: khoya, qty: 3 }, { product: cheese, qty: 1 }], { paymentMode: 'upi' });
  addInvoice(12, ramesh, [{ product: tonedMilk, qty: 5 }], { paymentMode: 'cash' });
  addInvoice(11, om, [{ product: paneer, qty: 2 }], { paymentMode: 'cash' });
  addInvoice(10, anjali, [{ product: ghee, qty: 3 }], { paymentMode: 'credit', paymentStatus: 'unpaid', creditDueInDays: 20 });
  addInvoice(9, walkIn, [{ product: buttermilk, qty: 6 }], { paymentMode: 'cash' });
  addInvoice(8, priya, [{ product: curd, qty: 3 }, { product: paneer, qty: 1 }], { paymentMode: 'upi' });
  addInvoice(7, ramesh, [{ product: milk, qty: 4 }], { paymentMode: 'cash' });
  addInvoice(6, suresh, [{ product: butter, qty: 2 }], { paymentMode: 'upi' });
  addInvoice(6, om, [{ product: lassi, qty: 4 }], { paymentMode: 'cash' });
  addInvoice(5, walkIn, [{ product: tonedMilk, qty: 3 }], { paymentMode: 'cash' });
  addInvoice(4, anjali, [{ product: khoya, qty: 4 }], { paymentMode: 'credit', paymentStatus: 'partial', amountPaidRatio: 0.5, creditDueInDays: 15 });
  addInvoice(3, priya, [{ product: ghee, qty: 1 }], { paymentMode: 'upi' });
  addInvoice(2, ramesh, [{ product: curd, qty: 2 }, { product: cheese, qty: 1 }], { paymentMode: 'cash' });
  addInvoice(1, om, [{ product: milk, qty: 8 }], { paymentMode: 'cash' });
  addInvoice(0, walkIn, [{ product: paneer, qty: 2 }], { paymentMode: 'upi' });

  // Find the cancelled invoice above and log it, mirroring how a real cancellation is recorded.
  const cancelledRow = db.prepare(`SELECT id, total FROM invoices WHERE status = 'cancelled' ORDER BY id DESC LIMIT 1`).get();
  if (cancelledRow) {
    db.prepare(`INSERT INTO invoice_edit_log (invoice_id, action, edited_by, reason, old_total, new_total) VALUES (?, 'cancel', 'demo', 'Sample cancelled invoice for preview purposes', ?, 0)`).run(cancelledRow.id, cancelledRow.total);
  }

  // A couple of stock adjustments and standalone payment collections so those screens/reports
  // aren't empty either.
  db.prepare(`INSERT INTO stock_adjustments (product_id, quantity, reason, adjusted_by, created_at) VALUES (?, ?, ?, ?, ?)`).run(ghee.id, 20, 'New stock received from supplier', 'demo', `${dateOffset(15)}T10:00:00`);
  db.prepare(`INSERT INTO stock_adjustments (product_id, quantity, reason, adjusted_by, created_at) VALUES (?, ?, ?, ?, ?)`).run(khoya.id, -2, 'Spoiled/damaged stock written off', 'demo', `${dateOffset(9)}T09:30:00`);

  const partialInvoiceIds = db.prepare(`SELECT id, amount_paid FROM invoices WHERE payment_status = 'partial'`).all();
  partialInvoiceIds.forEach((row, idx) => {
    db.prepare(`INSERT INTO payments (invoice_id, amount, payment_mode, payment_date, notes) VALUES (?, ?, ?, ?, ?)`).run(row.id, row.amount_paid, 'cash', dateOffset(idx === 0 ? 25 : 15), 'Partial payment collected');
  });

  db.prepare(`UPDATE invoice_counters SET current_number = ? WHERE counter_type = 'gst' AND financial_year = ?`).run(gstCounter, fy);
  db.prepare(`UPDATE invoice_counters SET current_number = ? WHERE counter_type = 'nongst' AND financial_year = ?`).run(nongstCounter, fy);
}

ensureSeedData();

module.exports = { db, currentFinancialYear, seedPreviewData, DEFAULT_WEBHOOK_URL, PREVIEW_CLIENT_ID };
