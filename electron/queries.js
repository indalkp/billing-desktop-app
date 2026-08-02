const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const { db, currentFinancialYear, seedPreviewData, DEFAULT_WEBHOOK_URL } = require('./database');
const { pushWebhookEvent } = require('./sync');

// ---------- helpers ----------

function roundToRupee(amount) {
  // Standard India GST rounding: round total to nearest whole rupee, return { rounded, roundOff }
  const rounded = Math.round(amount);
  const roundOff = +(rounded - amount).toFixed(2);
  return { rounded, roundOff };
}

function nextInvoiceNumber(counterType) {
  const fy = currentFinancialYear();
  let row = db
    .prepare(`SELECT * FROM invoice_counters WHERE counter_type = ? ORDER BY id DESC LIMIT 1`)
    .get(counterType);
  if (!row || row.financial_year !== fy) {
    const info = db
      .prepare(`INSERT INTO invoice_counters (counter_type, current_number, financial_year) VALUES (?, 0, ?)`)
      .run(counterType, fy);
    row = { id: info.lastInsertRowid, counter_type: counterType, current_number: 0, financial_year: fy };
  }
  const nextNum = row.current_number + 1;
  db.prepare(`UPDATE invoice_counters SET current_number = ? WHERE id = ?`).run(nextNum, row.id);
  const company = db.prepare('SELECT invoice_prefix_gst, invoice_prefix_nongst FROM company WHERE id = 1').get();
  const prefix = counterType === 'gst' ? company.invoice_prefix_gst : company.invoice_prefix_nongst;
  return `${prefix}-${String(nextNum).padStart(4, '0')}`;
}

// Shared by auth.resetToRealAccount() (preview -> real transition) and auth.resetInstall()
// (real account starting fully over) — wipes every business-data table and blanks the company
// row back to a genuinely fresh state, including cloud/licensing fields, then restores the one
// row every install needs (Walk-in Customer). Local-data-only; never touches any remote Sheet.
function wipeAllData_() {
  const wipeTables = ['invoice_edit_log', 'invoice_items', 'invoices', 'payments', 'stock_adjustments', 'products', 'categories', 'customers', 'users', 'invoice_counters'];
  const tx = db.transaction(() => {
    wipeTables.forEach((t) => db.prepare(`DELETE FROM ${t}`).run());
    db.prepare(
      `UPDATE company SET name='', address=NULL, mobile=NULL, email=NULL, gstin=NULL, state=NULL, license_label=NULL,
       is_preview_mode=0, client_id=NULL, apps_script_webhook_url=NULL, product_key=NULL, client_registered=0 WHERE id = 1`
    ).run();
    db.prepare(`INSERT INTO customers (name, mobile) VALUES ('Walk-in Customer', NULL)`).run();
  });
  tx();
}

function suggestDueDate(paymentMode, days = 15) {
  if (paymentMode !== 'credit') return null;
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

// Security-question answers are matched case/space-insensitively so a user isn't locked out by
// remembering "Mumbai" when they typed "mumbai " at signup.
function normalizeAnswer_(answer) {
  return String(answer ?? '').trim().toLowerCase();
}

// Lenient numeric parse for imported cells — strips currency symbols, commas, %, spaces so
// "₹1,250", "1,250.50" and "5%" all import as numbers. Returns 0 for anything unparseable.
function toNumber_(value) {
  if (value == null || value === '') return 0;
  const n = parseFloat(String(value).replace(/[^0-9.\-]/g, ''));
  return Number.isFinite(n) ? n : 0;
}

// Finds a category by name (case-insensitive) or creates it — used by product import so a
// "Category" column in someone else's export just works.
function categoryIdByName_(name) {
  if (!name) return null;
  const found = db.prepare('SELECT id FROM categories WHERE lower(name) = lower(?)').get(name);
  if (found) return found.id;
  return db.prepare('INSERT INTO categories (name) VALUES (?)').run(name).lastInsertRowid;
}

// ---------- auth ----------

const auth = {
  // Login-facing list: only ACTIVE users appear on the sign-in screen. Deactivated staff (Phase 4)
  // stay in the table for history but can no longer log in or be picked.
  listUsers() {
    return db.prepare("SELECT id, username, role FROM users WHERE active IS NULL OR active = 1 ORDER BY id").all();
  },
  // Staff-management list: every user including deactivated ones, with status + created date.
  listStaff() {
    return db.prepare('SELECT id, username, role, created_at, COALESCE(active, 1) AS active FROM users ORDER BY id').all();
  },
  hasAnyUsers() {
    return db.prepare('SELECT COUNT(*) as c FROM users').get().c > 0;
  },
  // First-run only: creates the business name + the first admin account in one step (Part F's
  // "Create Your Account" screen). The bare-minimum business profile (address/mobile/email/state)
  // is required here too — mobile and email double as alternate sign-in identifiers for this
  // admin (see login() below), and state is what invoice GST calculations key off. Registration
  // with the cloud backend is queued separately by the sync engine once company.name is set —
  // this call itself never touches the network.
  createAccount({ business_name, address, mobile, email, state, username, password, security_q1, security_a1, security_q2, security_a2 }) {
    if (auth.hasAnyUsers()) throw new Error('An account already exists on this install.');
    if (!business_name || !business_name.trim()) throw new Error('Business name is required');
    if (!address || !address.trim()) throw new Error('Business address is required');
    if (!mobile || !mobile.trim()) throw new Error('Mobile number is required');
    if (!email || !email.trim()) throw new Error('Email address is required');
    if (!state || !state.trim()) throw new Error('State is required');
    if (!username || !username.trim()) throw new Error('Username is required');
    if (!password || password.length < 6) throw new Error('Password must be at least 6 characters');

    const hash = bcrypt.hashSync(String(password), 10);
    // Security answers are optional at creation but strongly recommended — they are the offline
    // path back in if the password is forgotten (see resetPasswordViaAnswers). Answers are stored
    // bcrypt-hashed and normalised (trimmed + lower-cased) so "Mumbai" and "mumbai " both match.
    const a1 = security_a1 ? bcrypt.hashSync(normalizeAnswer_(security_a1), 10) : null;
    const a2 = security_a2 ? bcrypt.hashSync(normalizeAnswer_(security_a2), 10) : null;
    const info = db.prepare(
      'INSERT INTO users (username, pin, role, security_q1, security_a1_hash, security_q2, security_a2_hash, active) VALUES (?, ?, ?, ?, ?, ?, ?, 1)'
    ).run(username.trim(), hash, 'admin', security_q1 || null, a1, security_q2 || null, a2);
    db.prepare('UPDATE company SET name = ?, address = ?, mobile = ?, email = ?, state = ? WHERE id = 1').run(
      business_name.trim(), address.trim(), mobile.trim(), email.trim(), state.trim()
    );

    return { id: info.lastInsertRowid, username: username.trim(), role: 'admin' };
  },
  // First-run "Preview with sample data" choice — seeds a full month of realistic dairy-shop
  // activity (see seedPreviewData in database.js) and logs straight into the demo/admin account.
  startPreview() {
    if (auth.hasAnyUsers()) throw new Error('An account already exists on this install.');
    seedPreviewData();
    return { username: 'demo', role: 'admin' };
  },
  // Lets someone who started in preview mode go live: wipes every seeded row (local-only, never
  // synced anywhere — see PREVIEW_CLIENT_ID in database.js) and resets company/company-cloud
  // fields, so the app comes back up exactly like a genuinely fresh install.
  resetToRealAccount() {
    wipeAllData_();
    return { ok: true };
  },
  // General-purpose reset for a REAL (non-preview) install that wants to start completely over —
  // e.g. testing, or genuinely re-provisioning a machine. The UI (Settings) is responsible for
  // offering a backup first; this function itself just does the wipe once called, no confirmation
  // logic here (that's a UI/UX concern, not a data-layer one).
  resetInstall() {
    wipeAllData_();
    return { ok: true };
  },
  // `identifier` is normally a username (staff always sign in this way), but for an admin it can
  // also be the business's Email or Mobile from the Company Profile — one account, several ways
  // to remember how to get back in, rather than forcing an exact username match. Only one admin
  // account exists per install, so an email/mobile match resolves unambiguously to it.
  login(identifier, pin) {
    let user = db.prepare('SELECT * FROM users WHERE username = ?').get(identifier);
    if (!user) {
      const id = String(identifier || '').trim().toLowerCase();
      const comp = db.prepare('SELECT email, mobile FROM company WHERE id = 1').get();
      if (id && comp && ((comp.email && comp.email.toLowerCase() === id) || (comp.mobile && comp.mobile.toLowerCase() === id))) {
        user = db.prepare(`SELECT * FROM users WHERE role = 'admin' ORDER BY id LIMIT 1`).get();
      }
    }
    if (!user) return { success: false, error: 'User not found' };
    const ok = bcrypt.compareSync(String(pin), user.pin);
    if (!ok) return { success: false, error: 'Incorrect password' };
    return { success: true, user: { id: user.id, username: user.username, role: user.role } };
  },
  createUser(username, pin, role = 'staff') {
    if (!/^\d{4}$/.test(String(pin))) throw new Error('PIN must be exactly 4 digits');
    const hash = bcrypt.hashSync(String(pin), 10);
    const info = db
      .prepare('INSERT INTO users (username, pin, role) VALUES (?, ?, ?)')
      .run(username, hash, role);
    return { id: info.lastInsertRowid, username, role };
  },
  verifyAdminPin(username, pin) {
    const user = db.prepare(`SELECT * FROM users WHERE username = ? AND role = 'admin'`).get(username);
    if (!user) return false;
    return bcrypt.compareSync(String(pin), user.pin);
  },
  // Used for "any admin can authorize this" flows (e.g. cancel/void) where the acting
  // user isn't necessarily the admin themselves — checks the PIN against every admin account.
  verifyAnyAdminPin(pin) {
    const admins = db.prepare(`SELECT * FROM users WHERE role = 'admin'`).all();
    return admins.some((u) => bcrypt.compareSync(String(pin), u.pin));
  },
  // Lets an admin replace their login PIN with a real password (or rotate an existing password) —
  // the only write path that changes an existing admin's credential; re-verifies whatever is
  // currently stored (PIN or password, doesn't matter which) before accepting the new one.
  setAdminPassword(username, currentPin, newPassword) {
    const user = db.prepare(`SELECT * FROM users WHERE username = ? AND role = 'admin'`).get(username);
    if (!user) throw new Error('Admin account not found');
    if (!bcrypt.compareSync(String(currentPin), user.pin)) throw new Error('Current PIN or password is incorrect');
    if (!newPassword || newPassword.length < 6) throw new Error('New password must be at least 6 characters');
    const hash = bcrypt.hashSync(String(newPassword), 10);
    db.prepare('UPDATE users SET pin = ? WHERE id = ?').run(hash, user.id);
    return { ok: true };
  },

  // ----- Password recovery (offline security questions + optional cloud OTP) -----

  // Set/replace the two security questions for the admin. Requires the current password/PIN so a
  // walk-up attacker can't silently swap in questions they know the answers to.
  setSecurityQuestions(username, currentSecret, { q1, a1, q2, a2 }) {
    const user = db.prepare(`SELECT * FROM users WHERE username = ? AND role = 'admin'`).get(username);
    if (!user) throw new Error('Admin account not found');
    if (!bcrypt.compareSync(String(currentSecret), user.pin)) throw new Error('Current PIN or password is incorrect');
    if (!q1 || !a1 || !q2 || !a2) throw new Error('Please set two questions and two answers');
    db.prepare('UPDATE users SET security_q1 = ?, security_a1_hash = ?, security_q2 = ?, security_a2_hash = ? WHERE id = ?')
      .run(q1, bcrypt.hashSync(normalizeAnswer_(a1), 10), q2, bcrypt.hashSync(normalizeAnswer_(a2), 10), user.id);
    return { ok: true };
  },

  // Returns just the questions (never the answer hashes) for the "Forgot Password" screen, plus
  // whether cloud OTP is available (a registered email/mobile through an activated Cloud Backup).
  getRecoveryOptions(username) {
    const user = db.prepare(`SELECT * FROM users WHERE role = 'admin' AND (username = ? OR ? = '') ORDER BY id LIMIT 1`).get(username || '', username || '');
    const admin = user || db.prepare(`SELECT * FROM users WHERE role = 'admin' ORDER BY id LIMIT 1`).get();
    if (!admin) throw new Error('No admin account found');
    const comp = db.prepare('SELECT email, mobile, client_registered FROM company WHERE id = 1').get() || {};
    return {
      username: admin.username,
      questions: [admin.security_q1, admin.security_q2].filter(Boolean),
      hasQuestions: !!(admin.security_a1_hash && admin.security_a2_hash),
      cloudAvailable: !!(comp.client_registered && (comp.email || comp.mobile)),
      emailHint: comp.email ? maskContact_(comp.email) : null,
      mobileHint: comp.mobile ? maskContact_(comp.mobile) : null,
    };
  },

  // Offline reset: verify BOTH security answers, then set the new password. Fully works with no
  // internet — this is the guaranteed way back in.
  resetPasswordViaAnswers(username, answers, newPassword) {
    const admin = db.prepare(`SELECT * FROM users WHERE role = 'admin' AND (username = ? OR ? = '') ORDER BY id LIMIT 1`).get(username || '', username || '')
      || db.prepare(`SELECT * FROM users WHERE role = 'admin' ORDER BY id LIMIT 1`).get();
    if (!admin) throw new Error('No admin account found');
    if (!admin.security_a1_hash || !admin.security_a2_hash) throw new Error('No security questions were set for this account');
    const ok1 = bcrypt.compareSync(normalizeAnswer_(answers?.a1), admin.security_a1_hash);
    const ok2 = bcrypt.compareSync(normalizeAnswer_(answers?.a2), admin.security_a2_hash);
    if (!ok1 || !ok2) throw new Error('One or more answers are incorrect');
    if (!newPassword || newPassword.length < 6) throw new Error('New password must be at least 6 characters');
    db.prepare('UPDATE users SET pin = ? WHERE id = ?').run(bcrypt.hashSync(String(newPassword), 10), admin.id);
    return { ok: true };
  },

  // Local device reset — the last-resort recovery for an owner who is physically at the machine
  // but has no security questions set and no cloud OTP (e.g. an account created before security
  // questions existed). Physical access already lets someone wipe the whole install, so allowing a
  // password reset that KEEPS the data is strictly safer; we only ask them to type the business
  // name as a light confirmation that they're the owner, not a random passer-by.
  resetPasswordLocal(username, businessNameConfirm, newPassword) {
    const admin = db.prepare(`SELECT * FROM users WHERE role = 'admin' AND (username = ? OR ? = '') ORDER BY id LIMIT 1`).get(username || '', username || '')
      || db.prepare(`SELECT * FROM users WHERE role = 'admin' ORDER BY id LIMIT 1`).get();
    if (!admin) throw new Error('No admin account found');
    const comp = db.prepare('SELECT name FROM company WHERE id = 1').get() || {};
    const expected = String(comp.name || '').trim().toLowerCase();
    const given = String(businessNameConfirm || '').trim().toLowerCase();
    if (!expected) throw new Error('No business name is set for this install');
    if (given !== expected) throw new Error('Business name does not match this install');
    if (!newPassword || newPassword.length < 6) throw new Error('New password must be at least 6 characters');
    db.prepare('UPDATE users SET pin = ?, reset_otp_hash = NULL, reset_otp_expires = NULL WHERE id = ?')
      .run(bcrypt.hashSync(String(newPassword), 10), admin.id);
    return { ok: true };
  },

  // Cloud OTP: generate a 6-digit code, store it hashed with a 15-minute expiry, and ask the
  // backend to deliver the plaintext to the registered email/mobile. Delivery depends on the Apps
  // Script backend handling a 'password_reset_otp' event; if it isn't wired up, the security-
  // question path above still works offline. Returns where the code was sent (masked).
  requestPasswordOtp(username) {
    const admin = db.prepare(`SELECT * FROM users WHERE role = 'admin' AND (username = ? OR ? = '') ORDER BY id LIMIT 1`).get(username || '', username || '')
      || db.prepare(`SELECT * FROM users WHERE role = 'admin' ORDER BY id LIMIT 1`).get();
    if (!admin) throw new Error('No admin account found');
    const comp = db.prepare('SELECT name, email, mobile, client_registered FROM company WHERE id = 1').get() || {};
    if (!comp.client_registered) throw new Error('Cloud Backup is not active — use your security questions instead');
    if (!comp.email && !comp.mobile) throw new Error('No registered email or mobile to send a code to');
    const otp = String(Math.floor(100000 + Math.random() * 900000));
    const expires = Date.now() + 15 * 60 * 1000;
    db.prepare('UPDATE users SET reset_otp_hash = ?, reset_otp_expires = ? WHERE id = ?')
      .run(bcrypt.hashSync(otp, 10), expires, admin.id);
    pushWebhookEvent({ type: 'password_reset_otp', business_name: comp.name || '', to_email: comp.email || '', to_mobile: comp.mobile || '', otp });
    return { ok: true, emailHint: comp.email ? maskContact_(comp.email) : null, mobileHint: comp.mobile ? maskContact_(comp.mobile) : null };
  },

  verifyOtpAndReset(username, otp, newPassword) {
    const admin = db.prepare(`SELECT * FROM users WHERE role = 'admin' AND (username = ? OR ? = '') ORDER BY id LIMIT 1`).get(username || '', username || '')
      || db.prepare(`SELECT * FROM users WHERE role = 'admin' ORDER BY id LIMIT 1`).get();
    if (!admin) throw new Error('No admin account found');
    if (!admin.reset_otp_hash || !admin.reset_otp_expires) throw new Error('No reset code was requested');
    if (Date.now() > admin.reset_otp_expires) throw new Error('The code has expired — request a new one');
    if (!bcrypt.compareSync(String(otp || ''), admin.reset_otp_hash)) throw new Error('Incorrect code');
    if (!newPassword || newPassword.length < 6) throw new Error('New password must be at least 6 characters');
    db.prepare('UPDATE users SET pin = ?, reset_otp_hash = NULL, reset_otp_expires = NULL WHERE id = ?')
      .run(bcrypt.hashSync(String(newPassword), 10), admin.id);
    return { ok: true };
  },

  // ----- Staff management (Phase 4) -----

  resetUserPin(userId, newPin) {
    if (!/^\d{4}$/.test(String(newPin))) throw new Error('PIN must be exactly 4 digits');
    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(userId);
    if (!user) throw new Error('User not found');
    db.prepare('UPDATE users SET pin = ? WHERE id = ?').run(bcrypt.hashSync(String(newPin), 10), userId);
    return { ok: true };
  },
  setUserRole(userId, role) {
    if (!['admin', 'staff'].includes(role)) throw new Error('Invalid role');
    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(userId);
    if (!user) throw new Error('User not found');
    // Never leave the install with zero active admins.
    if (user.role === 'admin' && role !== 'admin' && countActiveAdmins_() <= 1) {
      throw new Error('This is the only admin — promote another user to Admin first');
    }
    db.prepare('UPDATE users SET role = ? WHERE id = ?').run(role, userId);
    return { ok: true };
  },
  setUserActive(userId, active) {
    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(userId);
    if (!user) throw new Error('User not found');
    if (!active && user.role === 'admin' && countActiveAdmins_() <= 1) {
      throw new Error('Cannot deactivate the only admin');
    }
    db.prepare('UPDATE users SET active = ? WHERE id = ?').run(active ? 1 : 0, userId);
    return { ok: true };
  },
  deleteUser(userId) {
    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(userId);
    if (!user) throw new Error('User not found');
    if (user.role === 'admin' && countActiveAdmins_() <= 1) {
      throw new Error('Cannot delete the only admin account');
    }
    db.prepare('DELETE FROM users WHERE id = ?').run(userId);
    return { ok: true };
  },
};

function countActiveAdmins_() {
  return db.prepare("SELECT COUNT(*) AS c FROM users WHERE role = 'admin' AND (active IS NULL OR active = 1)").get().c;
}

// Masks an email/mobile for display in recovery hints, e.g. "in****@gmail.com" / "98****3210".
function maskContact_(value) {
  const s = String(value || '');
  if (s.includes('@')) {
    const [name, domain] = s.split('@');
    return `${name.slice(0, 2)}${'*'.repeat(Math.max(2, name.length - 2))}@${domain}`;
  }
  if (s.length >= 4) return `${s.slice(0, 2)}${'*'.repeat(s.length - 4)}${s.slice(-2)}`;
  return s;
}

// ---------- company ----------

const company = {
  get() {
    return db.prepare('SELECT * FROM company WHERE id = 1').get();
  },
  update(fields) {
    const allowed = [
      'name', 'address', 'mobile', 'email', 'gstin', 'state', 'logo_path', 'upi_id',
      'invoice_prefix_gst', 'invoice_prefix_nongst', 'language', 'print_size', 'print_orientation',
      'whatsapp_mode', 'whatsapp_api_key', 'whatsapp_api_url', 'apps_script_webhook_url',
      'allow_negative_stock', 'invoice_edit_locked', 'license_label',
      'bank_name', 'bank_account_name', 'bank_account_number', 'bank_ifsc', 'bank_branch',
      'show_logo', 'show_upi_qr', 'show_bank_details', 'show_signature', 'show_amount_words', 'show_copy_label',
      'brand_color', 'invoice_terms', 'template_style', 'theme_id', 'theme_mode', 'custom_theme_json',
    ];
    const keys = Object.keys(fields).filter((k) => allowed.includes(k));
    if (keys.length === 0) return company.get();
    const setClause = keys.map((k) => `${k} = @${k}`).join(', ');
    db.prepare(`UPDATE company SET ${setClause} WHERE id = 1`).run(fields);
    return company.get();
  },
};

// ---------- cloud backup activation (Registration Key gate) ----------

const cloud = {
  // Storing the key + assigning client_id/webhook here only *stages* activation locally — the
  // sync engine's syncClientRegistration() (electron/syncEngine.js) is what actually sends
  // register_client with this key to Code.gs on the next tick, and Code.gs is the real
  // authority: an invalid/already-used key comes back as an error and client_registered stays 0,
  // so nothing here should be treated as "activated" until company.client_registered flips.
  activate(productKey) {
    if (!productKey || !productKey.trim()) throw new Error('Registration key is required');
    const current = company.get();
    if (current.is_preview_mode) throw new Error('Preview installs cannot activate Cloud Backup — switch to a real account first.');
    db.prepare(
      `UPDATE company SET product_key = ?, client_id = COALESCE(client_id, ?), apps_script_webhook_url = ?, client_registered = 0 WHERE id = 1`
    ).run(productKey.trim(), crypto.randomUUID(), DEFAULT_WEBHOOK_URL || null);
    return company.get();
  },
  // Sets/updates the credentials used to sign in on the mobile dashboard — by default this is the
  // same Username+Password the admin just created for the desktop app, staged here right at
  // account creation (see CreateAccount.jsx), before Cloud Backup may even be activated yet. Uses
  // salted SHA-256, not bcrypt: Apps Script's built-in Utilities.computeDigest only supports
  // standard digest algorithms, not bcrypt, so both sides need a scheme Code.gs can actually
  // recompute itself.
  setMobileCredentials({ username, password }) {
    if (!username || !username.trim()) throw new Error('Username is required');
    if (!password || password.length < 6) throw new Error('Password must be at least 6 characters');
    const current = company.get();
    if (current.is_preview_mode) throw new Error('Preview installs cannot set mobile credentials.');

    const salt = crypto.randomBytes(16).toString('hex');
    const hash = crypto.createHash('sha256').update(salt + password).digest('hex');
    db.prepare(
      'UPDATE company SET mobile_username = ?, mobile_password_hash = ?, mobile_password_salt = ?, mobile_credentials_synced = 0 WHERE id = 1'
    ).run(username.trim(), hash, salt);

    // Only push to Code.gs right away if this install is already a known row in its registry —
    // otherwise Code.gs correctly rejects it ("not registered yet"), and there's no reply to
    // react to anyway (pushWebhookEvent is fire-and-forget). If not registered yet, the staged
    // credentials just sit here until electron/syncEngine.js's syncClientRegistration() pushes
    // them itself on the tick where registration completes (or on any later tick, retried until
    // confirmed via mobile_credentials_synced).
    if (current.client_id && current.client_registered) {
      const { pushWebhookEvent } = require('./sync');
      pushWebhookEvent({
        type: 'update_mobile_credentials',
        client_id: current.client_id,
        mobile_username: username.trim(),
        mobile_password_hash: hash,
        mobile_password_salt: salt,
      });
    }

    return company.get();
  },
  // Lets a customer who hasn't activated Cloud Backup yet (no apps_script_webhook_url configured
  // locally, since that only gets set by activate() above) ask the app owner for a Registration
  // Key. Posts straight to DEFAULT_WEBHOOK_URL — the same shared backend every install ships
  // with — rather than the per-company field, since there's nothing configured there yet.
  async requestKey() {
    if (!DEFAULT_WEBHOOK_URL) throw new Error('No backup service is configured in this build.');
    const current = company.get();
    const { postJson } = require('./syncEngine');
    const result = await postJson(DEFAULT_WEBHOOK_URL, {
      type: 'request_key',
      business_name: current.name || 'Unnamed Business',
      contact_mobile: current.mobile || undefined,
      contact_email: current.email || undefined,
    });
    if (!result.ok || !result.data || result.data.ok !== true) {
      throw new Error(result.error || 'Could not send the request — check your internet connection and try again.');
    }
    return { ok: true };
  },
};

// ---------- categories ----------

const categories = {
  list() {
    return db
      .prepare(
        `SELECT c.*, (SELECT COUNT(*) FROM products p WHERE p.category_id = c.id) as product_count
         FROM categories c ORDER BY c.name`
      )
      .all();
  },
  create({ name, description }) {
    const info = db.prepare('INSERT INTO categories (name, description) VALUES (?, ?)').run(name, description || null);
    return { id: info.lastInsertRowid, name, description };
  },
  update(id, { name, description }) {
    db.prepare('UPDATE categories SET name = ?, description = ?, sync_status = 0 WHERE id = ?').run(name, description || null, id);
    return db.prepare('SELECT * FROM categories WHERE id = ?').get(id);
  },
  delete(id) {
    // products.category_id has ON DELETE SET NULL — safe to delete, products are preserved
    db.prepare('DELETE FROM categories WHERE id = ?').run(id);
    return { success: true };
  },
};

// ---------- products ----------

const products = {
  list({ categoryId, search } = {}) {
    let sql = `SELECT p.*, c.name as category_name FROM products p LEFT JOIN categories c ON c.id = p.category_id WHERE p.is_active = 1`;
    const params = [];
    if (categoryId) {
      sql += ' AND p.category_id = ?';
      params.push(categoryId);
    }
    if (search) {
      sql += ' AND (p.name LIKE ? OR p.hsn_code LIKE ?)';
      params.push(`%${search}%`, `%${search}%`);
    }
    sql += ' ORDER BY p.name';
    return db.prepare(sql).all(...params);
  },
  lowStock() {
    return db
      .prepare('SELECT * FROM products WHERE is_active = 1 AND current_stock < min_stock_level ORDER BY name')
      .all();
  },
  create(p) {
    const info = db
      .prepare(
        `INSERT INTO products (category_id, name, hsn_code, unit, sale_price, purchase_price, gst_rate, current_stock, min_stock_level)
         VALUES (@category_id, @name, @hsn_code, @unit, @sale_price, @purchase_price, @gst_rate, @current_stock, @min_stock_level)`
      )
      .run({
        category_id: p.category_id || null,
        name: p.name,
        hsn_code: p.hsn_code || null,
        unit: p.unit || 'Pcs',
        sale_price: p.sale_price || 0,
        purchase_price: p.purchase_price || null,
        gst_rate: p.gst_rate || 0,
        current_stock: p.current_stock || 0,
        min_stock_level: p.min_stock_level || 0,
      });
    return db.prepare('SELECT * FROM products WHERE id = ?').get(info.lastInsertRowid);
  },
  update(id, p) {
    db.prepare(
      `UPDATE products SET category_id=@category_id, name=@name, hsn_code=@hsn_code, unit=@unit,
       sale_price=@sale_price, purchase_price=@purchase_price, gst_rate=@gst_rate,
       min_stock_level=@min_stock_level, sync_status=0 WHERE id=@id`
    ).run({
      id,
      category_id: p.category_id || null,
      name: p.name,
      hsn_code: p.hsn_code || null,
      unit: p.unit || 'Pcs',
      sale_price: p.sale_price || 0,
      purchase_price: p.purchase_price || null,
      gst_rate: p.gst_rate || 0,
      min_stock_level: p.min_stock_level || 0,
    });
    return db.prepare('SELECT * FROM products WHERE id = ?').get(id);
  },
  delete(id) {
    db.prepare('UPDATE products SET is_active = 0, sync_status = 0 WHERE id = ?').run(id);
    return { success: true };
  },
  // Bulk import from the Import Data wizard. Each row is already mapped to our field names by the
  // UI. Insert-or-update by product name (case-insensitive) so re-importing a corrected sheet
  // updates rather than duplicates. Categories are matched/created by name. All-or-nothing via a
  // transaction; returns a per-outcome summary.
  bulkImport(rows) {
    let added = 0, updated = 0, skipped = 0;
    const errors = [];
    const tx = db.transaction(() => {
      rows.forEach((raw, i) => {
        const name = String(raw.name || '').trim();
        if (!name) { skipped++; errors.push(`Row ${i + 1}: missing product name`); return; }
        const category_id = raw.category ? categoryIdByName_(String(raw.category).trim()) : null;
        const fields = {
          category_id,
          name,
          hsn_code: raw.hsn_code ? String(raw.hsn_code).trim() : null,
          unit: raw.unit ? String(raw.unit).trim() : 'Pcs',
          sale_price: toNumber_(raw.sale_price),
          purchase_price: raw.purchase_price != null && raw.purchase_price !== '' ? toNumber_(raw.purchase_price) : null,
          gst_rate: toNumber_(raw.gst_rate),
          current_stock: toNumber_(raw.current_stock),
          min_stock_level: toNumber_(raw.min_stock_level),
        };
        const existing = db.prepare('SELECT id FROM products WHERE lower(name) = lower(?)').get(name);
        if (existing) {
          db.prepare(
            `UPDATE products SET category_id=@category_id, hsn_code=@hsn_code, unit=@unit, sale_price=@sale_price,
             purchase_price=@purchase_price, gst_rate=@gst_rate, min_stock_level=@min_stock_level, is_active=1, sync_status=0 WHERE id=@id`
          ).run({ ...fields, id: existing.id });
          updated++;
        } else {
          db.prepare(
            `INSERT INTO products (category_id, name, hsn_code, unit, sale_price, purchase_price, gst_rate, current_stock, min_stock_level)
             VALUES (@category_id, @name, @hsn_code, @unit, @sale_price, @purchase_price, @gst_rate, @current_stock, @min_stock_level)`
          ).run(fields);
          added++;
        }
      });
    });
    tx();
    return { added, updated, skipped, errors };
  },
};

// ---------- customers ----------

const customers = {
  list({ search, state, hasBalance } = {}) {
    let sql = `SELECT cu.*,
      COALESCE((SELECT SUM(i.total) FROM invoices i WHERE i.customer_id = cu.id AND i.status='active'), 0) as total_purchased,
      COALESCE((SELECT SUM(i.amount_paid) FROM invoices i WHERE i.customer_id = cu.id AND i.status='active'), 0) as total_paid
      FROM customers cu WHERE 1=1`;
    const params = [];
    if (search) {
      sql += ' AND (cu.name LIKE ? OR cu.mobile LIKE ? OR cu.gstin LIKE ?)';
      params.push(`%${search}%`, `%${search}%`, `%${search}%`);
    }
    if (state) {
      sql += ' AND cu.state = ?';
      params.push(state);
    }
    sql += ' ORDER BY cu.name';
    let rows = db.prepare(sql).all(...params);
    rows = rows.map((r) => ({ ...r, outstanding: +(r.total_purchased + r.opening_balance - r.total_paid).toFixed(2) }));
    if (hasBalance) rows = rows.filter((r) => r.outstanding > 0);
    return rows;
  },
  get(id) {
    return db.prepare('SELECT * FROM customers WHERE id = ?').get(id);
  },
  create(c) {
    const info = db
      .prepare(
        `INSERT INTO customers (name, mobile, email, address, gstin, state, opening_balance, credit_limit)
         VALUES (@name, @mobile, @email, @address, @gstin, @state, @opening_balance, @credit_limit)`
      )
      .run({
        name: c.name,
        mobile: c.mobile || null,
        email: c.email || null,
        address: c.address || null,
        gstin: c.gstin || null,
        state: c.state || null,
        opening_balance: c.opening_balance || 0,
        credit_limit: c.credit_limit || null,
      });
    return db.prepare('SELECT * FROM customers WHERE id = ?').get(info.lastInsertRowid);
  },
  update(id, c) {
    db.prepare(
      `UPDATE customers SET name=@name, mobile=@mobile, email=@email, address=@address,
       gstin=@gstin, state=@state, opening_balance=@opening_balance, credit_limit=@credit_limit, sync_status=0 WHERE id=@id`
    ).run({
      id,
      name: c.name,
      mobile: c.mobile || null,
      email: c.email || null,
      address: c.address || null,
      gstin: c.gstin || null,
      state: c.state || null,
      opening_balance: c.opening_balance || 0,
      credit_limit: c.credit_limit || null,
    });
    return db.prepare('SELECT * FROM customers WHERE id = ?').get(id);
  },
  delete(id) {
    db.prepare('DELETE FROM customers WHERE id = ?').run(id);
    return { success: true };
  },
  // Bulk import from the Import Data wizard. Insert-or-update by name + mobile so re-imports don't
  // duplicate. Rows without a name are skipped. Returns a per-outcome summary.
  bulkImport(rows) {
    let added = 0, updated = 0, skipped = 0;
    const errors = [];
    const tx = db.transaction(() => {
      rows.forEach((raw, i) => {
        const name = String(raw.name || '').trim();
        if (!name) { skipped++; errors.push(`Row ${i + 1}: missing customer name`); return; }
        const mobile = raw.mobile ? String(raw.mobile).trim() : null;
        const fields = {
          name,
          mobile,
          email: raw.email ? String(raw.email).trim() : null,
          address: raw.address ? String(raw.address).trim() : null,
          gstin: raw.gstin ? String(raw.gstin).trim().toUpperCase() : null,
          state: raw.state ? String(raw.state).trim() : null,
          opening_balance: toNumber_(raw.opening_balance),
          credit_limit: raw.credit_limit != null && raw.credit_limit !== '' ? toNumber_(raw.credit_limit) : null,
        };
        const existing = mobile
          ? db.prepare('SELECT id FROM customers WHERE lower(name) = lower(?) AND mobile = ?').get(name, mobile)
          : db.prepare('SELECT id FROM customers WHERE lower(name) = lower(?) AND mobile IS NULL').get(name);
        if (existing) {
          db.prepare(
            `UPDATE customers SET mobile=@mobile, email=@email, address=@address, gstin=@gstin, state=@state,
             opening_balance=@opening_balance, credit_limit=@credit_limit, sync_status=0 WHERE id=@id`
          ).run({ ...fields, id: existing.id });
          updated++;
        } else {
          db.prepare(
            `INSERT INTO customers (name, mobile, email, address, gstin, state, opening_balance, credit_limit)
             VALUES (@name, @mobile, @email, @address, @gstin, @state, @opening_balance, @credit_limit)`
          ).run(fields);
          added++;
        }
      });
    });
    tx();
    return { added, updated, skipped, errors };
  },
  purchaseHistory(id) {
    return db
      .prepare('SELECT * FROM invoices WHERE customer_id = ? ORDER BY invoice_date DESC, id DESC')
      .all(id);
  },
  // Used by the Credit Limit warning (Part G) before saving a new credit invoice.
  getOutstanding(id) {
    const customer = db.prepare('SELECT * FROM customers WHERE id = ?').get(id);
    if (!customer) return 0;
    const row = db
      .prepare(`SELECT COALESCE(SUM(total - amount_paid), 0) as s FROM invoices WHERE customer_id = ? AND status = 'active'`)
      .get(id);
    return +(row.s + customer.opening_balance).toFixed(2);
  },
  // One-shot, fire-and-forget notification (same shape as the purchase-receipt/stock-email
  // events in electron/sync.js) — asks Code.gs to send a payment reminder to this customer over
  // WhatsApp and/or email. Never blocks the UI on network state; offline just means the
  // notification silently doesn't go out this time (see pushWebhookEvent).
  sendCreditReminder(id) {
    const customer = db.prepare('SELECT * FROM customers WHERE id = ?').get(id);
    if (!customer) throw new Error('Customer not found');
    const comp = db.prepare('SELECT name, whatsapp_mode FROM company WHERE id = 1').get();
    const outstanding = customers.getOutstanding(id);
    pushWebhookEvent({
      type: 'credit_reminder',
      customer_name: customer.name,
      customer_mobile: customer.mobile,
      customer_email: customer.email,
      company_name: comp.name,
      outstanding,
      credit_limit: customer.credit_limit,
      whatsapp_mode: comp.whatsapp_mode,
    });
    return { ok: true, sent_to: { whatsapp: !!customer.mobile, email: !!customer.email } };
  },
};

// ---------- invoices ----------

const invoices = {
  list({ from, to, customerId, invoiceType, status } = {}) {
    let sql = `SELECT i.*, cu.name as customer_name FROM invoices i LEFT JOIN customers cu ON cu.id = i.customer_id WHERE 1=1`;
    const params = [];
    if (from) { sql += ' AND i.invoice_date >= ?'; params.push(from); }
    if (to) { sql += ' AND i.invoice_date <= ?'; params.push(to); }
    if (customerId) { sql += ' AND i.customer_id = ?'; params.push(customerId); }
    if (invoiceType) { sql += ' AND i.invoice_type = ?'; params.push(invoiceType); }
    if (status) { sql += ' AND i.status = ?'; params.push(status); }
    sql += ' ORDER BY i.id DESC';
    return db.prepare(sql).all(...params);
  },
  get(id) {
    const invoice = db.prepare('SELECT * FROM invoices WHERE id = ?').get(id);
    if (!invoice) return null;
    const items = db.prepare('SELECT * FROM invoice_items WHERE invoice_id = ?').all(id);
    const payments = db.prepare('SELECT * FROM payments WHERE invoice_id = ? ORDER BY payment_date').all(id);
    const customer = invoice.customer_id ? db.prepare('SELECT * FROM customers WHERE id = ?').get(invoice.customer_id) : null;
    return { ...invoice, items, payments, customer };
  },

  // items: [{ product_id, quantity, rate, discount }]
  create({ customer_id, user_id, invoice_type, payment_mode, notes, items, amount_paid, due_date }) {
    const comp = db.prepare('SELECT * FROM company WHERE id = 1').get();
    const customer = customer_id ? db.prepare('SELECT * FROM customers WHERE id = ?').get(customer_id) : null;
    // Default to same-state (CGST+SGST) unless we can positively confirm the customer is in a
    // different state — most dairy-shop customers are local, and unknown state shouldn't silently
    // produce the less-common, more-expensive-looking IGST split.
    const sameState = !(customer && comp.state && customer.state && customer.state !== comp.state);

    const tx = db.transaction(() => {
      let subtotal = 0, cgst = 0, sgst = 0, igst = 0;
      const preparedItems = [];

      for (const item of items) {
        const product = db.prepare('SELECT * FROM products WHERE id = ?').get(item.product_id);
        if (!product) throw new Error(`Product ${item.product_id} not found`);

        if (!comp.allow_negative_stock && product.current_stock - item.quantity < 0) {
          throw new Error(`Insufficient stock for ${product.name} (available: ${product.current_stock})`);
        }

        const rate = item.rate ?? product.sale_price;
        const discount = item.discount || 0;
        const taxable = rate * item.quantity - discount;
        let itemCgst = 0, itemSgst = 0, itemIgst = 0;
        const gstRate = invoice_type === 'gst' ? product.gst_rate : 0;

        if (invoice_type === 'gst' && gstRate > 0) {
          if (sameState) {
            itemCgst = +((taxable * gstRate) / 200).toFixed(2);
            itemSgst = +((taxable * gstRate) / 200).toFixed(2);
          } else {
            itemIgst = +((taxable * gstRate) / 100).toFixed(2);
          }
        }
        const itemTotal = +(taxable + itemCgst + itemSgst + itemIgst).toFixed(2);

        subtotal += taxable;
        cgst += itemCgst;
        sgst += itemSgst;
        igst += itemIgst;

        preparedItems.push({
          product, rate, discount, taxable, itemCgst, itemSgst, itemIgst, itemTotal, quantity: item.quantity,
        });
      }

      const rawTotal = subtotal + cgst + sgst + igst;
      const { rounded, roundOff } = roundToRupee(rawTotal);
      const invoiceNumber = nextInvoiceNumber(invoice_type === 'gst' ? 'gst' : 'nongst');
      const dueDate = due_date || suggestDueDate(payment_mode);
      const paymentStatus = amount_paid >= rounded ? 'paid' : amount_paid > 0 ? 'partial' : 'unpaid';

      const info = db
        .prepare(
          `INSERT INTO invoices (customer_id, user_id, invoice_number, invoice_type, due_date, subtotal, cgst, sgst, igst, round_off, total, payment_mode, payment_status, amount_paid, notes)
           VALUES (@customer_id, @user_id, @invoice_number, @invoice_type, @due_date, @subtotal, @cgst, @sgst, @igst, @round_off, @total, @payment_mode, @payment_status, @amount_paid, @notes)`
        )
        .run({
          customer_id: customer_id || null,
          user_id: user_id || null,
          invoice_number: invoiceNumber,
          invoice_type,
          due_date: dueDate,
          subtotal: +subtotal.toFixed(2),
          cgst: +cgst.toFixed(2),
          sgst: +sgst.toFixed(2),
          igst: +igst.toFixed(2),
          round_off: roundOff,
          total: rounded,
          payment_mode,
          payment_status: paymentStatus,
          amount_paid: amount_paid || 0,
          notes: notes || null,
        });

      const invoiceId = info.lastInsertRowid;

      for (const it of preparedItems) {
        db.prepare(
          `INSERT INTO invoice_items (invoice_id, product_id, product_name, hsn_code, quantity, rate, discount, gst_rate, taxable_amount, cgst, sgst, igst, total)
           VALUES (@invoice_id, @product_id, @product_name, @hsn_code, @quantity, @rate, @discount, @gst_rate, @taxable_amount, @cgst, @sgst, @igst, @total)`
        ).run({
          invoice_id: invoiceId,
          product_id: it.product.id,
          product_name: it.product.name,
          hsn_code: it.product.hsn_code,
          quantity: it.quantity,
          rate: it.rate,
          discount: it.discount,
          gst_rate: it.product.gst_rate,
          taxable_amount: +it.taxable.toFixed(2),
          cgst: it.itemCgst,
          sgst: it.itemSgst,
          igst: it.itemIgst,
          total: it.itemTotal,
        });
        db.prepare('UPDATE products SET current_stock = current_stock - ?, sync_status = 0 WHERE id = ?').run(it.quantity, it.product.id);
      }

      if (amount_paid > 0) {
        db.prepare('INSERT INTO payments (invoice_id, amount, payment_mode) VALUES (?, ?, ?)').run(
          invoiceId, amount_paid, payment_mode
        );
      }

      return invoices.get(invoiceId);
    });

    const invoice = tx();

    pushWebhookEvent({
      type: 'purchase',
      customer_name: invoice.customer ? invoice.customer.name : 'Walk-in Customer',
      customer_mobile: invoice.customer ? invoice.customer.mobile : null,
      invoice_number: invoice.invoice_number,
      total: invoice.total,
      round_off: invoice.round_off,
      items_summary: invoice.items.map((i) => `${i.product_name} x${i.quantity}`).join(', '),
      payment_mode: invoice.payment_mode,
      due_date: invoice.due_date,
      company_name: comp.name,
      whatsapp_mode: comp.whatsapp_mode,
    });

    return invoice;
  },

  // Cancel/Void: default safe path. Reverses stock, preserves invoice number, requires admin re-confirmation upstream (checked by caller/UI).
  cancel(id, { reason, cancelledBy }) {
    const tx = db.transaction(() => {
      const invoice = invoices.get(id);
      if (!invoice) throw new Error('Invoice not found');
      if (invoice.status === 'cancelled') throw new Error('Invoice already cancelled');

      for (const item of invoice.items) {
        db.prepare('UPDATE products SET current_stock = current_stock + ?, sync_status = 0 WHERE id = ?').run(item.quantity, item.product_id);
      }
      db.prepare(`UPDATE invoices SET status = 'cancelled', sync_status = 0 WHERE id = ?`).run(id);
      db.prepare(
        `INSERT INTO invoice_edit_log (invoice_id, action, edited_by, reason, old_total, new_total) VALUES (?, 'cancel', ?, ?, ?, 0)`
      ).run(id, cancelledBy, reason, invoice.total);

      return invoices.get(id);
    });
    const invoice = tx();
    pushWebhookEvent({ type: 'invoice_cancelled', invoice_number: invoice.invoice_number, reason, cancelled_by: cancelledBy });
    return invoice;
  },

  // Full edit — only reachable from UI when company.invoice_edit_locked = 0. Recomputes stock by delta and logs.
  update(id, { items, editedBy, payment_mode, notes }) {
    const tx = db.transaction(() => {
      const existing = invoices.get(id);
      if (!existing) throw new Error('Invoice not found');
      const comp = db.prepare('SELECT * FROM company WHERE id = 1').get();
      if (comp.invoice_edit_locked) throw new Error('Invoice editing is locked. Use Cancel/Void, or ask Admin to unlock editing in Settings.');

      // reverse old stock impact
      for (const item of existing.items) {
        db.prepare('UPDATE products SET current_stock = current_stock + ?, sync_status = 0 WHERE id = ?').run(item.quantity, item.product_id);
      }
      db.prepare('DELETE FROM invoice_items WHERE invoice_id = ?').run(id);

      const customer = existing.customer_id ? db.prepare('SELECT * FROM customers WHERE id = ?').get(existing.customer_id) : null;
      const sameState = !(customer && comp.state && customer.state && customer.state !== comp.state);

      let subtotal = 0, cgst = 0, sgst = 0, igst = 0;
      for (const item of items) {
        const product = db.prepare('SELECT * FROM products WHERE id = ?').get(item.product_id);
        if (!comp.allow_negative_stock && product.current_stock - item.quantity < 0) {
          throw new Error(`Insufficient stock for ${product.name}`);
        }
        const rate = item.rate ?? product.sale_price;
        const discount = item.discount || 0;
        const taxable = rate * item.quantity - discount;
        let itemCgst = 0, itemSgst = 0, itemIgst = 0;
        const gstRate = existing.invoice_type === 'gst' ? product.gst_rate : 0;
        if (existing.invoice_type === 'gst' && gstRate > 0) {
          if (sameState) {
            itemCgst = +((taxable * gstRate) / 200).toFixed(2);
            itemSgst = +((taxable * gstRate) / 200).toFixed(2);
          } else {
            itemIgst = +((taxable * gstRate) / 100).toFixed(2);
          }
        }
        const itemTotal = +(taxable + itemCgst + itemSgst + itemIgst).toFixed(2);
        subtotal += taxable; cgst += itemCgst; sgst += itemSgst; igst += itemIgst;

        db.prepare(
          `INSERT INTO invoice_items (invoice_id, product_id, product_name, hsn_code, quantity, rate, discount, gst_rate, taxable_amount, cgst, sgst, igst, total)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(id, product.id, product.name, product.hsn_code, item.quantity, rate, discount, gstRate, +taxable.toFixed(2), itemCgst, itemSgst, itemIgst, itemTotal);

        db.prepare('UPDATE products SET current_stock = current_stock - ?, sync_status = 0 WHERE id = ?').run(item.quantity, product.id);
      }

      const rawTotal = subtotal + cgst + sgst + igst;
      const { rounded, roundOff } = roundToRupee(rawTotal);

      db.prepare(
        `UPDATE invoices SET subtotal=?, cgst=?, sgst=?, igst=?, round_off=?, total=?, payment_mode=COALESCE(?, payment_mode), notes=COALESCE(?, notes), sync_status=0 WHERE id = ?`
      ).run(+subtotal.toFixed(2), +cgst.toFixed(2), +sgst.toFixed(2), +igst.toFixed(2), roundOff, rounded, payment_mode || null, notes || null, id);

      db.prepare(
        `INSERT INTO invoice_edit_log (invoice_id, action, edited_by, old_total, new_total) VALUES (?, 'edit', ?, ?, ?)`
      ).run(id, editedBy, existing.total, rounded);

      return invoices.get(id);
    });
    return tx();
  },

  addPayment(id, { amount, payment_mode, notes }) {
    const tx = db.transaction(() => {
      db.prepare('INSERT INTO payments (invoice_id, amount, payment_mode, notes) VALUES (?, ?, ?, ?)').run(id, amount, payment_mode || 'cash', notes || null);
      const invoice = db.prepare('SELECT * FROM invoices WHERE id = ?').get(id);
      const totalPaid = db.prepare('SELECT COALESCE(SUM(amount),0) as s FROM payments WHERE invoice_id = ?').get(id).s;
      const paymentStatus = totalPaid >= invoice.total ? 'paid' : totalPaid > 0 ? 'partial' : 'unpaid';
      db.prepare('UPDATE invoices SET amount_paid = ?, payment_status = ?, sync_status = 0 WHERE id = ?').run(totalPaid, paymentStatus, id);
      return invoices.get(id);
    });
    return tx();
  },
};

// ---------- stock adjustments ----------

const stock = {
  adjust({ product_id, quantity, reason, adjusted_by }) {
    const tx = db.transaction(() => {
      const product = db.prepare('SELECT * FROM products WHERE id = ?').get(product_id);
      if (!product) throw new Error('Product not found');
      if (product.current_stock + quantity < 0) throw new Error('Adjustment would result in negative stock');
      db.prepare('UPDATE products SET current_stock = current_stock + ?, sync_status = 0 WHERE id = ?').run(quantity, product_id);
      const info = db
        .prepare('INSERT INTO stock_adjustments (product_id, quantity, reason, adjusted_by) VALUES (?, ?, ?, ?)')
        .run(product_id, quantity, reason || null, adjusted_by || null);
      const updated = db.prepare('SELECT * FROM products WHERE id = ?').get(product_id);
      return { adjustment: db.prepare('SELECT * FROM stock_adjustments WHERE id = ?').get(info.lastInsertRowid), product: updated };
    });
    const result = tx();
    if (result.adjustment.quantity > 0) {
      const comp = db.prepare('SELECT email FROM company WHERE id = 1').get();
      pushWebhookEvent({
        type: 'stock_added',
        product_name: result.product.name,
        quantity_added: result.adjustment.quantity,
        new_stock_level: result.product.current_stock,
        adjusted_by: result.adjustment.adjusted_by,
        owner_email: comp.email,
      });
    }
    return result;
  },
  history(productId) {
    return db.prepare('SELECT * FROM stock_adjustments WHERE product_id = ? ORDER BY created_at DESC').all(productId);
  },
};

module.exports = { auth, company, cloud, categories, products, customers, invoices, stock, roundToRupee };
