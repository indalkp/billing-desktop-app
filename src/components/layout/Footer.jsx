import { useEffect, useState } from 'react';
import { api } from '../../lib/api';
import { useAuth } from '../../lib/AuthContext';

// Status bar along the bottom — the "standard desktop app" chrome the app was missing. Shows the
// app version, who's signed in, live Cloud Backup status, and a Preview-mode flag, plus a subtle
// notice when a software update is downloading/ready (driven by main.js update-status events).
export function Footer({ company }) {
  const { user, isAdmin } = useAuth();
  const [version, setVersion] = useState('');
  const [sync, setSync] = useState(null);
  const [update, setUpdate] = useState(null);

  useEffect(() => {
    window.api?.getVersion?.().then(setVersion).catch(() => {});
    let unsub;
    if (window.api?.onUpdateStatus) unsub = window.api.onUpdateStatus(setUpdate);
    return () => { if (unsub) unsub(); };
  }, []);

  useEffect(() => {
    let alive = true;
    async function tick() {
      try { const s = await api.sync.status(); if (alive) setSync(s); } catch (e) { /* ignore */ }
    }
    tick();
    const id = setInterval(tick, 30000);
    return () => { alive = false; clearInterval(id); };
  }, []);

  const backupText = !sync ? '—'
    : sync.pendingCount > 0 ? `Cloud: ${sync.pendingCount} pending`
    : sync.lastSyncAt ? 'Cloud: up to date'
    : 'Cloud: off';

  const updateText = update && update.status === 'downloading' ? `Updating ${update.info?.percent ?? 0}%`
    : update && update.status === 'downloaded' ? 'Update ready — restart to install'
    : update && update.status === 'available' ? 'Update available…'
    : null;

  return (
    <footer className="app-footer">
      <span>GST Billing v{version || '—'}</span>
      <span className="footer-sep">·</span>
      <span>{user?.username} ({isAdmin ? 'Admin' : 'Staff'})</span>
      {company?.is_preview_mode && <><span className="footer-sep">·</span><span className="footer-warn">Preview Mode</span></>}
      <span className="footer-spacer" />
      {updateText && <span className="footer-warn">{updateText}</span>}
      {updateText && <span className="footer-sep">·</span>}
      <span>{backupText}</span>
    </footer>
  );
}
