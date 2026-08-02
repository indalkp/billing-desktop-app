# GST Billing App (Dairy & Related Products)

## How to run (development)

```bash
npm install
npm run dev
```

This starts Vite (React UI) on `http://localhost:5173` and launches the Electron window pointed at it.
Default login: user `admin`, PIN `1234`.

## How to build a Windows .exe

```bash
npm run build:win
```

Output goes to `release/` (via electron-builder), using the production build in `dist/`.

## Where things live

- `electron/` — main process: SQLite (`database.js`), all DB queries (`queries.js`), reports (`reports.js`), printing (`print.js`), backup/restore (`backup.js`), outbound webhooks (`sync.js`).
- `src/` — the React UI (Vite), organized by module (billing, inventory, customers, reports, settings).
- `apps-script/` — paste `Code.gs` + `Index.html` into a Google Apps Script project bound to your Google Sheet, then deploy as a Web App and put the `/exec` URL into Settings → Sync.
- `whatsapp-bridge/` — optional free, self-hosted WhatsApp sender (see the comment at the top of `bridge.js` for setup). Only needed if you pick the free WhatsApp provider instead of Meta's paid Cloud API.

See `Billing App implementation_plan Final.md` (v6) in the parent folder for the full spec, schema, and verification checklist.
