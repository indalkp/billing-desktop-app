// Google Apps Script — shared backend for ALL client installs of the GST Billing App.
// Deploy as a Web App: Execute as "Me", Access "Anyone with the link". Deploy this ONCE, ever —
// every client's desktop app talks to this same /exec URL (baked into the app build).
// Paste the deployed /exec URL into `DEFAULT_WEBHOOK_URL` in electron/database.js before building.

// REGISTRY_SHEET_ID doubles as two things: (1) the master "clients" registry (client_id -> their
// own sheet), and (2) a fallback sheet for any event that arrives with no client_id at all
// (legacy installs, or the demo build, which intentionally never registers a real client).
const REGISTRY_SHEET_ID = '1VfRDuRhHAWDGw5Prarpa0tXZoqRQXhtPy0GX1Gh50ek'; // "Billing App Log Data"
const DRIVE_ROOT_FOLDER_NAME = 'GST Billing App';
const DRIVE_CLIENTS_FOLDER_NAME = 'Clients';
const OWNER_EMAIL_FALLBACK = ''; // used only if a stock_added event omits owner_email
const KEY_NOTIFY_EMAIL = 'indalpatel@gmail.com'; // every generated registration key is emailed here, never to the customer directly

// WhatsApp provider config — set whichever provider clients use in Settings → Sync.
const WHATSAPP_BRIDGE_URL = 'PASTE_SELF_HOSTED_BRIDGE_URL_HERE'; // e.g. https://your-bridge.example.com/send
const META_CLOUD_API_URL = ''; // e.g. https://graph.facebook.com/v20.0/<PHONE_NUMBER_ID>/messages
const META_CLOUD_API_TOKEN = '';

// Every syncable table + the exact column order written to its sheet tab. Keep this in sync with
// the SQLite schema in electron/database.js — these are the headers `setupSheets()` creates and
// `appendToSheet_`'s dedup logic matches against.
const REQUIRED_SHEETS = {
  invoices: ['id', 'customer_id', 'user_id', 'invoice_number', 'invoice_type', 'invoice_date', 'due_date', 'subtotal', 'discount', 'cgst', 'sgst', 'igst', 'round_off', 'total', 'payment_mode', 'payment_status', 'amount_paid', 'status', 'notes', 'whatsapp_sent', 'created_at'],
  invoice_items: ['id', 'invoice_id', 'product_id', 'product_name', 'hsn_code', 'quantity', 'rate', 'discount', 'gst_rate', 'taxable_amount', 'cgst', 'sgst', 'igst', 'total'],
  products: ['id', 'category_id', 'name', 'hsn_code', 'unit', 'sale_price', 'purchase_price', 'gst_rate', 'current_stock', 'min_stock_level', 'is_active'],
  categories: ['id', 'name', 'description'],
  customers: ['id', 'name', 'mobile', 'email', 'address', 'gstin', 'state', 'opening_balance', 'credit_limit'],
  payments: ['id', 'invoice_id', 'amount', 'payment_mode', 'payment_date', 'notes'],
  stock_adjustments: ['id', 'product_id', 'quantity', 'reason', 'adjusted_by', 'created_at'],
};

function doPost(e) {
  // doPost only ever receives a real event object when an actual HTTP POST hits the deployed
  // /exec URL. Clicking "Run" on doPost directly in the editor calls it with no arguments at
  // all (e is undefined) — that's not a deployment problem, just not how this function is meant
  // to be tested. Guard against it (and any malformed/bodyless request) instead of throwing.
  if (!e || !e.postData || !e.postData.contents) {
    return jsonOut_({ ok: false, error: 'No POST body received. To test this manually, run testDoPost() instead of doPost().' });
  }

  // Safety net: any unexpected failure anywhere below (malformed payload, a quota limit, a typo
  // in a future edit) gets logged to the "errors" tab instead of silently vanishing — so a
  // problem is always visible and diagnosable, never invisible. See logError_.
  let payload;
  try {
    payload = JSON.parse(e.postData.contents);

    if (payload.type === 'register_client') {
      return jsonOut_(registerClient_(payload));
    }

    if (payload.type === 'request_key') {
      return jsonOut_(requestKey_(payload));
    }

    if (payload.type === 'update_mobile_credentials') {
      return jsonOut_(updateMobileCredentials_(payload));
    }

    const sheetId = resolveClientSheetId_(payload.client_id);

    switch (payload.type) {
      case 'purchase':
        sendWhatsAppReceipt_(payload);
        break;
      case 'stock_added':
        sendStockEmail_(payload);
        break;
      case 'credit_reminder':
        sendCreditReminder_(payload);
        break;
      case 'sync':
        appendToSheet_(sheetId, payload.table, payload.records);
        break;
      case 'invoice_cancelled':
        markCancelledInSheet_(sheetId, payload);
        break;
    }

    return jsonOut_({ ok: true });
  } catch (err) {
    logError_('doPost', payload ? payload.type : 'unparseable', err);
    return jsonOut_({ ok: false, error: err.message });
  }
}

// Every failure lands here instead of disappearing — one row per error, newest at the bottom, so
// opening the "errors" tab always tells you exactly what went wrong and when.
function logError_(context, eventType, err) {
  try {
    const ss = SpreadsheetApp.openById(REGISTRY_SHEET_ID);
    let sheet = ss.getSheetByName('errors');
    if (!sheet) {
      sheet = ss.insertSheet('errors');
      sheet.getRange(1, 1, 1, 4).setValues([['timestamp', 'context', 'event_type', 'message']]);
      sheet.setFrozenRows(1);
    }
    sheet.appendRow([new Date().toISOString(), context, eventType || '', String(err && err.message ? err.message : err)]);
  } catch (loggingFailed) {
    // if even error-logging fails (e.g. registry sheet itself unreachable), there's nothing
    // further to do — the original error is still returned to the caller either way
  }
}

function jsonOut_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

// Mobile dashboard. `?api=1` returns JSON (used by the installable PWA in mobile-pwa/); no
// params returns the plain read-only HTML view. Both are read-only — neither ever accepts
// writes, so there's no sync-conflict scenario to handle. Preferred: `?username=...&password=...`
// (what a normal person actually types in) — falls back to `?client_id=...` for anything still
// using the old raw-ID link. Omit both to see the shared/legacy sheet (single-client or demo installs).
function doGet(e) {
  const isApi = e && e.parameter && e.parameter.api === '1';
  try {
    const params = (e && e.parameter) || {};
    let sheetId;
    if (params.username && params.password) {
      const auth = resolveClientSheetIdByCredentials_(params.username, params.password);
      if (!auth.ok) {
        if (isApi) return jsonOut_({ ok: false, error: auth.error });
        throw new Error(auth.error);
      }
      sheetId = auth.sheetId;
    } else {
      sheetId = resolveClientSheetId_(params.client_id);
    }
    // The full-parity web dashboard requests a specific view (?view=dashboard/invoices/report_*/
    // customers/products) — each one reads the same per-client sheet and mirrors the exact
    // aggregation logic electron/reports.js and electron/queries.js already use locally, just
    // reimplemented over flat sheet rows instead of SQL. All strictly read-only.
    if (params.view) {
      return jsonOut_(handleView_(params.view, sheetId, params));
    }

    const ss = SpreadsheetApp.openById(sheetId);
    const invoicesSheet = ss.getSheetByName('invoices');
    const productsSheet = ss.getSheetByName('products');

    const todaysSales = sumTodaysSales_(invoicesSheet);
    const lowStockCount = countLowStock_(productsSheet);
    const recentInvoices = recentInvoices_(invoicesSheet);

    if (isApi) {
      return jsonOut_({ ok: true, todaysSales, lowStockCount, recentInvoices });
    }

    const html = HtmlService.createTemplateFromFile('Index');
    html.todaysSales = todaysSales;
    html.lowStockCount = lowStockCount;
    return html.evaluate().setTitle('Billing Dashboard (Read-only)');
  } catch (err) {
    logError_('doGet', isApi ? 'api' : 'html', err);
    if (isApi) return jsonOut_({ ok: false, error: err.message });
    throw err; // HtmlService has no JSON error path — let Apps Script show its default error page
  }
}

// ---------- Multi-tenant client registry ----------

// Columns 6-8 (mobile_username/mobile_password_hash/mobile_password_salt) were added after this
// sheet already existed in production — existing rows just have those cells blank until a
// customer sets mobile credentials (see updateMobileCredentials_), no migration needed.
function getRegistrySheet_() {
  const ss = SpreadsheetApp.openById(REGISTRY_SHEET_ID);
  let sheet = ss.getSheetByName('clients');
  if (!sheet) {
    sheet = ss.insertSheet('clients');
    sheet.getRange(1, 1, 1, 8).setValues([['client_id', 'business_name', 'sheet_id', 'sheet_url', 'created_at', 'mobile_username', 'mobile_password_hash', 'mobile_password_salt']]);
    sheet.setFrozenRows(1);
  }
  return sheet;
}

// No client_id (legacy install, or the demo build which never registers) -> the shared sheet.
// An unrecognised client_id fails safe to the shared sheet too, rather than erroring the sync.
function resolveClientSheetId_(clientId) {
  if (!clientId) return REGISTRY_SHEET_ID;
  const sheet = getRegistrySheet_();
  const data = sheet.getDataRange().getValues();
  for (let i = 1; i < data.length; i++) {
    if (data[i][0] === clientId) return data[i][2];
  }
  return REGISTRY_SHEET_ID;
}

// Salted SHA-256, computed the same way electron/queries.js's cloud.setMobileCredentials()
// does — Apps Script has no bcrypt, so this is the strongest scheme both sides can independently
// compute and match. Returns a lowercase hex string, same encoding as the Node side.
function sha256Hex_(text) {
  const bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, text, Utilities.Charset.UTF_8);
  return bytes.map((b) => ('0' + (b & 0xff).toString(16)).slice(-2)).join('');
}

function resolveClientSheetIdByCredentials_(username, password) {
  const sheet = getRegistrySheet_();
  const data = sheet.getDataRange().getValues();
  for (let i = 1; i < data.length; i++) {
    if (data[i][5] === username) {
      const storedHash = data[i][6];
      const salt = data[i][7];
      if (!storedHash || !salt) return { ok: false, error: 'Mobile sign-in has not been set up for this account yet.' };
      if (sha256Hex_(salt + password) === storedHash) return { ok: true, sheetId: data[i][2] };
      return { ok: false, error: 'Incorrect username or password.' };
    }
  }
  return { ok: false, error: 'Incorrect username or password.' };
}

// Fired whenever the desktop app sets/changes its Mobile Dashboard Password (see
// electron/queries.js's cloud.setMobileCredentials()) — independent of the once-only
// register_client handshake, since credentials can be set/changed any time after activation.
function updateMobileCredentials_(payload) {
  const clientId = payload.client_id;
  if (!clientId) return { ok: false, error: 'client_id is required' };
  const sheet = getRegistrySheet_();
  const data = sheet.getDataRange().getValues();
  for (let i = 1; i < data.length; i++) {
    if (data[i][0] === clientId) {
      sheet.getRange(i + 1, 6, 1, 3).setValues([[payload.mobile_username || '', payload.mobile_password_hash || '', payload.mobile_password_salt || '']]);
      return { ok: true };
    }
  }
  return { ok: false, error: 'This install is not registered yet — activate Cloud Backup first.' };
}

// ---------- Registration Key system (Cloud Backup activation gate) ----------

function getLicenseKeysSheet_() {
  const ss = SpreadsheetApp.openById(REGISTRY_SHEET_ID);
  let sheet = ss.getSheetByName('license_keys');
  if (!sheet) {
    sheet = ss.insertSheet('license_keys');
    sheet.getRange(1, 1, 1, 6).setValues([['key', 'business_name', 'issued_at', 'activated_at', 'activated_client_id', 'status']]);
    sheet.setFrozenRows(1);
  }
  return sheet;
}

// Sheet menu, added automatically whenever you open the spreadsheet in a browser — this is the
// one manual step in the whole licensing flow: you decide who gets a key, click the menu, and a
// key gets generated and emailed to you (never straight to the customer) so you stay in control
// of who actually receives it.
function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('Billing App Admin')
    .addItem('Generate & Email New Key', 'generateAndEmailKey_')
    .addToUi();
}

function generateAndEmailKey_() {
  const ui = SpreadsheetApp.getUi();
  const response = ui.prompt('Generate Registration Key', 'Business name this key is for:', ui.ButtonSet.OK_CANCEL);
  if (response.getSelectedButton() !== ui.Button.OK) return;
  const businessName = response.getResponseText().trim() || 'Unnamed Business';

  const key = generateKey_();
  const sheet = getLicenseKeysSheet_();
  sheet.appendRow([key, businessName, new Date().toISOString(), '', '', 'active']);

  GmailApp.sendEmail(
    KEY_NOTIFY_EMAIL,
    `New Registration Key generated — ${businessName}`,
    `Business: ${businessName}\nKey: ${key}\n\nForward this key to the customer yourself once you're ready — it hasn't been sent to anyone else.`
  );

  ui.alert(`Key generated and emailed to ${KEY_NOTIFY_EMAIL}:\n\n${key}`);
}

function generateKey_() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O/1/I — avoids ambiguity when typed by hand
  const groups = [];
  for (let g = 0; g < 4; g++) {
    let group = '';
    for (let c = 0; c < 4; c++) group += chars.charAt(Math.floor(Math.random() * chars.length));
    groups.push(group);
  }
  return groups.join('-');
}

// Validates a product_key against license_keys: must exist, be 'active', and not already
// activated by a DIFFERENT client_id (the same client_id retrying is fine — idempotent, same
// shape as the rest of this file's retry-safety). Marks the key 'used' on first successful claim.
function validateAndClaimKey_(key, clientId) {
  if (!key) return { ok: false, error: 'A Registration Key is required to activate Cloud Backup.' };
  const sheet = getLicenseKeysSheet_();
  const data = sheet.getDataRange().getValues();
  for (let i = 1; i < data.length; i++) {
    if (data[i][0] === key) {
      const status = data[i][5];
      const activatedClientId = data[i][4];
      if (status === 'used' && activatedClientId !== clientId) {
        return { ok: false, error: 'This Registration Key has already been used by a different install.' };
      }
      if (status !== 'active' && status !== 'used') {
        return { ok: false, error: 'This Registration Key is not active.' };
      }
      if (status === 'active') {
        sheet.getRange(i + 1, 4, 1, 3).setValues([[new Date().toISOString(), clientId, 'used']]);
      }
      return { ok: true };
    }
  }
  return { ok: false, error: 'Registration Key not found. Double-check it and try again.' };
}

// A customer clicking "Request a Registration Key" in their own app before they've ever
// activated Cloud Backup. Generates a real key immediately (same as the Sheet menu does) and
// emails you the requestor's details AND the key together in one simple message — you just
// glance at it, confirm this is a legitimate customer, and forward/share the key yourself. No
// separate manual "go generate one" step needed for this path (the Sheet menu still exists for
// proactively issuing a key to someone who hasn't used this button). Reachable even for installs
// with no client_id/webhook configured yet, since the desktop app posts this straight to the
// shared DEFAULT_WEBHOOK_URL rather than a per-company one.
function requestKey_(payload) {
  const businessName = payload.business_name || 'Unnamed Business';
  const contactMobile = payload.contact_mobile ? `\nMobile: ${payload.contact_mobile}` : '';
  const contactEmail = payload.contact_email ? `\nEmail: ${payload.contact_email}` : '';

  const key = generateKey_();
  const sheet = getLicenseKeysSheet_();
  sheet.appendRow([key, businessName, new Date().toISOString(), '', '', 'active']);

  GmailApp.sendEmail(
    KEY_NOTIFY_EMAIL,
    `Registration Key requested — ${businessName}`,
    `A customer requested a Registration Key from inside the app.\n\nBusiness: ${businessName}${contactMobile}${contactEmail}\n\nRegistration Key: ${key}\n\nOnce you've confirmed this is the right person, forward this key to them yourself.`
  );
  return { ok: true };
}

function getOrCreateDriveFolder_(name, parent) {
  const root = parent || DriveApp.getRootFolder();
  const it = root.getFoldersByName(name);
  return it.hasNext() ? it.next() : root.createFolder(name);
}

// Called once per client, the moment they create their account in the desktop app's first-run
// screen. Idempotent — if this client_id is already registered (e.g. a retried offline queue
// entry), returns the existing sheet instead of creating a second one.
function registerClient_(payload) {
  const clientId = payload.client_id;
  const businessName = payload.business_name || 'Unnamed Business';
  if (!clientId) return { ok: false, error: 'client_id is required' };

  const registry = getRegistrySheet_();
  const data = registry.getDataRange().getValues();
  for (let i = 1; i < data.length; i++) {
    if (data[i][0] === clientId) {
      return { ok: true, sheet_id: data[i][2], sheet_url: data[i][3], already_existed: true };
    }
  }

  // Not yet registered — this is a real activation attempt, so it must carry a valid,
  // not-already-claimed-by-someone-else Registration Key before a Sheet gets created.
  // Exception: the one static Demo Showcase fixture (see PREVIEW_CLIENT_ID in database.js) isn't
  // a real customer — it's seeded once by the developer, never through the desktop app's normal
  // activation flow, so it doesn't consume a real key.
  if (clientId !== 'DEMO-SHOWCASE') {
    const keyResult = validateAndClaimKey_(payload.product_key, clientId);
    if (!keyResult.ok) return keyResult;
  }

  const rootFolder = getOrCreateDriveFolder_(DRIVE_ROOT_FOLDER_NAME);
  const clientsFolder = getOrCreateDriveFolder_(DRIVE_CLIENTS_FOLDER_NAME, rootFolder);

  const newSs = SpreadsheetApp.create(`${businessName} - Billing Data`);
  DriveApp.getFileById(newSs.getId()).moveTo(clientsFolder);
  setupSheetsOn_(newSs);

  registry.appendRow([clientId, businessName, newSs.getId(), newSs.getUrl(), new Date().toISOString()]);

  // Keep the registry itself tidy in the same root folder (cheap no-op once already moved).
  const registryFile = DriveApp.getFileById(REGISTRY_SHEET_ID);
  const parents = registryFile.getParents();
  if (!parents.hasNext() || parents.next().getId() !== rootFolder.getId()) {
    registryFile.moveTo(rootFolder);
  }

  return { ok: true, sheet_id: newSs.getId(), sheet_url: newSs.getUrl() };
}

// ---------- Sheet setup (tabs + headers) ----------

function setupSheetsOn_(ss) {
  Object.keys(REQUIRED_SHEETS).forEach((tableName) => {
    let sheet = ss.getSheetByName(tableName);
    if (!sheet) sheet = ss.insertSheet(tableName);
    const headers = REQUIRED_SHEETS[tableName];
    const firstRow = sheet.getRange(1, 1, 1, headers.length).getValues()[0];
    const hasHeader = firstRow.join('') !== '';
    if (!hasHeader) {
      sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
      sheet.setFrozenRows(1);
    }
  });
}

// Run once from the Apps Script editor (select this function, click Run) to prepare the
// shared/legacy sheet with every tab + header row before any real data syncs in. Safe to re-run —
// it only adds missing tabs/headers, never touches existing rows.
function setupSheets() {
  setupSheetsOn_(SpreadsheetApp.openById(REGISTRY_SHEET_ID));
  Logger.log('Sheets are set up on the shared/legacy spreadsheet: ' + SpreadsheetApp.openById(REGISTRY_SHEET_ID).getUrl());
}

// ---------- WhatsApp / Email side-effects (best-effort, not retried — see electron/syncEngine.js
// for why: these are one-shot notifications, not data, so retrying a stale one later would be wrong) ----------

function sendWhatsAppReceipt_(payload) {
  const message =
    `🧾 ${payload.company_name} — Invoice ${payload.invoice_number}\n` +
    `Items: ${payload.items_summary}\n` +
    `Total: ₹${payload.total}\n` +
    `Payment: ${payload.payment_mode}\n` +
    `Thank you for your purchase!`;

  if (!payload.customer_mobile) return; // walk-in customer, nothing to send

  if (payload.whatsapp_mode === 'cloud_api' && META_CLOUD_API_URL) {
    UrlFetchApp.fetch(META_CLOUD_API_URL, {
      method: 'post',
      contentType: 'application/json',
      headers: { Authorization: `Bearer ${META_CLOUD_API_TOKEN}` },
      payload: JSON.stringify({
        messaging_product: 'whatsapp',
        to: `91${payload.customer_mobile}`,
        type: 'text',
        text: { body: message },
      }),
      muteHttpExceptions: true,
    });
  } else if (WHATSAPP_BRIDGE_URL) {
    UrlFetchApp.fetch(WHATSAPP_BRIDGE_URL, {
      method: 'post',
      contentType: 'application/json',
      payload: JSON.stringify({ to: payload.customer_mobile, message }),
      muteHttpExceptions: true,
    });
  }
}

// Payment reminder for a customer over their credit limit — sent over whichever channels are
// reachable (WhatsApp if they have a mobile number, email if they have an email address). Both
// are best-effort, same as sendWhatsAppReceipt_/sendStockEmail_ above: a missing/failed channel
// just means that one channel doesn't fire, never an error back to the desktop app.
function sendCreditReminder_(payload) {
  const message =
    `Hi ${payload.customer_name}, this is a reminder from ${payload.company_name} — your outstanding balance is ` +
    `₹${payload.outstanding}, which is over your credit limit of ₹${payload.credit_limit}. ` +
    `Please arrange payment at your earliest convenience. Thank you!`;

  if (payload.customer_mobile) {
    if (payload.whatsapp_mode === 'cloud_api' && META_CLOUD_API_URL) {
      UrlFetchApp.fetch(META_CLOUD_API_URL, {
        method: 'post',
        contentType: 'application/json',
        headers: { Authorization: `Bearer ${META_CLOUD_API_TOKEN}` },
        payload: JSON.stringify({
          messaging_product: 'whatsapp',
          to: `91${payload.customer_mobile}`,
          type: 'text',
          text: { body: message },
        }),
        muteHttpExceptions: true,
      });
    } else if (WHATSAPP_BRIDGE_URL) {
      UrlFetchApp.fetch(WHATSAPP_BRIDGE_URL, {
        method: 'post',
        contentType: 'application/json',
        payload: JSON.stringify({ to: payload.customer_mobile, message }),
        muteHttpExceptions: true,
      });
    }
  }

  if (payload.customer_email) {
    GmailApp.sendEmail(payload.customer_email, `Payment Reminder — ${payload.company_name}`, message);
  }
}

function sendStockEmail_(payload) {
  const to = payload.owner_email || OWNER_EMAIL_FALLBACK;
  if (!to) return;
  GmailApp.sendEmail(
    to,
    `📦 Stock Added: ${payload.product_name} (+${payload.quantity_added})`,
    `${payload.quantity_added} units of ${payload.product_name} added by ${payload.adjusted_by}. New stock level: ${payload.new_stock_level}.`
  );
}

// ---------- Sheet data writes (idempotent — safe to retry without creating duplicates) ----------

function appendToSheet_(sheetId, table, records) {
  const ss = SpreadsheetApp.openById(sheetId);
  let sheet = ss.getSheetByName(table);
  if (!sheet) sheet = ss.insertSheet(table);
  if (!records || records.length === 0) return;

  const headers = REQUIRED_SHEETS[table] || Object.keys(records[0]);
  if (sheet.getLastRow() === 0) {
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    sheet.setFrozenRows(1);
  }

  const existingData = sheet.getDataRange().getValues();
  const existingHeader = existingData[0] || headers;
  const idCol = existingHeader.indexOf('id');

  records.forEach((r) => {
    const row = headers.map((h) => (r[h] !== undefined && r[h] !== null ? r[h] : ''));

    // Idempotent by `id`: a retried send (e.g. after a dropped connection) updates the existing
    // row in place instead of appending a duplicate.
    let matchedRowIndex = -1;
    if (idCol !== -1 && r.id !== undefined) {
      for (let i = 1; i < existingData.length; i++) {
        if (String(existingData[i][idCol]) === String(r.id)) {
          matchedRowIndex = i;
          break;
        }
      }
    }

    if (matchedRowIndex !== -1) {
      sheet.getRange(matchedRowIndex + 1, 1, 1, row.length).setValues([row]);
      existingData[matchedRowIndex] = row;
    } else {
      sheet.appendRow(row);
      existingData.push(row);
    }
  });
}

function markCancelledInSheet_(sheetId, payload) {
  const ss = SpreadsheetApp.openById(sheetId);
  const sheet = ss.getSheetByName('invoices');
  if (!sheet) return;
  const data = sheet.getDataRange().getValues();
  const headerRow = data[0];
  const numberCol = headerRow.indexOf('invoice_number');
  const statusCol = headerRow.indexOf('status');
  if (numberCol === -1 || statusCol === -1) return;
  for (let i = 1; i < data.length; i++) {
    if (data[i][numberCol] === payload.invoice_number) {
      sheet.getRange(i + 1, statusCol + 1).setValue('cancelled');
      break;
    }
  }
}

function sumTodaysSales_(sheet) {
  if (!sheet) return 0;
  const data = sheet.getDataRange().getValues();
  const header = data[0];
  const dateCol = header.indexOf('invoice_date');
  const totalCol = header.indexOf('total');
  const statusCol = header.indexOf('status');
  const today = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd');
  let sum = 0;
  for (let i = 1; i < data.length; i++) {
    if (data[i][dateCol] === today && (statusCol === -1 || data[i][statusCol] !== 'cancelled')) {
      sum += Number(data[i][totalCol]) || 0;
    }
  }
  return sum;
}

function countLowStock_(sheet) {
  if (!sheet) return 0;
  const data = sheet.getDataRange().getValues();
  const header = data[0];
  const stockCol = header.indexOf('current_stock');
  const minCol = header.indexOf('min_stock_level');
  let count = 0;
  for (let i = 1; i < data.length; i++) {
    if (Number(data[i][stockCol]) < Number(data[i][minCol])) count++;
  }
  return count;
}

function recentInvoices_(sheet) {
  if (!sheet) return [];
  const data = sheet.getDataRange().getValues();
  const header = data[0];
  const numberCol = header.indexOf('invoice_number');
  const totalCol = header.indexOf('total');
  const dateCol = header.indexOf('invoice_date');
  const statusCol = header.indexOf('status');
  const rows = data.slice(1).filter((r) => statusCol === -1 || r[statusCol] !== 'cancelled');
  return rows.slice(-5).reverse().map((r) => ({
    invoice_number: r[numberCol],
    total: r[totalCol],
    invoice_date: r[dateCol],
  }));
}

// ---------- Full-parity web dashboard views (read-only, mirrors electron/reports.js + queries.js) ----------

// Generic "read a whole sheet as an array of header-keyed objects" — every view below builds on
// this instead of re-parsing header/column-index lookups by hand each time.
function sheetAsObjects_(ss, tableName) {
  const sheet = ss.getSheetByName(tableName);
  if (!sheet) return [];
  const data = sheet.getDataRange().getValues();
  if (data.length < 2) return [];
  const header = data[0];
  return data.slice(1).map((row) => {
    const obj = {};
    header.forEach((h, i) => { obj[h] = row[i]; });
    return obj;
  });
}

function inDateRange_(dateVal, from, to) {
  const d = Utilities.formatDate(new Date(dateVal), Session.getScriptTimeZone(), 'yyyy-MM-dd');
  if (from && d < from) return false;
  if (to && d > to) return false;
  return true;
}

// Short-lived response cache (CacheService, ~50s TTL) keyed by view+sheet+params — a year of
// data means these reads/aggregations aren't free, and the dashboard/reports get hit repeatedly
// in quick succession (page navigation, filter tweaks, multiple people on the same account), so
// caching the computed JSON avoids redoing the same work over and over. Never caches longer than
// the sync interval itself (60s), so it can't meaningfully lag behind fresh desktop data.
const VIEW_CACHE_SECONDS = 50;

function handleView_(view, sheetId, params) {
  const cache = CacheService.getScriptCache();
  const cacheKey = `view:${sheetId}:${view}:${params.from || ''}:${params.to || ''}:${params.customerId || ''}:${params.invoiceType || ''}:${params.status || ''}`;
  const cached = cache.get(cacheKey);
  if (cached) return JSON.parse(cached);

  const result = computeView_(view, sheetId, params);
  try {
    cache.put(cacheKey, JSON.stringify(result), VIEW_CACHE_SECONDS);
  } catch (e) {
    // Individual cache values are capped at 100KB — a very large invoice list can exceed that.
    // Not caching it just means that one request recomputes next time; never a correctness issue.
  }
  return result;
}

function computeView_(view, sheetId, params) {
  const ss = SpreadsheetApp.openById(sheetId);
  const from = params.from || '';
  const to = params.to || '';

  switch (view) {
    case 'dashboard': {
      const invoicesSheet = ss.getSheetByName('invoices');
      const productsSheet = ss.getSheetByName('products');
      return {
        ok: true,
        todaysSales: sumTodaysSales_(invoicesSheet),
        lowStockCount: countLowStock_(productsSheet),
        recentInvoices: recentInvoices_(invoicesSheet),
      };
    }

    case 'invoices': {
      let rows = sheetAsObjects_(ss, 'invoices');
      const customers = sheetAsObjects_(ss, 'customers');
      const customerById = {};
      customers.forEach((c) => { customerById[c.id] = c.name; });
      if (from || to) rows = rows.filter((r) => inDateRange_(r.invoice_date, from, to));
      if (params.customerId) rows = rows.filter((r) => String(r.customer_id) === String(params.customerId));
      if (params.invoiceType) rows = rows.filter((r) => r.invoice_type === params.invoiceType);
      if (params.status) rows = rows.filter((r) => r.status === params.status);
      rows = rows.map((r) => ({ ...r, customer_name: customerById[r.customer_id] || null })).sort((a, b) => b.id - a.id);

      // Page-wise loading — the reliable way to handle a genuinely large invoice history (a
      // year+ of daily billing) without ever shipping thousands of rows to the browser in one
      // response, regardless of how wide a date range someone picks.
      const total = rows.length;
      const pageSize = Math.min(Math.max(parseInt(params.pageSize, 10) || 50, 1), 200);
      const page = Math.max(parseInt(params.page, 10) || 1, 1);
      const start = (page - 1) * pageSize;
      const pageRows = rows.slice(start, start + pageSize);
      return { ok: true, rows: pageRows, total, page, pageSize, totalPages: Math.max(Math.ceil(total / pageSize), 1) };
    }

    case 'report_sales': {
      let rows = sheetAsObjects_(ss, 'invoices').filter((r) => r.status === 'active');
      if (from || to) rows = rows.filter((r) => inDateRange_(r.invoice_date, from, to));
      const byDate = {};
      rows.forEach((r) => {
        const d = Utilities.formatDate(new Date(r.invoice_date), Session.getScriptTimeZone(), 'yyyy-MM-dd');
        if (!byDate[d]) byDate[d] = { invoice_date: d, invoice_count: 0, total_sales: 0, total_gst: 0 };
        byDate[d].invoice_count += 1;
        byDate[d].total_sales += Number(r.total) || 0;
        byDate[d].total_gst += (Number(r.cgst) || 0) + (Number(r.sgst) || 0) + (Number(r.igst) || 0);
      });
      const dateRows = Object.values(byDate).sort((a, b) => (a.invoice_date < b.invoice_date ? 1 : -1));
      const summary = dateRows.reduce(
        (acc, r) => ({ invoice_count: acc.invoice_count + r.invoice_count, total_sales: acc.total_sales + r.total_sales, total_gst: acc.total_gst + r.total_gst }),
        { invoice_count: 0, total_sales: 0, total_gst: 0 }
      );
      return { ok: true, rows: dateRows, summary };
    }

    case 'report_customers': {
      const customers = sheetAsObjects_(ss, 'customers');
      let invoices = sheetAsObjects_(ss, 'invoices').filter((r) => r.status === 'active');
      if (from || to) invoices = invoices.filter((r) => inDateRange_(r.invoice_date, from, to));
      // One pass to group invoices by customer_id (O(n)) instead of re-filtering the whole
      // invoice list once per customer (O(customers x invoices)) — matters once either list
      // gets into the thousands (a year of daily billing easily gets there).
      const byCustomer = {};
      invoices.forEach((i) => {
        const key = String(i.customer_id);
        if (!byCustomer[key]) byCustomer[key] = { total_purchased: 0, total_paid: 0 };
        byCustomer[key].total_purchased += Number(i.total) || 0;
        byCustomer[key].total_paid += Number(i.amount_paid) || 0;
      });
      const rows = customers.map((c) => {
        const agg = byCustomer[String(c.id)] || { total_purchased: 0, total_paid: 0 };
        return { id: c.id, name: c.name, mobile: c.mobile, total_purchased: agg.total_purchased, total_paid: agg.total_paid };
      }).sort((a, b) => b.total_purchased - a.total_purchased);
      return { ok: true, rows };
    }

    case 'report_stock': {
      const products = sheetAsObjects_(ss, 'products').filter((p) => p.is_active === true || p.is_active === 1 || p.is_active === '1');
      const levels = products.sort((a, b) => (a.name < b.name ? -1 : 1));
      const lowStock = levels.filter((p) => Number(p.current_stock) < Number(p.min_stock_level));
      const productNameById = {};
      products.forEach((p) => { productNameById[String(p.id)] = p.name; });
      const movements = sheetAsObjects_(ss, 'stock_adjustments')
        .sort((a, b) => (a.created_at < b.created_at ? 1 : -1))
        .slice(0, 200)
        .map((m) => ({ ...m, product_name: productNameById[String(m.product_id)] || '' }));
      return { ok: true, levels, lowStock, movements };
    }

    case 'report_gst': {
      let rows = sheetAsObjects_(ss, 'invoices').filter((r) => r.status === 'active' && r.invoice_type === 'gst');
      if (from || to) rows = rows.filter((r) => inDateRange_(r.invoice_date, from, to));
      const byDate = {};
      rows.forEach((r) => {
        const d = Utilities.formatDate(new Date(r.invoice_date), Session.getScriptTimeZone(), 'yyyy-MM-dd');
        if (!byDate[d]) byDate[d] = { invoice_date: d, cgst: 0, sgst: 0, igst: 0 };
        byDate[d].cgst += Number(r.cgst) || 0;
        byDate[d].sgst += Number(r.sgst) || 0;
        byDate[d].igst += Number(r.igst) || 0;
      });
      return { ok: true, rows: Object.values(byDate).sort((a, b) => (a.invoice_date < b.invoice_date ? 1 : -1)) };
    }

    case 'report_payment': {
      let rows = sheetAsObjects_(ss, 'invoices').filter((r) => r.status === 'active');
      if (from || to) rows = rows.filter((r) => inDateRange_(r.invoice_date, from, to));
      const grouped = {};
      rows.forEach((r) => {
        const key = `${r.payment_mode}|${r.payment_status}`;
        if (!grouped[key]) grouped[key] = { payment_mode: r.payment_mode, payment_status: r.payment_status, count: 0, total: 0 };
        grouped[key].count += 1;
        grouped[key].total += Number(r.total) || 0;
      });
      return { ok: true, rows: Object.values(grouped) };
    }

    case 'customers':
      return { ok: true, rows: sheetAsObjects_(ss, 'customers') };

    case 'products':
      return { ok: true, rows: sheetAsObjects_(ss, 'products') };

    default:
      return { ok: false, error: `Unknown view: ${view}` };
  }
}

// Run THIS function (not doPost) from the Apps Script editor's "Run" button to manually test
// the sync path — it builds a fake event object the same shape a real POST would produce, then
// calls doPost with it. Check the Sheet afterwards for a new "sync_test" tab with one row.
function testDoPost() {
  const fakeEvent = {
    postData: {
      contents: JSON.stringify({
        type: 'sync',
        table: 'sync_test',
        records: [{ note: 'testDoPost() ran ok', at: new Date().toISOString() }],
      }),
    },
  };
  const result = doPost(fakeEvent);
  Logger.log(result.getContent());
}
