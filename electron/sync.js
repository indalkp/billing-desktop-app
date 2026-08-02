const https = require('https');
const http = require('http');

// Fire-and-forget POST to the configured Apps Script webhook.
// Never throws into the caller — sync/webhook failures must not block a save (offline-first).
function pushWebhookEvent(payload) {
  let webhookUrl;
  try {
    // lazy require to avoid a circular require with queries.js/database.js at module-load time
    const { db } = require('./database');
    webhookUrl = db.prepare('SELECT apps_script_webhook_url FROM company WHERE id = 1').get()?.apps_script_webhook_url;
  } catch (e) {
    return;
  }
  if (!webhookUrl) return; // offline / not configured yet — event is simply not sent, no error surfaced to the invoice flow

  try {
    const url = new URL(webhookUrl);
    const client = url.protocol === 'https:' ? https : http;
    const data = JSON.stringify(payload);
    const req = client.request(
      url,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data) },
        timeout: 10000,
      },
      (res) => {
        res.resume();
      }
    );
    req.on('error', () => {
      // network/offline error — swallow; the record stays with sync_status=0 and a future manual/background sync will retry
    });
    req.write(data);
    req.end();
  } catch (e) {
    // malformed URL etc — swallow, non-fatal to the invoicing flow
  }
}

function pushSyncBatch(table, records) {
  pushWebhookEvent({ type: 'sync', table, records });
}

module.exports = { pushWebhookEvent, pushSyncBatch };
