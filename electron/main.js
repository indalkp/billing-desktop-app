const path = require('path');
const fs = require('fs');
const { app, BrowserWindow, ipcMain, dialog, Menu, shell } = require('electron');

const isDev = process.env.NODE_ENV === 'development';

// Standard desktop-app menu bar (File / Edit / View / Help). Menu items that need to move around
// inside the app just post a { type:'navigate', payload } message the renderer listens for
// (see preload.js onMenu + App.jsx); page-level permission checks still apply, so the menu never
// needs to know who's logged in.
function buildAppMenu(win) {
  const send = (type, payload) => { if (win && !win.isDestroyed()) win.webContents.send('menu', { type, payload }); };
  const template = [
    {
      label: 'File',
      submenu: [
        { label: 'New GST Invoice', accelerator: 'CmdOrCtrl+N', click: () => send('navigate', '/billing/new-gst') },
        { label: 'New Non-GST Invoice', click: () => send('navigate', '/billing/new-nongst') },
        { label: 'Invoice History', click: () => send('navigate', '/billing/history') },
        { type: 'separator' },
        { label: 'Import Data…', click: () => send('navigate', '/settings/import') },
        { label: 'Manual Backup…', click: () => send('navigate', '/settings/backup') },
        { type: 'separator' },
        { label: 'Exit', role: 'quit' },
      ],
    },
    { label: 'Edit', submenu: [
      { role: 'undo' }, { role: 'redo' }, { type: 'separator' },
      { role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { role: 'selectAll' },
    ] },
    {
      label: 'View',
      submenu: [
        { label: 'Dashboard', accelerator: 'CmdOrCtrl+D', click: () => send('navigate', '/') },
        { label: 'Reports', click: () => send('navigate', '/reports/sales') },
        { label: 'Settings', click: () => send('navigate', '/settings/company') },
        { type: 'separator' },
        { label: 'Toggle Dark Mode', click: () => send('toggle-theme') },
        { label: 'Switch Language (EN/हिंदी)', click: () => send('toggle-language') },
        { type: 'separator' },
        { role: 'reload' }, { role: 'togglefullscreen' },
        { role: 'zoomIn' }, { role: 'zoomOut' }, { role: 'resetZoom' },
      ],
    },
    {
      label: 'Help',
      submenu: [
        { label: 'Help & Glossary', click: () => send('navigate', '/settings/help') },
        { label: 'Import Guide', click: () => openDocFile('IMPORT_GUIDE.md') },
        { label: 'Cloud Backup Status', click: () => send('navigate', '/settings/cloud') },
        { type: 'separator' },
        { label: 'Check for Updates…', click: () => runUpdateCheck(true) },
        { label: 'About', click: () => showAbout(win) },
      ],
    },
  ];
  return Menu.buildFromTemplate(template);
}

function openDocFile(name) {
  // Docs ship alongside the app; in dev they're in the repo root, packaged they're under resources.
  const candidates = [
    path.join(__dirname, '..', 'docs', name),
    path.join(process.resourcesPath || '', 'docs', name),
  ];
  const found = candidates.find((p) => { try { return fs.existsSync(p); } catch (e) { return false; } });
  if (found) shell.openPath(found);
  else dialog.showMessageBox({ message: 'Guide not found', detail: 'The guide file could not be located in this install.' });
}

function showAbout(win) {
  dialog.showMessageBox(win, {
    type: 'info',
    title: 'About',
    message: 'GST / Non-GST Billing',
    detail: `Version ${app.getVersion()}\nFor dairy & related products.\n\nUpdates: Help → Check for Updates.`,
    buttons: ['OK'],
  });
}

// ---------- Software update (GitHub Releases via electron-updater) ----------
// One-click update from the Help menu. electron-updater is required lazily and everything is
// wrapped defensively so a missing dependency, a dev run, or an offline machine can never crash
// the app — it just reports "couldn't check" when asked interactively.
let updaterWired = false;
let checkingUpdate = false;

function sendUpdateStatus(status, info) {
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('update-status', { status, info });
}

function getAutoUpdater() {
  try {
    const { autoUpdater } = require('electron-updater');
    if (!updaterWired) {
      autoUpdater.autoDownload = true;
      autoUpdater.on('update-available', (info) => sendUpdateStatus('available', { version: info.version }));
      autoUpdater.on('update-not-available', () => sendUpdateStatus('none'));
      autoUpdater.on('download-progress', (p) => sendUpdateStatus('downloading', { percent: Math.round(p.percent) }));
      autoUpdater.on('error', (err) => sendUpdateStatus('error', { message: err == null ? 'unknown' : (err.message || String(err)) }));
      autoUpdater.on('update-downloaded', (info) => {
        sendUpdateStatus('downloaded', { version: info.version });
        dialog.showMessageBox(mainWindow, {
          type: 'info',
          title: 'Update ready',
          message: `Version ${info.version} has been downloaded.`,
          detail: 'Restart now to install the update?',
          buttons: ['Restart now', 'Later'],
          defaultId: 0,
        }).then(({ response }) => { if (response === 0) autoUpdater.quitAndInstall(); });
      });
      updaterWired = true;
    }
    return autoUpdater;
  } catch (e) {
    return null;
  }
}

async function runUpdateCheck(interactive) {
  if (checkingUpdate) return;
  if (isDev) {
    if (interactive) dialog.showMessageBox(mainWindow, { type: 'info', message: 'Updates are only available in the installed app, not in development.' });
    return;
  }
  const updater = getAutoUpdater();
  if (!updater) {
    if (interactive) dialog.showMessageBox(mainWindow, { type: 'info', message: 'Update service is not available in this build.' });
    return;
  }
  checkingUpdate = true;
  try {
    const result = await updater.checkForUpdates();
    if (interactive && result && result.updateInfo && result.updateInfo.version === app.getVersion()) {
      dialog.showMessageBox(mainWindow, { type: 'info', message: "You're up to date.", detail: `Version ${app.getVersion()}` });
    }
  } catch (err) {
    if (interactive) dialog.showMessageBox(mainWindow, { type: 'warning', message: 'Could not check for updates', detail: err && err.message ? err.message : String(err) });
  } finally {
    checkingUpdate = false;
  }
}

// Fixes a real, confirmed failure mode: on some Windows machines/GPU driver combos, Chromium's
// GPU process init can hang or silently fail to composite a window — the main process stays
// alive (visible in Task Manager) but no window ever appears, with no crash and no error to
// catch in JS. Disabling hardware acceleration and the GPU sandbox (not the full renderer
// sandbox) is the standard, low-risk fix for exactly this "process alive, zero windows" symptom.
app.disableHardwareAcceleration();
app.commandLine.appendSwitch('disable-gpu-sandbox');

let mainWindow;

function appendLog(line) {
  try {
    const logPath = path.join(app.getPath('userData'), 'crash.log');
    fs.appendFileSync(logPath, `[${new Date().toISOString()}] ${line}\n`);
  } catch (writeErr) {
    // if userData itself isn't writable yet, there's nowhere else to put this — swallow
  }
}

// Packaged apps launched by double-clicking have no visible console — an uncaught error here
// used to mean the process just exited with zero feedback ("nothing happened at all"). Every
// startup/runtime failure now gets written to a log file AND shown in a dialog before quitting.
function logFatalError(context, err) {
  appendLog(`${context}: ${err && err.stack ? err.stack : err}`);
  try {
    dialog.showErrorBox(
      'GST Billing App — Startup Error',
      `${context}\n\n${err && err.message ? err.message : err}\n\nDetails were saved to:\n${path.join(app.getPath('userData'), 'crash.log')}`
    );
  } catch (dialogErr) {
    // if dialog itself can't show (extremely early failure before app is ready), there's nothing
    // more we can do from here — the log file (if it wrote) is the only remaining record
  }
}

process.on('uncaughtException', (err) => {
  logFatalError('Uncaught exception in main process', err);
  try {
    app.exit(1);
  } catch (exitErr) {
    process.exit(1);
  }
});

process.on('unhandledRejection', (reason) => {
  logFatalError('Unhandled promise rejection in main process', reason instanceof Error ? reason : new Error(String(reason)));
});

function createWindow() {
  appendLog('createWindow: starting');

  mainWindow = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 1024,
    minHeight: 700,
    show: false, // shown explicitly on 'ready-to-show' (or by the watchdog below) — avoids a blank flash
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  Menu.setApplicationMenu(buildAppMenu(mainWindow));

  mainWindow.once('ready-to-show', () => {
    appendLog('ready-to-show fired, showing window');
    mainWindow.show();
    // A quiet update check shortly after launch (no dialog unless one is found).
    setTimeout(() => runUpdateCheck(false), 8000);
  });

  // Belt-and-suspenders: if 'ready-to-show' never fires (e.g. a GPU/compositor hang), force the
  // window visible anyway after a few seconds rather than leaving the process running invisibly.
  setTimeout(() => {
    if (mainWindow && !mainWindow.isDestroyed() && !mainWindow.isVisible()) {
      appendLog('ready-to-show did not fire within 5s — forcing window visible');
      mainWindow.show();
    }
  }, 5000);

  if (isDev) {
    mainWindow.loadURL('http://localhost:5173');
    mainWindow.webContents.openDevTools();
  } else {
    mainWindow.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  }

  mainWindow.webContents.on('did-fail-load', (event, errorCode, errorDescription) => {
    logFatalError('Renderer failed to load', new Error(`${errorCode}: ${errorDescription}`));
  });
}

// Without this, clicking the shortcut multiple times (e.g. because the first click seemed to do
// nothing) silently launches another invisible background process each time instead of focusing
// the existing window — confirmed happening in practice before this fix.
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  appendLog('Another instance already running — quitting this one');
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    }
  });

  app.whenReady().then(() => {
    appendLog('app.whenReady resolved');
    try {
      registerIpcHandlers();
      createWindow();
      startSyncLoop();
    } catch (err) {
      logFatalError('Failed to start (database/IPC setup)', err);
      app.exit(1);
      return;
    }

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });

  appendLog('main.js loaded, awaiting app.whenReady');
}

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

// Reliable sync (Part A): retries on a timer so a connection dropped mid-save just gets picked
// up automatically once it's back — no duplicates (Code.gs upserts by id), no data loss (rows
// stay sync_status=0 until a confirmed reply). Also carries the client-registration handshake
// (Part F) using the same retry shape.
function startSyncLoop() {
  const { runSyncNow } = require('./syncEngine');
  runSyncNow().catch((err) => appendLog(`Initial sync attempt failed (will retry): ${err.message}`));
  setInterval(() => {
    runSyncNow().catch((err) => appendLog(`Sync tick failed (will retry): ${err.message}`));
  }, 60_000);
}

function registerIpcHandlers() {
  const { auth, company, cloud, categories, products, customers, invoices, stock } = require('./queries');
  const { reports } = require('./reports');
  const { printHtml, printToPdf, openInBrowser } = require('./print');
  const { exportBackup, importBackup } = require('./backup');
  const { runSyncNow, getSyncStatus } = require('./syncEngine');

  const modules = { auth, company, cloud, categories, products, customers, invoices, stock, reports };

  // Generic dispatcher: window.api.call('products', 'list', {search: 'milk'})
  ipcMain.handle('api:call', async (event, moduleName, methodName, ...args) => {
    const mod = modules[moduleName];
    if (!mod || typeof mod[methodName] !== 'function') {
      throw new Error(`Unknown API call: ${moduleName}.${methodName}`);
    }
    try {
      // Must await here even though most module methods are synchronous — an un-awaited async
      // method (like cloud.requestKey()) would return its raw pending Promise as `data`, which
      // IPC can't structured-clone across the renderer boundary ("An object could not be
      // cloned"). Awaiting a non-Promise value is a no-op, so this is safe for both.
      const result = await mod[methodName](...args);
      return { ok: true, data: result };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  });

  ipcMain.handle('print:document', async (event, html, paperSize, orientation) => {
    try {
      await printHtml(html, paperSize, orientation);
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  });

  ipcMain.handle('print:save-pdf', async (event, html, paperSize, orientation, suggestedName) => {
    try {
      const buffer = await printToPdf(html, paperSize, orientation);
      // Strip characters Windows/macOS/Linux all disallow in filenames — suggestedName is a
      // free-text invoice title (e.g. "Invoice GST-24-001"), not something already filesystem-safe.
      const safeName = (suggestedName || 'Invoice').replace(/[\\/:*?"<>|]/g, '_');
      const { canceled, filePath } = await dialog.showSaveDialog(mainWindow, {
        title: 'Save as PDF',
        defaultPath: `${safeName}.pdf`,
        filters: [{ name: 'PDF', extensions: ['pdf'] }],
      });
      if (canceled || !filePath) return { ok: false, error: 'Cancelled' };
      fs.writeFileSync(filePath, buffer);
      return { ok: true, path: filePath };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  });

  ipcMain.handle('print:open-in-browser', async (event, html) => {
    try {
      await openInBrowser(html);
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  });

  ipcMain.handle('app:version', () => app.getVersion());

  ipcMain.handle('updates:check', async () => {
    runUpdateCheck(true);
    return { ok: true };
  });

  ipcMain.handle('sync:now', async () => {
    try {
      const result = await runSyncNow();
      return { ok: true, data: result };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  });

  ipcMain.handle('sync:status', async () => {
    try {
      return { ok: true, data: getSyncStatus() };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  });

  ipcMain.handle('backup:export', async (event, password) => {
    const { canceled, filePath } = await dialog.showSaveDialog(mainWindow, {
      title: 'Export Backup',
      defaultPath: `billing-backup-${new Date().toISOString().slice(0, 10)}.db`,
    });
    if (canceled || !filePath) return { ok: false, error: 'Cancelled' };
    try {
      const result = exportBackup(filePath, password);
      return { ok: true, data: { ...result, filePath } };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  });

  ipcMain.handle('company:pick-logo', async () => {
    const { canceled, filePaths } = await dialog.showOpenDialog(mainWindow, {
      title: 'Choose Company Logo',
      properties: ['openFile'],
      filters: [{ name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'webp'] }],
    });
    if (canceled || filePaths.length === 0) return { ok: false, error: 'Cancelled' };
    try {
      // Copy into userData rather than reference the picked file in place — keeps the invoice
      // print template's file:// reference stable even if the original file gets moved/deleted.
      const logoDir = path.join(app.getPath('userData'), 'logo');
      if (!fs.existsSync(logoDir)) fs.mkdirSync(logoDir, { recursive: true });
      const dest = path.join(logoDir, `logo${path.extname(filePaths[0])}`);
      fs.copyFileSync(filePaths[0], dest);
      return { ok: true, data: { logo_path: dest } };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  });

  ipcMain.handle('backup:import', async (event, password) => {
    const { canceled, filePaths } = await dialog.showOpenDialog(mainWindow, {
      title: 'Import Backup',
      properties: ['openFile'],
    });
    if (canceled || filePaths.length === 0) return { ok: false, error: 'Cancelled' };
    try {
      const result = importBackup(filePaths[0], password);
      return { ok: true, data: result };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  });
}
