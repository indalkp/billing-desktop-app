import { useEffect, useState } from 'react';
import { api } from '../../lib/api';
import { useToast } from '../../components/ui/Toast';
import { useAuth } from '../../lib/AuthContext';
import { Button } from '../../components/ui/Button';
import { Field } from '../../components/ui/Field';
import { InfoTip } from '../../components/ui/InfoTip';
import { Badge } from '../../components/ui/Badge';
import { formatDate } from '../../lib/formatters';

// "Cloud Backup" screen — split out of the old combined "Cloud Backup & WhatsApp" page so each
// does one thing clearly. This is the *automatic online* backup (and the phone dashboard). It is
// deliberately kept separate from Settings → Manual Backup, which is a one-off file you save to
// this PC. The intro below spells out that difference so a non-technical owner isn't confused.
const MOBILE_DASHBOARD_URL = 'https://indalkp.github.io/gst-billing-app-pwa/';
const PREVIEW_MOBILE_USERNAME = 'demo';
const PREVIEW_MOBILE_PASSWORD = 'demo1234';

export default function CloudBackup({ company, onSaved }) {
  const toast = useToast();
  const { isAdmin } = useAuth();
  const [webhookUrl, setWebhookUrl] = useState(company?.apps_script_webhook_url || '');
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState(null);
  const [syncing, setSyncing] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [productKey, setProductKey] = useState('');
  const [activating, setActivating] = useState(false);
  const [confirmingSwitch, setConfirmingSwitch] = useState(false);
  const [switching, setSwitching] = useState(false);
  const [requestingKey, setRequestingKey] = useState(false);
  const [mobileUsername, setMobileUsername] = useState(company?.mobile_username || '');
  const [mobilePassword, setMobilePassword] = useState('');
  const [savingMobileCreds, setSavingMobileCreds] = useState(false);

  async function loadStatus() {
    setStatus(await api.sync.status());
  }
  useEffect(() => { loadStatus(); }, []);

  async function activateCloud() {
    setActivating(true);
    try {
      const updated = await api.cloud.activate(productKey);
      onSaved?.(updated);
      toast.success('Registration key saved — activating Cloud Backup…');
      await api.sync.now();
      await loadStatus();
    } catch (e) { toast.error(e.message); } finally { setActivating(false); }
  }

  async function requestKey() {
    setRequestingKey(true);
    try {
      await api.cloud.requestKey();
      toast.success("Request sent — you'll receive your Registration Key separately.");
    } catch (e) { toast.error(e.message); } finally { setRequestingKey(false); }
  }

  async function saveMobileCredentials() {
    setSavingMobileCreds(true);
    try {
      const updated = await api.cloud.setMobileCredentials({ username: mobileUsername, password: mobilePassword });
      onSaved?.(updated);
      setMobilePassword('');
      toast.success('Mobile sign-in saved');
    } catch (e) { toast.error(e.message); } finally { setSavingMobileCreds(false); }
  }

  async function switchToReal() {
    setSwitching(true);
    try {
      await api.auth.resetToRealAccount();
      window.location.reload();
    } catch (e) { toast.error(e.message); setSwitching(false); }
  }

  async function saveAdvanced() {
    setSaving(true);
    try {
      const updated = await api.company.update({ apps_script_webhook_url: webhookUrl });
      onSaved?.(updated);
      toast.success('Saved');
    } catch (e) { toast.error(e.message); } finally { setSaving(false); }
  }

  async function syncNow() {
    setSyncing(true);
    try {
      const result = await api.sync.now();
      if (result.ok) toast.success('Backup complete');
      else toast.error(result.reason || 'Backup could not complete — will retry automatically');
      await loadStatus();
    } catch (e) { toast.error(e.message); } finally { setSyncing(false); }
  }

  return (
    <div>
      <div className="page-header"><h1>Cloud Backup</h1></div>
      <div className="card mb-1" style={{ maxWidth: 560, marginBottom: 16 }}>
        <p className="card-title">What is Cloud Backup?</p>
        <p className="text-muted" style={{ fontSize: 12.5 }}>
          Cloud Backup keeps a live online copy of your sales, stock and customer data — automatically, every minute you're online — so nothing is lost even if this computer fails. It also powers a <strong>phone dashboard</strong> where you can view your business from anywhere.
          It's optional; local billing works fully without it. This is different from <strong>Manual Backup</strong> (Settings → Manual Backup), which is a one-off file you save on this PC.
        </p>
      </div>

      {company?.is_preview_mode && (
        <div className="card mb-1" style={{ maxWidth: 560, marginBottom: 16 }}>
          <p className="card-title">Preview Mode</p>
          <p className="text-muted" style={{ fontSize: 12.5 }}>
            You're exploring with sample data. See the same data on your phone, then switch to your real business whenever you're ready.
          </p>
          <Field label="Mobile Dashboard">
            <div className="flex-row">
              <input value={MOBILE_DASHBOARD_URL} readOnly onFocus={(e) => e.target.select()} />
              <Button size="sm" variant="secondary" onClick={() => { navigator.clipboard.writeText(MOBILE_DASHBOARD_URL); toast.success('Copied'); }}>Copy</Button>
            </div>
          </Field>
          <Field label="Sign in with">
            <div className="flex-row" style={{ flexWrap: 'wrap' }}>
              <span>Username: <strong>{PREVIEW_MOBILE_USERNAME}</strong></span>
              <span>Password: <strong>{PREVIEW_MOBILE_PASSWORD}</strong></span>
              <Button size="sm" variant="secondary" onClick={() => { navigator.clipboard.writeText(`${PREVIEW_MOBILE_USERNAME} / ${PREVIEW_MOBILE_PASSWORD}`); toast.success('Copied'); }}>Copy</Button>
            </div>
          </Field>
          {isAdmin && (
            <div className="mt-1">
              {!confirmingSwitch ? (
                <Button size="sm" variant="secondary" onClick={() => setConfirmingSwitch(true)}>Switch to real business data</Button>
              ) : (
                <div className="setup-banner">
                  <span>This clears all sample data and starts a fresh real account. This cannot be undone. Continue?</span>
                  <div className="flex-row mt-1">
                    <Button size="sm" onClick={switchToReal} disabled={switching}>{switching ? 'Switching…' : 'Yes, switch to real data'}</Button>
                    <Button size="sm" variant="secondary" onClick={() => setConfirmingSwitch(false)} disabled={switching}>Cancel</Button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {!company?.is_preview_mode && !company?.client_registered && (
        <div className="card mb-1" style={{ maxWidth: 560, marginBottom: 16 }}>
          <p className="card-title">Activate Cloud Backup <InfoTip term="sync_status" /></p>
          <p className="text-muted" style={{ fontSize: 12.5 }}>
            Enter the Registration Key you received by email. Local billing works fully without it.
          </p>
          <Field label="Registration Key">
            <input value={productKey} onChange={(e) => setProductKey(e.target.value)} placeholder="e.g. A1B2-C3D4-E5F6" disabled={!isAdmin} />
          </Field>
          {isAdmin ? (
            <div className="flex-row">
              <Button size="sm" onClick={activateCloud} disabled={activating || !productKey.trim()}>{activating ? 'Activating…' : 'Activate Cloud Backup'}</Button>
              <Button size="sm" variant="secondary" onClick={requestKey} disabled={requestingKey}>{requestingKey ? 'Requesting…' : "Don't have a key? Request one"}</Button>
            </div>
          ) : (
            <p className="text-muted" style={{ fontSize: 12.5 }}>Only an Admin can activate Cloud Backup.</p>
          )}
          {status?.lastRegistrationError && <p className="field-error" style={{ marginTop: 8 }}>{status.lastRegistrationError}</p>}
        </div>
      )}

      {!company?.is_preview_mode && company?.client_registered && (
        <div className="card mb-1" style={{ maxWidth: 560, marginBottom: 16 }}>
          <p className="card-title">Mobile Dashboard Sign-in</p>
          <p className="text-muted" style={{ fontSize: 12.5 }}>
            By default this is the same username and password you use for the desktop app. Change it here for a different mobile-dashboard login at {MOBILE_DASHBOARD_URL}.
          </p>
          {isAdmin ? (
            <>
              <Field label="Username"><input value={mobileUsername} onChange={(e) => setMobileUsername(e.target.value)} /></Field>
              <Field label={company?.mobile_username ? 'New Password (leave blank to keep current)' : 'Password (min 6 characters)'}>
                <input type="password" value={mobilePassword} onChange={(e) => setMobilePassword(e.target.value)} />
              </Field>
              <Button size="sm" onClick={saveMobileCredentials} disabled={savingMobileCreds || !mobileUsername.trim() || !mobilePassword}>
                {savingMobileCreds ? 'Saving…' : 'Save Mobile Sign-in'}
              </Button>
            </>
          ) : (
            <p className="text-muted" style={{ fontSize: 12.5 }}>Only an Admin can change mobile sign-in.</p>
          )}
        </div>
      )}

      <div className="card" style={{ maxWidth: 560 }}>
        <p className="card-title">Backup Status <InfoTip term="sync_status" /></p>
        {status?.needsAttention && (
          <div className="setup-banner" style={{ marginBottom: 12 }}>
            <span>⚠ Cloud backup needs attention — it hasn't completed successfully in a while. Your data is safe locally either way.</span>
          </div>
        )}
        <div className="flex-row" style={{ marginBottom: 10 }}>
          {status && (status.pendingCount > 0
            ? <Badge variant="warning">{status.pendingCount} pending</Badge>
            : <Badge variant="success">Up to date</Badge>)}
          <span className="text-muted" style={{ fontSize: 12.5 }}>Last backed up: {status?.lastSyncAt ? formatDate(status.lastSyncAt) : 'never'}</span>
          <Button size="sm" variant="secondary" onClick={syncNow} disabled={syncing}>{syncing ? 'Backing up…' : 'Back Up Now'}</Button>
        </div>
        <p className="text-muted" style={{ fontSize: 12.5 }}>
          Backs up automatically every minute you're online. Offline changes catch up once you're back.
        </p>
        {isAdmin && (
          <>
            <button className="btn btn-ghost btn-sm mt-1" onClick={() => setShowAdvanced((v) => !v)} style={{ paddingLeft: 0 }}>
              {showAdvanced ? '▾' : '▸'} Advanced (technical, for support only)
            </button>
            {showAdvanced && (
              <div className="mt-1">
                <Field label="Backup Service URL">
                  <input value={webhookUrl} onChange={(e) => setWebhookUrl(e.target.value)} placeholder="https://script.google.com/macros/s/.../exec" />
                </Field>
                {company?.client_id && (
                  <Field label="Account ID">
                    <div className="flex-row">
                      <input value={company.client_id} readOnly onFocus={(e) => e.target.select()} />
                      <Button size="sm" variant="secondary" onClick={() => { navigator.clipboard.writeText(company.client_id); toast.success('Copied'); }}>Copy</Button>
                    </div>
                  </Field>
                )}
                <Button size="sm" onClick={saveAdvanced} disabled={saving}>Save Advanced Settings</Button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
