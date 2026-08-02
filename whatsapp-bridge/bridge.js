// Optional, FREE self-hosted WhatsApp sender for company.whatsapp_mode = 'self_hosted_bridge'.
//
// How to run:
//   1. npm init -y && npm install @whiskeysockets/baileys express qrcode-terminal
//   2. node bridge.js
//   3. Scan the QR code printed in the terminal with WhatsApp → Linked Devices (one-time login)
//   4. Put this bridge's URL (e.g. http://<this-pc-ip>:3001/send) into
//      Billing App → Settings → Sync & WhatsApp → API/Bridge URL
//   5. Point WHATSAPP_BRIDGE_URL in apps-script/Code.gs at the same address (must be reachable
//      from Google's servers — use a tunnel like ngrok/Cloudflare Tunnel, or run the bridge on a
//      small always-on free host such as Render/Railway instead of your own PC).
//
// This uses the unofficial WhatsApp Web protocol (not Meta's paid Cloud API), so it's free but
// carries a small risk of the number being temporarily restricted at high send volume. Fine for
// a dairy shop's daily invoice volume; switch to Meta Cloud API in Settings if that risk ever matters.

const express = require('express');
const qrcode = require('qrcode-terminal');
const { default: makeWASocket, useMultiFileAuthState } = require('@whiskeysockets/baileys');

const app = express();
app.use(express.json());

let sock;

async function start() {
  const { state, saveCreds } = await useMultiFileAuthState('./auth-session');
  sock = makeWASocket({ auth: state });

  sock.ev.on('creds.update', saveCreds);
  sock.ev.on('connection.update', ({ qr, connection }) => {
    if (qr) qrcode.generate(qr, { small: true });
    if (connection === 'open') console.log('WhatsApp bridge connected.');
    if (connection === 'close') console.log('WhatsApp bridge disconnected — restart to reconnect.');
  });
}

app.post('/send', async (req, res) => {
  const { to, message } = req.body;
  if (!to || !message) return res.status(400).json({ ok: false, error: 'to and message are required' });
  try {
    await sock.sendMessage(`91${to}@s.whatsapp.net`, { text: message });
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

start();
app.listen(3001, () => console.log('WhatsApp bridge listening on http://localhost:3001'));
