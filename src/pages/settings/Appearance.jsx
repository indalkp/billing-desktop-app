import { useState } from 'react';
import { api } from '../../lib/api';
import { useToast } from '../../components/ui/Toast';
import { useTheme, availableThemes, DEFAULT_THEME_ID } from '../../lib/theme';
import { Button } from '../../components/ui/Button';
import { Field } from '../../components/ui/Field';

// Settings → Appearance. Pick the colour theme + light/dark, or build a custom palette. Changes
// apply live (the whole app recolours immediately) and are saved onto the company row so they
// persist and sync. The Suryaan house theme only appears for Suryaan Enterprises (see theme.jsx).
export default function Appearance({ company, onSaved }) {
  const toast = useToast();
  const { themeId, mode, custom, setTheme } = useTheme();
  const [saving, setSaving] = useState(false);
  const options = [...availableThemes(company?.name), { id: 'custom', name: 'Custom (build your own)' }];
  const cust = custom || { primary: '#F97316', surface: '#FFFFFF', bg: '#FAFAF9', text: '#0C0A09' };

  function pick(id) { setTheme({ themeId: id, custom: id === 'custom' ? cust : custom }); }
  function toggleMode() { setTheme({ mode: mode === 'dark' ? 'light' : 'dark' }); }
  function setCustom(field, value) { setTheme({ themeId: 'custom', custom: { ...cust, [field]: value } }); }

  async function save() {
    setSaving(true);
    try {
      const updated = await api.company.update({
        theme_id: themeId,
        theme_mode: mode,
        custom_theme_json: themeId === 'custom' ? JSON.stringify(cust) : null,
      });
      onSaved?.(updated);
      toast.success('Appearance saved');
    } catch (e) {
      toast.error(e.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div>
      <div className="page-header"><h1>Appearance</h1></div>
      <p className="text-muted" style={{ marginTop: -8, marginBottom: 14, fontSize: 12.5 }}>
        Choose your app colours. Changes preview live; click Save to keep them.
      </p>

      <div className="card mb-1" style={{ maxWidth: 560 }}>
        <p className="card-title">Colour Theme</p>
        <div className="flex-row" style={{ flexWrap: 'wrap', gap: 8 }}>
          {options.map((o) => (
            <Button key={o.id} size="sm" variant={themeId === o.id ? 'primary' : 'secondary'} onClick={() => pick(o.id)}>{o.name}</Button>
          ))}
        </div>

        <Field label="Mode" >
          <label className="flex-row" style={{ gap: 8, alignItems: 'center' }}>
            <input type="checkbox" checked={mode === 'dark'} onChange={toggleMode} />
            <span>Dark mode</span>
          </label>
        </Field>

        {themeId === 'custom' && (
          <div className="form-grid" style={{ marginTop: 8 }}>
            {[['primary', 'Primary / Accent'], ['surface', 'Surface (cards)'], ['bg', 'Background'], ['text', 'Text']].map(([f, label]) => (
              <Field key={f} label={label}>
                <div className="flex-row" style={{ alignItems: 'center' }}>
                  <input type="color" value={cust[f] || '#000000'} onChange={(e) => setCustom(f, e.target.value)} style={{ width: 44, height: 34, padding: 0, border: 'none', background: 'none' }} />
                  <input value={cust[f] || ''} onChange={(e) => setCustom(f, e.target.value)} style={{ maxWidth: 120 }} />
                </div>
              </Field>
            ))}
          </div>
        )}

        <Button onClick={save} disabled={saving} style={{ marginTop: 10 }}>{saving ? 'Saving…' : 'Save'}</Button>
      </div>

      <div className="card" style={{ maxWidth: 560 }}>
        <p className="card-title">Preview</p>
        <p className="text-muted" style={{ fontSize: 12.5 }}>This is a sample card. Buttons and highlights use your theme colour.</p>
        <div className="flex-row">
          <Button size="sm">Primary</Button>
          <Button size="sm" variant="secondary">Secondary</Button>
        </div>
      </div>
    </div>
  );
}
