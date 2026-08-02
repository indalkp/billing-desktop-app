const https = require('https');
const http = require('http');
const { db } = require('./database');

// Tables that carry their own sync_status column — each gets scanned independently.
// invoice_items has no sync_status of its own: its rows always travel alongside their parent
// invoice's batch (see below), and are harmless to resend since Code.gs upserts by `id`.
const SYNCABLE_TABLES = ['categories', 'products', 'customers', 'invoices', 'payments', 'stock_adjustments'];

// Confirmed by directly curling the real deployed webhook: Google Apps Script Web Apps answer a
// POST with an HTTP 302 to a script.googleusercontent.com URL that carries the actual response —
// this is standard Apps Script behavior, not an error. The redirect target must be fetched with
// GET (verified directly — Apps Script has already run doPost and computed the response by the
// time it issues the redirect; the Location URL is just a pointer to fetch that precomputed
// result, not a second endpoint to POST to again). Node's raw https.request() does NOT follow
// redirects automatically the way a browser fetch() does, so without this the client NEVER saw a
// real reply — it always looked like a failure even though Apps Script had already executed
// doPost and written the data. That's why sync_status never flipped to synced and the same row
// got retried (and, against the old undeployed code, duplicated) forever.
function httpRequest(url, { method, body, redirectsLeft = 3 } = {}) {
  return new Promise((resolve) => {
    let parsed;
    try {
      parsed = new URL(url);
    } catch (e) {
      resolve({ ok: false, error: 'Invalid webhook URL' });
      return;
    }
    const client = parsed.protocol === 'https:' ? https : http;
    const headers = {};
    if (body) {
      headers['Content-Type'] = 'application/json';
      headers['Content-Length'] = Buffer.byteLength(body);
    }
    const req = client.request(parsed, { method, headers, timeout: 15000 }, (res) => {
      if ([301, 302, 303, 307, 308].includes(res.statusCode) && res.headers.location && redirectsLeft > 0) {
        res.resume(); // discard this response, we're following the redirect (as GET) instead
        resolve(httpRequest(new URL(res.headers.location, parsed).toString(), { method: 'GET', redirectsLeft: redirectsLeft - 1 }));
        return;
      }
      let responseBody = '';
      res.on('data', (chunk) => (responseBody += chunk));
      res.on('end', () => {
        try {
          resolve({ ok: res.statusCode >= 200 && res.statusCode < 300, data: JSON.parse(responseBody) });
        } catch (e) {
          resolve({ ok: false, error: `Non-JSON response (status ${res.statusCode})` });
        }
      });
    });
    req.on('timeout', () => req.destroy());
    req.on('error', (err) => resolve({ ok: false, error: err.message }));
    if (body) req.write(body);
    req.end();
  });
}

function postJson(url, payload) {
  return httpRequest(url, { method: 'POST', body: JSON.stringify(payload) });
}

function getWebhookUrl() {
  return db.prepare('SELECT apps_script_webhook_url FROM company WHERE id = 1').get()?.apps_script_webhook_url;
}

function getClientId() {
  return db.prepare('SELECT client_id FROM company WHERE id = 1').get()?.client_id;
}

// Scans one table for sync_status=0 rows, sends them as a single batch, and only marks them
// synced (sync_status=1) once the server has confirmed receipt — a dropped connection or a
// non-ok reply just leaves them pending for the next tick, never marked done, never duplicated.
async function syncTable(webhookUrl, clientId, table) {
  const rows = db.prepare(`SELECT * FROM ${table} WHERE sync_status = 0`).all();
  if (rows.length === 0) return { table, sent: 0 };

  let records = rows;
  if (table === 'invoices') {
    // Piggyback each pending invoice's line items in the same tick — they have no sync_status of
    // their own, and resending them is harmless (Code.gs upserts by id), so this is simplest.
    const itemRows = [];
    for (const inv of rows) {
      itemRows.push(...db.prepare('SELECT * FROM invoice_items WHERE invoice_id = ?').all(inv.id));
    }
    if (itemRows.length > 0) {
      const itemsResult = await postJson(webhookUrl, { type: 'sync', table: 'invoice_items', client_id: clientId, records: itemRows });
      // invoice_items has no local sync_status to flip; if this leg fails, the parent invoice
      // below also won't be marked synced (since we require both to succeed), so next tick retries both.
      if (!itemsResult.ok) return { table, sent: 0, error: itemsResult.error || 'invoice_items batch failed' };
    }
  }

  const result = await postJson(webhookUrl, { type: 'sync', table, client_id: clientId, records });
  if (!result.ok || !result.data || result.data.ok !== true) {
    return { table, sent: 0, error: result.error || 'sync rejected' };
  }

  const ids = rows.map((r) => r.id);
  const placeholders = ids.map(() => '?').join(',');
  db.prepare(`UPDATE ${table} SET sync_status = 1 WHERE id IN (${placeholders})`).run(...ids);
  return { table, sent: rows.length };
}

// Runs the client registration handshake (Part F) if this install has a business name set but
// hasn't successfully registered yet — reuses the exact same "retry until it works" shape as
// table sync, so an offline first-run just registers automatically once connectivity returns.
// Once registered, this function keeps running on every tick (cheaply) to carry across any
// mobile-dashboard credentials staged before registration completed (see cloud.setMobileCredentials
// in queries.js) — Code.gs can't accept those until this install is a known row in its registry.
async function syncClientRegistration(webhookUrl) {
  const company = db.prepare('SELECT * FROM company WHERE id = 1').get();

  if (!company.client_registered) {
    // Cloud Backup is gated behind a Registration Key (Part D) — no product_key staged yet (via
    // queries.js's cloud.activate()) means there's nothing to register, same as no client_id.
    if (!company.client_id || !company.product_key) return null;

    if (!company.name || !company.name.trim()) {
      // Should no longer be reachable for a new install — CreateAccount.jsx now always collects
      // Business Name up front — but kept as a named, visible failure (not a silent no-op) in
      // case an older install ever ends up here with a blank name.
      const msg = 'Business Name is not set — cannot activate Cloud Backup yet. Set it in Settings → Company Profile.';
      db.prepare('UPDATE company SET last_registration_error = ? WHERE id = 1').run(msg);
      return { registered: false, error: msg };
    }

    const result = await postJson(webhookUrl, { type: 'register_client', client_id: company.client_id, business_name: company.name, product_key: company.product_key });
    if (!(result.ok && result.data && result.data.ok)) {
      const msg = (result.data && result.data.error) || result.error || 'Registration failed';
      db.prepare('UPDATE company SET last_registration_error = ? WHERE id = 1').run(msg);
      return { registered: false, error: msg };
    }
    db.prepare('UPDATE company SET client_registered = 1, last_registration_error = NULL WHERE id = 1').run();
    // fall through to also attempt a mobile-credential push on this same tick, if any are staged
  }

  const refreshed = db
    .prepare('SELECT client_id, mobile_username, mobile_password_hash, mobile_password_salt, mobile_credentials_synced FROM company WHERE id = 1')
    .get();
  if (refreshed.mobile_username && refreshed.mobile_password_hash && !refreshed.mobile_credentials_synced) {
    const pushResult = await postJson(webhookUrl, {
      type: 'update_mobile_credentials',
      client_id: refreshed.client_id,
      mobile_username: refreshed.mobile_username,
      mobile_password_hash: refreshed.mobile_password_hash,
      mobile_password_salt: refreshed.mobile_password_salt,
    });
    if (pushResult.ok && pushResult.data && pushResult.data.ok) {
      db.prepare('UPDATE company SET mobile_credentials_synced = 1 WHERE id = 1').run();
    }
  }

  return { registered: true };
}

async function runSyncNow() {
  const webhookUrl = getWebhookUrl();
  if (!webhookUrl) return { ok: false, reason: 'No webhook URL configured' };

  const clientId = getClientId();
  const registration = await syncClientRegistration(webhookUrl);

  const results = [];
  for (const table of SYNCABLE_TABLES) {
    results.push(await syncTable(webhookUrl, clientId, table));
  }

  const anyError = results.some((r) => r.error) || !!(registration && registration.error);
  if (!anyError) {
    // Reset the safety-net counter on any clean tick — a single success means the backend is
    // reachable and behaving, whatever transient issue caused earlier failures is over.
    db.prepare('UPDATE company SET last_sync_at = ?, sync_failure_count = 0 WHERE id = 1').run(new Date().toISOString());
  } else {
    // Tracked so the UI can surface "this needs attention" after repeated failures instead of
    // retrying forever with no visible signal — the safety net for a backend that's gone stale
    // or unreachable for reasons the desktop app can't fix on its own (e.g. Part F's one-time
    // Apps Script redeploy never having happened).
    db.prepare('UPDATE company SET sync_failure_count = sync_failure_count + 1 WHERE id = 1').run();
  }

  return { ok: !anyError, results, registration };
}

function getPendingCount() {
  let total = 0;
  for (const table of SYNCABLE_TABLES) {
    total += db.prepare(`SELECT COUNT(*) as c FROM ${table} WHERE sync_status = 0`).get().c;
  }
  return total;
}

// After 3 consecutive failed ticks (~3 minutes of a genuinely unreachable/broken backend, not
// just one blip), surface it — the UI shows a clear "needs attention" state instead of quietly
// retrying forever with the pending count climbing and nobody knowing why.
const FAILURE_THRESHOLD = 3;

function getSyncStatus() {
  const company = db.prepare('SELECT last_sync_at, client_registered, sync_failure_count, last_registration_error FROM company WHERE id = 1').get();
  return {
    pendingCount: getPendingCount(),
    lastSyncAt: company.last_sync_at,
    clientRegistered: !!company.client_registered,
    needsAttention: company.sync_failure_count >= FAILURE_THRESHOLD,
    lastRegistrationError: company.last_registration_error || null,
  };
}

module.exports = { runSyncNow, getSyncStatus, postJson };
