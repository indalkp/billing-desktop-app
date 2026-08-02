import { useState } from 'react';
import { api } from '../../lib/api';
import { useToast } from '../ui/Toast';

// Gates entry into the whole Settings section behind the admin PIN — not just individual
// controls within an already-visible page. `unlocked`/`onUnlock` are lifted to App.jsx so the
// gate stays open while navigating between settings pages, but resets on every fresh login.
export function SettingsGate({ unlocked, onUnlock, children }) {
  const toast = useToast();
  const [pin, setPin] = useState('');
  const [checking, setChecking] = useState(false);

  if (unlocked) return children;

  async function submit(e) {
    e.preventDefault();
    setChecking(true);
    try {
      const ok = await api.auth.verifyAnyAdminPin(pin);
      if (ok) onUnlock();
      else {
        toast.error('Incorrect PIN');
        setPin('');
      }
    } finally {
      setChecking(false);
    }
  }

  return (
    <div className="login-screen" style={{ minHeight: 300 }}>
      <form className="login-card" onSubmit={submit} style={{ width: 320 }}>
        <h1>🔒 Settings</h1>
        <p className="text-muted" style={{ textAlign: 'center', fontSize: 13, marginTop: -6, marginBottom: 14 }}>
          Enter an admin PIN or Password to continue.
        </p>
        <div className="field">
          <label>Admin PIN or Password</label>
          <input
            type="password"
            value={pin}
            onChange={(e) => setPin(e.target.value)}
            autoFocus
          />
        </div>
        <button type="submit" className="btn btn-primary" style={{ width: '100%', justifyContent: 'center' }} disabled={checking || pin.length === 0}>
          {checking ? 'Checking…' : 'Unlock'}
        </button>
      </form>
    </div>
  );
}
