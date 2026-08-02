const { BrowserWindow, app, shell } = require('electron');
const fs = require('fs');
const path = require('path');

// paperSize: 'a4' | 'a5' | 'thermal_80' | 'thermal_58'
const PAGE_SIZES = {
  a4: { width: 210000, height: 297000 }, // microns
  a5: { width: 148000, height: 210000 },
  thermal_80: { width: 80000, height: 297000 },
  thermal_58: { width: 58000, height: 297000 },
};

function resolvePageSize(paperSize, orientation) {
  const base = PAGE_SIZES[paperSize] || PAGE_SIZES.a4;
  return orientation === 'landscape' ? { width: base.height, height: base.width } : base;
}

const MIME_BY_EXT = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif', '.svg': 'image/svg+xml' };

// Replaces every <img src="file://…"> with an inlined base64 data: URI. The invoice/report
// templates reference the company logo as a file:// path (printTemplates.js). A page loaded from
// a temp file *usually* can load a sibling file:// image, but the template emits a slightly
// malformed URL ("file://C:/…", missing the third slash) and origins/scheme rules vary — inlining
// the bytes here removes all doubt so the logo always prints. Done in the main process because
// only it has filesystem access; central here so invoices, reports and the browser-preview path
// all benefit.
function inlineFileImages(html) {
  return html.replace(/src="file:\/\/([^"]+)"/g, (match, rawPath) => {
    try {
      let filePath = decodeURI(rawPath).replace(/\//g, path.sep);
      // "file://C:/…" → rawPath is "C:/…"; "file:///C:/…" → rawPath is "/C:/…" → strip the lead slash on Windows.
      if (/^[\\/][A-Za-z]:/.test(filePath)) filePath = filePath.slice(1);
      if (!fs.existsSync(filePath)) return match;
      const ext = path.extname(filePath).toLowerCase();
      const mime = MIME_BY_EXT[ext] || 'image/png';
      const b64 = fs.readFileSync(filePath).toString('base64');
      return `src="data:${mime};base64,${b64}"`;
    } catch (e) {
      return match; // leave the original src if anything goes wrong — never break printing over a logo
    }
  });
}

// Writes `html` to a temp .html file and loads it into a hidden window via loadFile, then runs
// `action(win)` once the document is genuinely painted, and cleans everything up afterwards.
//
// Why a real temp file (file:// origin) instead of a data: URL, and why NOT offscreen:
//   1. offscreen:true windows never composite to a real surface, so webContents.printToPDF()
//      captures a blank page — this was the confirmed cause of the "downloaded PDF is blank" bug.
//      A normal hidden window (show:false) paints and prints correctly.
//   2. A page served from a data: URL has an opaque origin, so Chromium blocks its file:// logo
//      image from loading (blank/missing logo). A page loaded from a file:// temp file shares the
//      file scheme, so the company logo (a file:// path) renders — same approach openInBrowser uses.
//
// `action` receives the live webContents and must return a Promise; its resolved value is passed
// back to the caller.
function renderThenRun(html, action) {
  return new Promise((resolve, reject) => {
    const win = new BrowserWindow({ show: false, webPreferences: { sandbox: false } });
    let settled = false;
    let tmpFile = null;

    function cleanup() {
      if (!win.isDestroyed()) win.close();
      if (tmpFile) fs.promises.unlink(tmpFile).catch(() => {});
    }
    function fail(err) {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      cleanup();
      reject(err instanceof Error ? err : new Error(String(err)));
    }
    function done(value) {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      cleanup();
      resolve(value);
    }

    const timeout = setTimeout(() => fail(new Error('Print window timed out loading the document')), 20000);

    win.webContents.on('did-fail-load', (event, errorCode, errorDescription) => {
      fail(new Error(`Failed to load document for printing: ${errorDescription}`));
    });

    win.webContents.on('did-finish-load', async () => {
      if (settled) return;
      try {
        // Wait until fonts are ready and at least one paint frame has been produced, so
        // printToPDF/print captures fully-laid-out, painted content instead of an empty frame.
        await win.webContents.executeJavaScript(
          `new Promise((res) => {
             const go = () => requestAnimationFrame(() => requestAnimationFrame(res));
             if (document.fonts && document.fonts.ready) { document.fonts.ready.then(go); } else { go(); }
           })`
        );
        if (settled) return;
        const value = await action(win.webContents);
        done(value);
      } catch (err) {
        fail(err);
      }
    });

    try {
      const dir = path.join(app.getPath('temp'), 'billing-app-print');
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      tmpFile = path.join(dir, `doc-${Date.now()}-${Math.random().toString(36).slice(2)}.html`);
      fs.writeFileSync(tmpFile, inlineFileImages(html), 'utf-8');
      win.loadFile(tmpFile);
    } catch (err) {
      fail(err);
    }
  });
}

// orientation: 'portrait' | 'landscape' — swaps width/height so the printed page matches what
// the in-app preview showed (the preview's CSS handles the visual swap; this just tells the
// actual printer driver the same thing so the paper size matches).
function printHtml(html, paperSize = 'a4', orientation = 'portrait') {
  const pageSize = resolvePageSize(paperSize, orientation);
  return renderThenRun(html, (wc) =>
    new Promise((resolve, reject) => {
      wc.print(
        { silent: false, printBackground: true, pageSize, landscape: orientation === 'landscape' },
        (success, failureReason) => {
          if (success) resolve(true);
          else reject(new Error(failureReason || 'Printing was cancelled'));
        }
      );
    })
  );
}

// Renders `html` the same way as printHtml(), but resolves the PDF bytes via Electron's built-in
// Chromium PDF renderer instead of dispatching to a physical printer — used by the "Download PDF"
// button for a one-click save. Reuses the same page-size/orientation mapping so a thermal-width
// PDF doesn't come out on a default A4/Letter page.
function printToPdf(html, paperSize = 'a4', orientation = 'portrait') {
  const pageSize = resolvePageSize(paperSize, orientation);
  return renderThenRun(html, (wc) =>
    wc.printToPDF({ printBackground: true, pageSize, landscape: orientation === 'landscape' })
  );
}

// Electron's own print dialog has no live preview (a hard platform limitation — see
// PrintPreviewModal.jsx's comment) because that rich preview UI (live pages, margins, scale,
// paper size, background graphics, Save-as-PDF) is a feature of the full Chrome/Edge browser
// shell, not something vanilla Electron/Chromium exposes. Writing the document to a temp file
// and handing it to the OS's default handler for .html opens it in the user's actual browser,
// where Ctrl+P gives them that real preview.
async function openInBrowser(html) {
  const dir = path.join(app.getPath('temp'), 'billing-app-print-preview');
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  const filePath = path.join(dir, `invoice-preview-${Date.now()}.html`);
  fs.writeFileSync(filePath, inlineFileImages(html), 'utf-8');
  const err = await shell.openPath(filePath);
  if (err) throw new Error(err);
}

module.exports = { printHtml, printToPdf, openInBrowser, PAGE_SIZES };
