import { useState } from 'react';
import { api } from '../../lib/api';
import { useToast } from '../../components/ui/Toast';
import { useAuth } from '../../lib/AuthContext';
import { Button } from '../../components/ui/Button';
import { Field } from '../../components/ui/Field';

// "WhatsApp" screen — split out of the old combined "Cloud Backup & WhatsApp" page. Just the
// WhatsApp delivery configuration, with a plain explanation of how sending works so the automatic
// vs manual behaviour isn't a mystery.
export default function WhatsApp({ company, onSaved }) {
  const toast = useToast();
  const { isAdmin } = useAuth();
  const [whatsappMode, setWhatsappMode] = useState(company?.whatsapp_mode || 'self_hosted_bridge');
  const [apiKey, setApiKey] = useState(company?.whatsapp_api_key || '');
  const [apiUrl, setApiUrl] = useState(company?.whatsapp_api_url || '');
  const [saving, setSaving] = useState(false);

  async function save() {
    setSaving(true);
    try {
      const updated = await api.company.update({
        whatsapp_mode: whatsappMode,
        whatsapp_api_key: apiKey,
        whatsapp_api_url: apiUrl,
      });
      onSaved?.(updated);
      toast.success('WhatsApp settings saved');
    } catch (e) {
      toast.error(e.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div>
      <div className="page-header"><h1>WhatsApp</h1></div>
      <div className="card mb-1" style={{ maxWidth: 560, marginBottom: 16 }}>
        <p className="card-title">How WhatsApp sending works</p>
        <p className="text-muted" style={{ fontSize: 12.5 }}>
          When set up, a new invoice is <strong>sent automatically</strong> to the customer's WhatsApp (if they have a mobile number on file) — you don't have to click anything. You can also re-send manually from the invoice screen or a customer's page. Setting this up is optional; billing works without it.
        </p>
      </div>

      <div className="card" style={{ maxWidth: 560 }}>
        <p className="card-title">Delivery Provider</p>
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
          <input value={apiUrl} onChange={(e) => setApiUrl(e.target.value)} disabled={!isAdmin} placeholder="http://localhost:3001/send" />
        </Field>
        <Button onClick={save} disabled={saving || !isAdmin}>Save</Button>
      </div>
    </div>
  );
}
