import { useState } from 'react';
import { api, storeCredentials, clearCredentials } from '../lib/api';

export default function Login({ onSignIn, error, setError }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    if (!username.trim() || !password) return;
    setBusy(true);
    setError('');
    // Sign in optimistically, then verify — storeCredentials happens in onSignIn only after a
    // real successful call, so a wrong password never gets remembered.
    try {
      storeCredentials(username.trim(), password);
      await api.dashboard();
      onSignIn(username.trim(), password);
    } catch (err) {
      clearCredentials();
      setError(err.message || 'Sign-in failed');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="login-screen">
      <form className="login-card" onSubmit={submit} style={{ width: 'min(380px, 90vw)' }}>
        <h1>🧾 Billing Dashboard</h1>
        <p className="text-muted" style={{ textAlign: 'center', marginTop: -10, marginBottom: 18, fontSize: 13 }}>
          Sign in with the same username and password you use on the desktop app — set when you created your account (you can change it anytime in Settings → Cloud Backup & WhatsApp).
        </p>
        <div className="field">
          <label>Username</label>
          <input value={username} onChange={(e) => setUsername(e.target.value)} autoFocus autoCapitalize="none" />
        </div>
        <div className="field">
          <label>Password</label>
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} />
        </div>
        {error && <p className="field-error">{error}</p>}
        <button type="submit" className="btn btn-primary" style={{ width: '100%', justifyContent: 'center', marginTop: 6 }} disabled={busy}>
          {busy ? 'Signing in…' : 'Sign In'}
        </button>
      </form>
    </div>
  );
}
