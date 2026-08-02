import { useState } from 'react';
import { api } from '../lib/api';
import { useAuth } from '../lib/AuthContext';
import { useI18n } from '../lib/i18n';
import { useToast } from '../components/ui/Toast';
import { INDIAN_STATES } from '../lib/gstCalc';
import { SECURITY_QUESTIONS } from '../lib/securityQuestions';

// First-run only: shown instead of Login when this install has no users yet. First asks whether
// to start with real business data or preview with sample data. Real setup is now a TWO-STEP
// wizard: Step 1 = Business Details, Step 2 = Your Login + password-recovery security questions
// (+ optional Cloud Backup). Splitting it keeps the very first screen short and less intimidating.
//
// The Admin login (Username+Password) also doubles as the Mobile Dashboard/cloud login by default
// (see cloud.setMobileCredentials in electron/queries.js). Business Name/Address/Mobile/Email/State
// are all required — Mobile/Email double as alternate sign-in identifiers, and a blank Business
// Name previously stalled Cloud Backup activation (syncClientRegistration in syncEngine.js).
export default function CreateAccount({ onCreated }) {
  const { login } = useAuth();
  const { t } = useI18n();
  const toast = useToast();
  const [mode, setMode] = useState(null); // null | 'real' | 'preview'
  const [step, setStep] = useState(1); // 1 = business details, 2 = login + recovery

  const [businessName, setBusinessName] = useState('');
  const [address, setAddress] = useState('');
  const [mobile, setMobile] = useState('');
  const [email, setEmail] = useState('');
  const [state, setState] = useState('');

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [q1, setQ1] = useState(SECURITY_QUESTIONS[0]);
  const [a1, setA1] = useState('');
  const [q2, setQ2] = useState(SECURITY_QUESTIONS[1]);
  const [a2, setA2] = useState('');

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  // Inline Cloud Backup activation — optional, but no longer a separate trip to Settings.
  const [productKey, setProductKey] = useState('');
  const [activatingCloud, setActivatingCloud] = useState(false);
  const [requestingKey, setRequestingKey] = useState(false);
  const [cloudNote, setCloudNote] = useState('');

  function missingStep1() {
    if (!businessName.trim()) return 'Business name is required';
    if (!address.trim()) return 'Business address is required';
    if (!mobile.trim()) return 'Mobile number is required';
    if (!email.trim()) return 'Email address is required';
    if (!state.trim()) return 'State is required';
    return null;
  }

  function missingStep2() {
    if (!username.trim()) return 'Username is required';
    if (password.length < 6) return 'Password must be at least 6 characters';
    if (password !== confirmPassword) return 'Passwords do not match';
    if (q1 === q2) return 'Please choose two different security questions';
    if (!a1.trim() || !a2.trim()) return 'Please answer both security questions';
    return null;
  }

  function goNext() {
    setError('');
    const missing = missingStep1();
    if (missing) return setError(missing);
    setStep(2);
  }

  async function submit(e) {
    e.preventDefault();
    setError('');
    const missing = missingStep2();
    if (missing) return setError(missing);

    setBusy(true);
    try {
      await api.auth.createAccount({
        business_name: businessName.trim(),
        address: address.trim(),
        mobile: mobile.trim(),
        email: email.trim(),
        state: state.trim(),
        username: username.trim(),
        password,
        security_q1: q1,
        security_a1: a1,
        security_q2: q2,
        security_a2: a2,
      });
      const result = await api.auth.login(username.trim(), password);
      if (result.success) {
        login(result.user);
        await api.cloud.setMobileCredentials({ username: username.trim(), password }).catch(() => {});
        onCreated?.();
      } else {
        setError(result.error || 'Account created, but login failed — try logging in manually.');
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function activateCloud() {
    if (!businessName.trim()) return setError('Enter your Business Name in Step 1 first');
    if (!productKey.trim()) return setError('Enter a Registration Key first');
    setError('');
    setActivatingCloud(true);
    try {
      await api.company.update({ name: businessName.trim() });
      await api.cloud.activate(productKey.trim());
      await api.sync.now();
      setCloudNote('Cloud Backup is being activated — this can take up to a minute. You can finish creating your account below.');
      toast.success('Registration key saved — activating Cloud Backup…');
    } catch (e) {
      toast.error(e.message);
    } finally {
      setActivatingCloud(false);
    }
  }

  async function requestKey() {
    if (!businessName.trim()) return setError('Enter your Business Name in Step 1 first');
    setError('');
    setRequestingKey(true);
    try {
      await api.company.update({ name: businessName.trim() });
      await api.cloud.requestKey();
      toast.success("Request sent — you'll receive your Registration Key separately.");
    } catch (e) {
      toast.error(e.message);
    } finally {
      setRequestingKey(false);
    }
  }

  async function startPreview() {
    setBusy(true);
    setError('');
    try {
      await api.auth.startPreview();
      const result = await api.auth.login('demo', '0000');
      if (result.success) {
        login(result.user);
        onCreated?.();
      } else {
        setError(result.error || 'Preview data created, but login failed — try again.');
      }
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  if (mode === null) {
    return (
      <div className="login-screen">
        <div className="login-card" style={{ width: 420 }}>
          <h1>🧾 {t('app_name')}</h1>
          <p className="text-muted" style={{ textAlign: 'center', marginTop: -10, marginBottom: 20, fontSize: 13 }}>
            How would you like to get started?
          </p>
          {error && <p className="field-error">{error}</p>}
          <button
            className="btn btn-primary"
            style={{ width: '100%', justifyContent: 'center', marginBottom: 10 }}
            onClick={() => { setMode('real'); setStep(1); }}
          >
            Start with my real business data
          </button>
          <button
            className="btn btn-secondary"
            style={{ width: '100%', justifyContent: 'center' }}
            onClick={startPreview}
            disabled={busy}
          >
            {busy ? 'Setting up preview…' : 'Preview with sample data first'}
          </button>
          <p className="text-muted" style={{ fontSize: 12, textAlign: 'center', marginTop: 14 }}>
            Preview mode fills the app with a month of sample dairy-shop activity (sales, stock, both an Admin and a Staff login) so you can explore everything before committing to your real data. You can switch to your real business any time from Settings.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="login-screen">
      <form className="login-card" onSubmit={submit} style={{ width: 460 }}>
        <h1>🧾 {t('app_name')}</h1>

        {/* Step indicator */}
        <div className="flex-row" style={{ justifyContent: 'center', gap: 8, margin: '4px 0 16px' }}>
          <span className={`step-pill ${step === 1 ? 'active' : 'done'}`}>1 · Business</span>
          <span className={`step-pill ${step === 2 ? 'active' : ''}`}>2 · Login</span>
        </div>

        {step === 1 && (
          <>
            <p className="form-section-title">Business Details</p>
            <div className="field">
              <label>Business Name</label>
              <input value={businessName} onChange={(e) => setBusinessName(e.target.value)} placeholder="e.g. Shree Krishna Dairy" autoFocus />
            </div>
            <div className="field">
              <label>Business Address</label>
              <input value={address} onChange={(e) => setAddress(e.target.value)} placeholder="e.g. 12 MG Road, Pune" />
            </div>
            <div className="form-grid">
              <div className="field">
                <label>Mobile Number</label>
                <input value={mobile} onChange={(e) => setMobile(e.target.value)} placeholder="e.g. 9876500000" />
              </div>
              <div className="field">
                <label>Email Address</label>
                <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="e.g. shop@example.com" />
              </div>
            </div>
            <div className="field">
              <label>State</label>
              <select value={state} onChange={(e) => setState(e.target.value)}>
                <option value="">— Select —</option>
                {INDIAN_STATES.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>
            <p className="text-muted" style={{ fontSize: 12 }}>
              Mobile and Email also work as sign-in shortcuts for your Admin login, and appear on invoices. State decides CGST+SGST vs IGST. GSTIN, logo and UPI ID are optional — add them anytime in Settings → Company Profile.
            </p>

            {error && <p className="field-error">{error}</p>}
            <button type="button" className="btn btn-primary" style={{ width: '100%', justifyContent: 'center', marginTop: 6 }} onClick={goNext}>
              Next: Your Login →
            </button>
            <button type="button" className="btn btn-ghost btn-sm" style={{ width: '100%', justifyContent: 'center', marginTop: 6 }} onClick={() => setMode(null)}>
              ← Back
            </button>
          </>
        )}

        {step === 2 && (
          <>
            <p className="form-section-title">Your Login</p>
            <div className="field">
              <label>Admin Username</label>
              <input value={username} onChange={(e) => setUsername(e.target.value)} placeholder="e.g. admin" autoFocus />
            </div>
            <div className="form-grid">
              <div className="field">
                <label>Password</label>
                <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="at least 6 characters" />
              </div>
              <div className="field">
                <label>Confirm Password</label>
                <input type="password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} />
              </div>
            </div>

            <p className="form-section-title">Password Recovery</p>
            <p className="text-muted" style={{ fontSize: 12, marginTop: -6 }}>
              If you ever forget your password, answering these two questions lets you set a new one — no internet needed. Keep the answers memorable.
            </p>
            <div className="field">
              <label>Security Question 1</label>
              <select value={q1} onChange={(e) => setQ1(e.target.value)}>
                {SECURITY_QUESTIONS.map((q) => <option key={q} value={q}>{q}</option>)}
              </select>
              <input style={{ marginTop: 6 }} value={a1} onChange={(e) => setA1(e.target.value)} placeholder="Your answer" />
            </div>
            <div className="field">
              <label>Security Question 2</label>
              <select value={q2} onChange={(e) => setQ2(e.target.value)}>
                {SECURITY_QUESTIONS.map((q) => <option key={q} value={q}>{q}</option>)}
              </select>
              <input style={{ marginTop: 6 }} value={a2} onChange={(e) => setA2(e.target.value)} placeholder="Your answer" />
            </div>

            <p className="form-section-title">Cloud Backup (Optional)</p>
            <div className="callout">
              <p className="card-title" style={{ marginBottom: 4 }}>Add and Activate to Enable Cloud Backup</p>
              <p className="text-muted" style={{ fontSize: 12.5, marginBottom: 10 }}>
                Local billing works fully without this. If you have a Registration Key, activate it now so Cloud Backup and the mobile dashboard start working as soon as your account is created — or skip and do it later from Settings → Cloud Backup.
              </p>
              <div className="field" style={{ marginBottom: 10 }}>
                <label>Registration Key</label>
                <input value={productKey} onChange={(e) => setProductKey(e.target.value)} placeholder="e.g. A1B2-C3D4-E5F6" />
              </div>
              <div className="flex-row" style={{ flexWrap: 'wrap' }}>
                <button type="button" className="btn btn-secondary btn-sm" onClick={activateCloud} disabled={activatingCloud || !productKey.trim()}>
                  {activatingCloud ? 'Activating…' : 'Activate Cloud Backup'}
                </button>
                <button type="button" className="btn btn-ghost btn-sm" onClick={requestKey} disabled={requestingKey}>
                  {requestingKey ? 'Requesting…' : "Don't have a key? Request one"}
                </button>
              </div>
              {cloudNote && <p className="text-muted" style={{ fontSize: 12, marginTop: 10 }}>{cloudNote}</p>}
            </div>

            {error && <p className="field-error">{error}</p>}
            <button type="submit" className="btn btn-primary" style={{ width: '100%', justifyContent: 'center', marginTop: 6 }} disabled={busy}>
              {busy ? 'Creating…' : 'Create Account & Start Billing'}
            </button>
            <button type="button" className="btn btn-ghost btn-sm" style={{ width: '100%', justifyContent: 'center', marginTop: 6 }} onClick={() => { setStep(1); setError(''); }} disabled={busy}>
              ← Back to Business Details
            </button>
          </>
        )}
      </form>
    </div>
  );
}
