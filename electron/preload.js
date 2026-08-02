const { contextBridge, ipcRenderer } = require('electron');

// NOTE: Electron sandboxes preload scripts by default (since Electron 20) unless the
// BrowserWindow explicitly sets sandbox:false — its module loader only allows a small built-in
// allowlist (electron, path, fs, etc.), NOT arbitrary relative file requires like
// `require('../package.json')`. That exact mistake here once silently broke preload loading
// entirely in the packaged app (blank screen, since window.api never got created) — confirmed by
// connecting Chrome DevTools Protocol to the packaged renderer and reading the real console error.

// Thin, generic bridge. React calls window.api.call('products', 'list', {...}) and gets
// { ok, data } or { ok:false, error } back — errors never throw across the IPC boundary unexpectedly.
contextBridge.exposeInMainWorld('api', {
  call: (moduleName, methodName, ...args) => ipcRenderer.invoke('api:call', moduleName, methodName, ...args),
  printDocument: (html, paperSize, orientation) => ipcRenderer.invoke('print:document', html, paperSize, orientation),
  savePdf: (html, paperSize, orientation, suggestedName) => ipcRenderer.invoke('print:save-pdf', html, paperSize, orientation, suggestedName),
  openInBrowser: (html) => ipcRenderer.invoke('print:open-in-browser', html),
  pickCompanyLogo: () => ipcRenderer.invoke('company:pick-logo'),
  exportBackup: (password) => ipcRenderer.invoke('backup:export', password),
  importBackup: (password) => ipcRenderer.invoke('backup:import', password),
  syncNow: () => ipcRenderer.invoke('sync:now'),
  syncStatus: () => ipcRenderer.invoke('sync:status'),
  // App version for the footer / About.
  getVersion: () => ipcRenderer.invoke('app:version'),
  // Software update (GitHub Releases via electron-updater).
  checkForUpdates: () => ipcRenderer.invoke('updates:check'),
  // Native-menu → renderer messages. cb receives { type, payload } e.g. { type:'navigate', payload:'/settings/import' }.
  onMenu: (cb) => {
    const handler = (_e, msg) => cb(msg);
    ipcRenderer.on('menu', handler);
    return () => ipcRenderer.removeListener('menu', handler);
  },
  // Update lifecycle events for the in-app banner.
  onUpdateStatus: (cb) => {
    const handler = (_e, msg) => cb(msg);
    ipcRenderer.on('update-status', handler);
    return () => ipcRenderer.removeListener('update-status', handler);
  },
});
