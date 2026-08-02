import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { Modal } from '../components/ui/Modal';
import { Button } from '../components/ui/Button';
import { Field } from '../components/ui/Field';
import { useToast } from '../components/ui/Toast';

// Password-recovery dialog opened from the "Forgot Password?" link on the Login screen (admin
// only). Two ways back in:
//   • Security Questions — fully offline, always available if the admin set them at signup.
//   • Cloud code (OTP)   — only when Cloud Backup is active; a code is sent to the registered
//                          email/mobile. Falls back to security questions if unavailable.
export default function ForgotPassword({ username, onClose, onDone }) {
  const toast = useToast();
  const [opts, setOpts] = useState(null);
  const [method, setMethod] = useState(null); // 'questions' | 'otp'
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const [a1, setA1] = useState('');
  const [a2, setA2] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [otp, setOtp] = useState('');
  const [bizName, setBizName] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirm, setConfirm] = useState('');

  useEffect(() => {
    api.auth.getRecoveryOptions(username || '')
      .then((o) => {
        setOpts(o);
        // Default to whichever method is available; prefer offline questions, then cloud, then the
        // on-this-device reset (always available as a last resort).
        setMethod(o.hasQuestions ? 'questions' : (o.cloudAvailable ? 'otp' : 'local'));
      })
      .catch((e) => setError(e.message));
  }, [username]);

  function validatePassword() {
    if (newPassword.length < 6) return 'New password must be at least 6 characters';
    if (newPassword !== confirm) return 'Passwords do not match';
    return null;
  }

  async function submitQuestions() {
    const pw = validatePassword();
    if (pw) return setError(pw);
    setError('');
    setBusy(true);
    try {
      await api.auth.resetPasswordViaAnswers(opts.username, { a1, a2 }, newPassword);
      toast.success('Password reset — sign in with your new password.');
      onDone?.();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function sendOtp() {
    setError('');
    setBusy(true);
    try {
      const res = await api.auth.requestPasswordOtp(opts.username);
      setOtpSent(true);
      toast.success(`Code sent to ${res.emailHint || res.mobileHint || 'your registered contact'}`);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function submitOtp() {
    const pw = validatePassword();
    if (pw) return setError(pw);
    setError('');
    setBusy(true);
    try {
      await api.auth.verifyOtpAndReset(opts.username, otp, newPassword);
      toast.success('Password reset — sign in with your new password.');
      onDone?.();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function submitLocal() {
    const pw = validatePassword();
    if (pw) return setError(pw);
    setError('');
    setBusy(true);
    try {
      await api.auth.resetPasswordLocal(opts.username, bizName, newPassword);
      toast.success('Password reset — sign in with your new password.');
      onDone?.();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title="Forgot Password" onClose={onClose}>
      {!opts ? (
        <p className="text-muted">{error || 'Loading…'}</p>
      ) : (
        <>
          <div className="flex-row mb-1" style={{ gap: 8, flexWrap: 'wrap' }}>
            {opts.hasQuestions && (
              <Button size="sm" variant={method === 'questions' ? 'primary' : 'secondary'} onClick={() => { setMethod('questions'); setError(''); }}>Security Questions</Button>
            )}
            {opts.cloudAvailable && (
              <Button size="sm" variant={method === 'otp' ? 'primary' : 'secondary'} onClick={() => { setMethod('otp'); setError(''); }}>Email/Mobile Code</Button>
            )}
            <Button size="sm" variant={method === 'local' ? 'primary' : 'secondary'} onClick={() => { setMethod('local'); setError(''); }}>On This Device</Button>
          </div>

          {method === 'questions' && (
            opts.hasQuestions ? (
              <>
                <p className="text-muted" style={{ fontSize: 12.5 }}>Answer your security questions to set a new password.</p>
                <Field label={opts.questions[0]}>
                  <input value={a1} onChange={(e) => setA1(e.target.value)} autoFocus />
                </Field>
                <Field label={opts.questions[1]}>
                  <input value={a2} onChange={(e) => setA2(e.target.value)} />
                </Field>
                <Field label="New Password (min 6 characters)">
                  <input type="password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} />
                </Field>
                <Field label="Confirm New Password">
                  <input type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
                </Field>
                {error && <p className="field-error">{error}</p>}
                <div className="modal-actions">
                  <Button variant="secondary" onClick={onClose} disabled={busy}>Cancel</Button>
                  <Button onClick={submitQuestions} disabled={busy || !a1 || !a2 || !newPassword}>{busy ? 'Resetting…' : 'Reset Password'}</Button>
                </div>
              </>
            ) : (
              <p className="text-muted">
                No security questions were set for this account. Use {opts.cloudAvailable ? 'the Email/Mobile Code option, or ' : ''}<strong>On This Device</strong> above to set a new password without losing any data.
              </p>
            )
          )}

          {method === 'local' && (
            <>
              <p className="text-muted" style={{ fontSize: 12.5 }}>
                Because you're on the computer where this app is installed, you can set a new password now. Confirm your business name to continue — <strong>your data is kept</strong>, only the password changes.
              </p>
              <Field label="Your Business / Company Name">
                <input value={bizName} onChange={(e) => setBizName(e.target.value)} placeholder="exactly as set in Company Profile" autoFocus />
              </Field>
              <Field label="New Password (min 6 characters)">
                <input type="password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} />
              </Field>
              <Field label="Confirm New Password">
                <input type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
              </Field>
              {error && <p className="field-error">{error}</p>}
              <div className="modal-actions">
                <Button variant="secondary" onClick={onClose} disabled={busy}>Cancel</Button>
                <Button onClick={submitLocal} disabled={busy || !bizName || !newPassword}>{busy ? 'Resetting…' : 'Reset Password'}</Button>
              </div>
            </>
          )}

          {method === 'otp' && (
            <>
              {!otpSent ? (
                <>
                  <p className="text-muted" style={{ fontSize: 12.5 }}>
                    We'll send a one-time code to your registered {opts.emailHint ? `email (${opts.emailHint})` : ''}{opts.emailHint && opts.mobileHint ? ' / ' : ''}{opts.mobileHint ? `mobile (${opts.mobileHint})` : ''}.
                  </p>
                  {error && <p className="field-error">{error}</p>}
                  <div className="modal-actions">
                    <Button variant="secondary" onClick={onClose} disabled={busy}>Cancel</Button>
                    <Button onClick={sendOtp} disabled={busy}>{busy ? 'Sending…' : 'Send Code'}</Button>
                  </div>
                </>
              ) : (
                <>
                  <Field label="Enter the 6-digit code">
                    <input value={otp} onChange={(e) => setOtp(e.target.value)} maxLength={6} autoFocus />
                  </Field>
                  <Field label="New Password (min 6 characters)">
                    <input type="password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} />
                  </Field>
                  <Field label="Confirm New Password">
                    <input type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
                  </Field>
                  {error && <p className="field-error">{error}</p>}
                  <div className="modal-actions">
                    <Button variant="secondary" onClick={sendOtp} disabled={busy}>Resend</Button>
                    <Button onClick={submitOtp} disabled={busy || !otp || !newPassword}>{busy ? 'Resetting…' : 'Reset Password'}</Button>
                  </div>
                </>
              )}
            </>
          )}
        </>
      )}
    </Modal>
  );
}
