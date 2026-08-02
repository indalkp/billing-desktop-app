# Setup Guide — Google Apps Script & WhatsApp

Everything in this guide is a manual, one-time setup step. No connected tool can perform Apps Script Web App deployment or WhatsApp account linking on your behalf — both require your own Google/Meta account consent, so you'll click through these yourself. `Code.gs` is already written and ready to paste as-is.

---

## Part 1 — Deploy the Google Apps Script Web App

This gives the desktop app a URL to push sales/stock data to (Google Sheets sync), and gives you a read-only mobile dashboard.

1. Open **[script.google.com](https://script.google.com)** → **New Project**.
2. Rename the project (top left) to something like `Billing App Backend`.
3. Delete the default empty `Code.gs` content, then paste in the **entire contents** of `apps-script/Code.gs` from this repo. The Sheet ID is already filled in — it points at your real **"Billing App Log Data"** spreadsheet.
4. Click the **+** next to "Files" → **HTML** → name it exactly `Index` (Apps Script adds `.html` itself). Paste in the contents of `apps-script/Index.html`.
5. Click **Save** (disk icon / Ctrl+S).
6. Click **Deploy → New deployment**.
7. Click the gear icon next to "Select type" → choose **Web app**.
8. Fill in:
   - **Description**: `Billing App v1`
   - **Execute as**: `Me (your-email@gmail.com)`
   - **Who has access**: `Anyone` (needed so the desktop app's HTTPS POST requests can reach it without your login)
9. Click **Deploy**. The first time, Google will show an "Authorize access" consent screen — click through it (choose your account → Advanced → Go to Billing App Backend (unsafe) → Allow). This is expected for a personal script you wrote yourself.
10. Copy the **Web app URL** shown (ends in `/exec`).
11. In the desktop app: **Settings → Sync & WhatsApp → Apps Script Webhook URL** → paste it → **Save**.
12. Test it: create any invoice in the app. Open your **Billing App Log Data** sheet — an `invoices` tab (and others) should appear with a new row shortly after.
13. Open the Web app URL directly in a mobile browser — you should see the read-only "Today's Sales" / "Low Stock" dashboard from `Index.html`.

**Customer-facing note**: once this Web App is deployed and its URL is baked into `DEFAULT_WEBHOOK_URL` (`electron/database.js`) before building, individual customers never touch any of the steps above. They fill in their business profile and create their Admin login (Username+Password) on the "Create Your Account" first-run screen, and can activate Cloud Backup right there too by entering the Registration Key you send them (or request one from inside the app) — see `src/pages/CreateAccount.jsx`. That same Username+Password also becomes their Mobile Dashboard/cloud login by default.

**If you ever change `Code.gs`**: go to **Deploy → Manage deployments → ✏️ (edit) → New version → Deploy** — editing the script alone does *not* update the live URL until you redeploy a new version.

**To manually test the sync path from the editor** (without the desktop app): select `testDoPost` (not `doPost`) from the function dropdown at the top, then click **Run**. Selecting `doPost` and running it directly will always fail with `Cannot read properties of undefined (reading 'postData')` — that's expected, not a bug: `doPost` only receives real data when an actual HTTP POST hits the deployed URL, and Apps Script's "Run" button calls the selected function with no arguments. `testDoPost` builds a fake request and calls `doPost` correctly — after running it, check the Sheet for a new `sync_test` tab with one row.

---

## Part 2 — WhatsApp Provider (deferred — do this when you're ready)

Both options wire into the exact same `purchase` webhook event already built — no manual "click to send" either way, just two different backends. Nothing is connected yet; `company.whatsapp_mode` currently sits as a placeholder in Settings.

### Option A — Reuse your existing Meta WhatsApp Cloud API (found during this session)

You already have a working Meta Business Cloud API setup for another business ("Unique Janch Ghar"). To reuse it for the dairy app:
1. In [Meta Business Suite](https://business.facebook.com) → WhatsApp Manager, either add a **second phone number** to the same WhatsApp Business Account, or decide to send dairy-shop messages from the existing number (only sensible if the two businesses' customers don't overlap/confuse).
2. Get that number's **Phone Number ID** and a permanent **access token** (System User token, not the 24-hour test token) from the same Meta app you already configured for the lab.
3. In `apps-script/Code.gs`, fill in `META_CLOUD_API_URL` (`https://graph.facebook.com/v20.0/<PHONE_NUMBER_ID>/messages`) and `META_CLOUD_API_TOKEN`, then redeploy (see "if you ever change Code.gs" above).
4. In the desktop app: **Settings → Sync & WhatsApp → Provider → Meta WhatsApp Cloud API**, fill in the same key/URL, **Save**.
5. Create a test invoice for a customer whose mobile number is your own — confirm the WhatsApp message arrives.

### Option B — Free self-hosted bridge (independent of the lab business)

1. Follow the "How to run" comment at the top of `whatsapp-bridge/bridge.js` — `npm install`, `node bridge.js`, scan the printed QR code with WhatsApp → Linked Devices (one-time).
2. Make the bridge reachable from Google's servers — either run it on a small always-on host (Render/Railway free tier) or tunnel your PC (ngrok/Cloudflare Tunnel), since Apps Script can't reach `localhost`.
3. Put that URL into `WHATSAPP_BRIDGE_URL` in `Code.gs`, redeploy.
4. In the desktop app: **Settings → Sync & WhatsApp → Provider → Self-hosted bridge**, fill in the URL, **Save**.
5. Test the same way as Option A.

Either option can be switched later from the same Settings screen — it's a config toggle, not an architecture choice.
