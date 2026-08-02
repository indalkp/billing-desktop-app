import { useState } from 'react';
import { api } from '../../lib/api';
import { useToast } from '../../components/ui/Toast';
import { Button } from '../../components/ui/Button';
import { Field } from '../../components/ui/Field';

export default function BackupRestore() {
  const toast = useToast();
  const [exportPassword, setExportPassword] = useState('');
  const [importPassword, setImportPassword] = useState('');
  const [busy, setBusy] = useState(false);

  async function doExport() {
    setBusy(true);
    try {
      const res = await api.backup.export(exportPassword || undefined);
      if (res.ok) toast.success(`Backup saved to ${res.data.filePath}${res.data.encrypted ? ' (password protected)' : ''}`);
      else if (res.error !== 'Cancelled') toast.error(res.error);
    } finally {
      setBusy(false);
    }
  }

  async function doImport() {
    if (!confirm('Importing will overwrite your current data. A safety copy of the current database is kept automatically. Continue?')) return;
    setBusy(true);
    try {
      const res = await api.backup.import(importPassword || undefined);
      if (res.ok) toast.success('Backup restored. Please restart the app for changes to take effect.');
      else if (res.error !== 'Cancelled') toast.error(res.error);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <div className="page-header"><h1>Manual Backup (file on this PC)</h1></div>
      <p className="text-muted" style={{ marginTop: -8, marginBottom: 14, fontSize: 12.5 }}>
        Saves a single backup file of all your data onto this computer, that you can restore later or move to another PC. This is separate from <strong>Cloud Backup</strong> (Settings → Cloud Backup), which backs up online automatically — for full safety, use both.
      </p>
      <div className="form-grid">
        <div className="card">
          <p className="card-title">Export Backup</p>
          <Field label="Optional password (leave blank for none)">
            <input type="password" value={exportPassword} onChange={(e) => setExportPassword(e.target.value)} />
          </Field>
          <Button onClick={doExport} disabled={busy}>Export Backup</Button>
        </div>
        <div className="card">
          <p className="card-title">Import Backup</p>
          <Field label="Password (only if the backup file is password-protected)">
            <input type="password" value={importPassword} onChange={(e) => setImportPassword(e.target.value)} />
          </Field>
          <Button variant="danger" onClick={doImport} disabled={busy}>Import Backup</Button>
        </div>
      </div>
    </div>
  );
}
