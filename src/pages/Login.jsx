import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { useAuth } from '../lib/AuthContext';
import { useI18n } from '../lib/i18n';
import { useToast } from '../components/ui/Toast';
import ForgotPassword from './ForgotPassword.jsx';

export default function Login() {
  const { login, user } = useAuth();
  const { t } = useI18n();
  const toast = useToast();
  const [users, setUsers] = useState([]);
  const [selectedUsername, setSelectedUsername] = useState('');
  const [pin, setPin] = useState('');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [forgotOpen, setForgotOpen] = useState(false);

  useEffect(() => {
    api.auth.listUsers().then((list) => {
      setUsers(list);
      if (list.length > 0) setSelectedUsername(user?.username || list[0].username);
    });
  }, [user]);

  const selectedUser = users.find((u) => u.username === selectedUsername);
  const isAdminUser = selectedUser?.role === 'admin';

  function onSelectUser(username) {
    setSelectedUsername(username);
    setPin('');
    setPassword('');
    setIdentifier(username);
  }

  async function submit(identifierValue, secretValue) {
    if (!identifierValue || !secretValue) return;
    setBusy(true);
    try {
      const result = await api.auth.login(identifierValue, secretValue);
      if (result.success) {
        login(result.user);
      } else {
        toast.error(result.error || 'Login failed');
        setPin('');
        setPassword('');
      }
    } catch (e) {
      toast.error(e.message);
      setPin('');
      setPassword('');
    } finally {
      setBusy(false);
    }
  }

  function pressDigit(d) {
    if (busy) return;
    const next = (pin + d).slice(0, 6);
    setPin(next);
    if (next.length === 4) submit(selectedUsername, next);
  }

  function submitAdminForm(e) {
    e.preventDefault();
    submit((identifier || selectedUsername).trim(), password);
  }

  return (
    <div className="login-screen">
      <div className="login-card">
        <h1>🧾 {t('app_name')}</h1>
        <div className="field">
          <label>{t('select_user')}</label>
          <select value={selectedUsername} onChange={(e) => onSelectUser(e.target.value)}>
            {users.map((u) => (
              <option key={u.id} value={u.username}>
                {u.username} ({u.role})
              </option>
            ))}
          </select>
        </div>

        {isAdminUser ? (
          <form onSubmit={submitAdminForm}>
            <div className="field">
              <label>Username, Email, or Mobile</label>
              <input
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder={selectedUsername}
                autoFocus
              />
            </div>
            <div className="field">
              <label>Password</label>
              <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} />
            </div>
            <button type="submit" className="btn btn-primary" style={{ width: '100%', justifyContent: 'center' }} disabled={busy || !password}>
              {busy ? 'Signing in…' : 'Sign In'}
            </button>
            <button type="button" className="btn btn-ghost btn-sm" style={{ width: '100%', justifyContent: 'center', marginTop: 6 }} onClick={() => setForgotOpen(true)}>
              Forgot Password?
            </button>
          </form>
        ) : (
          <>
            <div className="field">
              <label>{t('enter_pin')}</label>
              <div className="pin-dots">
                {[0, 1, 2, 3].map((i) => (
                  <div key={i} className={`pin-dot ${pin.length > i ? 'filled' : ''}`} />
                ))}
              </div>
            </div>
            <div className="pin-pad">
              {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
                <button key={d} onClick={() => pressDigit(d)} disabled={busy}>
                  {d}
                </button>
              ))}
              <button onClick={() => setPin('')} disabled={busy}>C</button>
              <button onClick={() => pressDigit('0')} disabled={busy}>0</button>
              <button onClick={() => setPin(pin.slice(0, -1))} disabled={busy}>⌫</button>
            </div>
          </>
        )}
      </div>
      {forgotOpen && (
        <ForgotPassword
          username={isAdminUser ? selectedUsername : ''}
          onClose={() => setForgotOpen(false)}
          onDone={() => { setForgotOpen(false); setPassword(''); }}
        />
      )}
    </div>
  );
}
