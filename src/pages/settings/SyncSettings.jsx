import { useEffect, useState } from 'react';
import { api } from '../../lib/api';
import { useToast } from '../../components/ui/Toast';
import { useAuth } from '../../lib/AuthContext';
import { Button } from '../../components/ui/Button';
import { Field } from '../../components/ui/Field';
import { InfoTip } from '../../components/ui/InfoTip';
import { Badge } from '../../components/ui/Badge';
import { formatDate } from '../../lib/formatters';

// Deliberately no "Google Sheets" / "Apps Script" wording anywhere in the default view — that's
// internal plumbing a normal user never needs to know about, the same way no ordinary app tells
// you what database it runs on. Only the collapsed Advanced section (for support/troubleshooting)
// still shows the raw technical values.
const MOBILE_DASHBOARD_URL = 'https://indalkp.github.io/gst-billing-app-pwa/';
// Fixed, publicly-shareable sign-in for the one static Demo Showcase sheet — intentionally simple
// since this is meant to be shown to prospects freely, not a real customer's credentials.
const PREVIEW_MOBILE_USERNAME = 'demo';
const PREVIEW_MOBILE_PASSWORD = 'demo1234';

export default function SyncSettings({ company, onSaved }) {
  const toast = useToast();
  const { isAdmin } = useAuth();
  const [webhookUrl, setWebhookUrl] = useState(company?.apps_script_webhook_url || '');
  const [whatsappMode, setWhatsappMode] = useState(company?.whatsapp_mode || 'self_hosted_bridge');
  const [apiKey, setApiKey] = useState(company?.whatsapp_api_key || '');
  const [apiUrl, setApiUrl] = useState(company?.whatsapp_api_url || '');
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
    const res = await api.sync.status();
    setStatus(res);
  }

  useEffect(() => {
    loadStatus();
  }, []);

  async function activateCloud() {
    setActivating(true);
    try {
      const updated = await api.cloud.activate(productKey);
      onSaved?.(updated);
      toast.success('Registration key saved — activating Cloud Backup…');
      await api.sync.now();
      await loadStatus();
    } catch (e) {
      toast.error(e.message);
    } finally {
      setActivating(false);
    }
  }

  async function requestKey() {
    setRequestingKey(true);
    try {
      await api.cloud.requestKey();
      toast.success("Request sent — you'll receive your Registration Key separately.");
    } catch (e) {
      toast.error(e.message);
    } finally {
      setRequestingKey(false);
    }
  }

  async function saveMobileCredentials() {
    setSavingMobileCreds(true);
    try {
      const updated = await api.cloud.setMobileCredentials({ username: mobileUsername, password: mobilePassword });
      onSaved?.(updated);
      setMobilePassword('');
      toast.success('Mobile sign-in saved');
    } catch (e) {
      toast.error(e.message);
    } finally {
      setSavingMobileCreds(false);
    }
  }

  async function switchToReal() {
    setSwitching(true);
    try {
      await api.auth.resetToRealAccount();
      window.location.reload();
    } catch (e) {
      toast.error(e.message);
      setSwitching(false);
    }
  }

  async function save() {
    setSaving(true);
    try {
      const updated = await api.company.update({
        apps_script_webhook_url: webhookUrl,
        whatsapp_mode: whatsappMode,
        whatsapp_api_key: apiKey,
        whatsapp_api_url: apiUrl,
      });
      onSaved?.(updated);
      toast.success('Settings saved');
    } catch (e) {
      toast.error(e.message);
    } finally {
      setSaving(false);
    }
  }

  async function syncNow() {
    setSyncing(true);
    try {
      const result = await api.sync.now();
      if (result.ok) toast.success('Backup complete');
      else toast.error(result.reason || 'Backup could not complete — will retry automatically');
      await loadStatus();
    } catch (e) {
      toast.error(e.message);
    } finally {
      setSyncing(false);
    }
  }

  return (
    <div>
      <div className="page-header"><h1>Cloud Backup & WhatsApp</h1></div>

      {company?.is_preview_mode && (
        <div className="card mb-1" style={{ maxWidth: 560, marginBottom: 16 }}>
          <p className="card-title">Preview Mode</p>
          <p className="text-muted" style={{ fontSize: 12.5 }}>
            You're exploring with sample data. See the same data on your phone, then switch to your real business whenever you're ready — nothing here is real yet.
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
          <p className="text-muted" style={{ fontSize: 12 }}>
            This really does sync live, on purpose — add a product or customer here, then check the Mobile Dashboard a minute later (or tap "Back Up Now" below) and you'll see it appear there too. It's the same shared demo sheet for everyone previewing, so treat it as a sandbox, not private data — switch to your real business below whenever you're ready for your own private Cloud Backup.
          </p>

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
            If you didn't activate Cloud Backup when you created your account, enter the Registration Key you received by email here. Local billing works fully without it.
          </p>
          <Field label="Registration Key">
            <input value={productKey} onChange={(e) => setProductKey(e.target.value)} placeholder="e.g. A1B2-C3D4-E5F6" disabled={!isAdmin} />
          </Field>
          {isAdmin ? (
            <div className="flex-row">
              <Button size="sm" onClick={activateCloud} disabled={activating || !productKey.trim()}>
                {activating ? 'Activating…' : 'Activate Cloud Backup'}
              </Button>
              <Button size="sm" variant="secondary" onClick={requestKey} disabled={requestingKey}>
                {requestingKey ? 'Requesting…' : "Don't have a key? Request one"}
              </Button>
            </div>
          ) : (
            <p className="text-muted" style={{ fontSize: 12.5 }}>Only an Admin can activate Cloud Backup.</p>
          )}
          {company?.product_key && (
            <p className="text-muted" style={{ fontSize: 12, marginTop: 8 }}>A key has been submitted and is being verified — this can take up to a minute.</p>
          )}
          {status?.lastRegistrationError && (
            <p className="field-error" style={{ marginTop: 8 }}>{status.lastRegistrationError}</p>
          )}
        </div>
      )}

      {!company?.is_preview_mode && company?.client_registered && (
        <div className="card mb-1" style={{ maxWidth: 560, marginBottom: 16 }}>
          <p className="card-title">Mobile Dashboard Sign-in</p>
          <p className="text-muted" style={{ fontSize: 12.5 }}>
            By default this is the same username and password you use to sign into the desktop app (set when you created your account). Change it here if you'd like a different one for the mobile dashboard at {MOBILE_DASHBOARD_URL}.
          </p>
          {isAdmin ? (
            <>
              <Field label="Username">
                <input value={mobileUsername} onChange={(e) => setMobileUsername(e.target.value)} placeholder="e.g. your business name" />
              </Field>
              <Field label={company?.mobile_username ? 'New Password (leave blank to keep current)' : 'Password (min 6 characters)'}>
                <input type="password" value={mobilePassword} onChange={(e) => setMobilePassword(e.target.value)} />
              </Field>
              <Button size="sm" onClick={saveMobileCredentials} disabled={savingMobileCreds || !mobileUsername.trim() || !mobilePassword}>
                {savingMobileCreds ? 'Saving…' : 'Save Mobile Sign-in'}
              </Button>
              {company?.mobile_username && <p className="text-muted" style={{ fontSize: 12, marginTop: 8 }}>Currently set for username: {company.mobile_username}</p>}
            </>
          ) : (
            <p className="text-muted" style={{ fontSize: 12.5 }}>Only an Admin can change mobile sign-in.</p>
          )}
        </div>
      )}

      <div className="card mb-1" style={{ maxWidth: 560, marginBottom: 16 }}>
        <p className="card-title">Cloud Backup <InfoTip term="sync_status" /></p>

        {status?.needsAttention && (
          <div className="setup-banner" style={{ marginBottom: 12 }}>
            <span>⚠ Cloud backup needs attention — it hasn't completed successfully in a while. Your data is safe locally either way.</span>
          </div>
        )}

        <div className="flex-row" style={{ marginBottom: 10 }}>
          {status && (
            status.pendingCount > 0
              ? <Badge variant="warning">{status.pendingCount} pending</Badge>
              : <Badge variant="success">Up to date</Badge>
          )}
          <span className="text-muted" style={{ fontSize: 12.5 }}>
            Last backed up: {status?.lastSyncAt ? formatDate(status.lastSyncAt) : 'never'}
          </span>
          <Button size="sm" variant="secondary" onClick={syncNow} disabled={syncing}>
            {syncing ? 'Backing up…' : 'Back Up Now'}
          </Button>
        </div>
        <p className="text-muted" style={{ fontSize: 12.5 }}>
          Your sales, stock, and customer data are automatically backed up to the cloud every minute whenever you're online — nothing is lost if you're offline, it just catches up once you're back.
        </p>

        {isAdmin && (
          <>
            <button
              className="btn btn-ghost btn-sm mt-1"
              onClick={() => setShowAdvanced((v) => !v)}
              style={{ paddingLeft: 0 }}
            >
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
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => { navigator.clipboard.writeText(company.client_id); toast.success('Copied'); }}
                      >
                        Copy
                      </Button>
                    </div>
                  </Field>
                )}
                <p className="text-muted" style={{ fontSize: 12 }}>These technical values are only needed if support asks for them, or to set up the mobile dashboard.</p>
                <Button size="sm" onClick={save} disabled={saving}>Save Advanced Settings</Button>
              </div>
            )}
          </>
        )}
      </div>

      <div className="card" style={{ maxWidth: 560 }}>
        <p className="card-title">WhatsApp Delivery (automatic, no manual click either way)</p>
        <Field label="Provider">
          <select value={whatsappMode} onChange={(e) => setWhatsappMode(e.target.value)} disabled={!isAdmin}>
            <option value="self_hosted_bridge">Self-hosted bridge (free, e.g. Baileys/WPPConnect)</option>
            <option value="cloud_api">Meta WhatsApp Cloud API (official, paid beyond free allowance)</option>
          </select>
        </Field>
        {!isAdmin && <p className="text-muted" style={{ fontSize: 12.5 }}>Only an Admin can change the WhatsApp provider.</p>}
        <Field label="API Key">
          <input value={apiKey} onChange={(e) => setApiKey(e.target.value)} disabled={!isAdmin} />
        </Field>
        <Field label="API / Bridge URL">
          <input value={apiUrl} onChange={(e) => setApiUrl(e.target.value)} disabled={!isAdmin} />
        </Field>
        <Button onClick={save} disabled={saving}>Save</Button>
      </div>
    </div>
  );
}
