import { useState } from 'react';
import { api } from '../../lib/api';
import { useToast } from '../../components/ui/Toast';
import { useAuth } from '../../lib/AuthContext';
import { Button } from '../../components/ui/Button';
import { Field } from '../../components/ui/Field';
import { InfoTip } from '../../components/ui/InfoTip';
import { SECURITY_QUESTIONS } from '../../lib/securityQuestions';

export default function SecuritySettings({ company, onSaved }) {
  const toast = useToast();
  const { user, isAdmin, logout } = useAuth();
  const [pin, setPin] = useState('');
  const [saving, setSaving] = useState(false);
  const [confirmingReset, setConfirmingReset] = useState(false);
  const [confirmingResetNoBackup, setConfirmingResetNoBackup] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [currentPin, setCurrentPin] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);
  // Security questions (password recovery)
  const [sqCurrent, setSqCurrent] = useState('');
  const [sq1, setSq1] = useState(SECURITY_QUESTIONS[0]);
  const [sa1, setSa1] = useState('');
  const [sq2, setSq2] = useState(SECURITY_QUESTIONS[1]);
  const [sa2, setSa2] = useState('');
  const [savingSq, setSavingSq] = useState(false);

  async function resetWithBackup() {
    setResetting(true);
    try {
      const backupResult = await api.backup.export();
      if (!backupResult.ok) {
        toast.error(backupResult.error === 'Cancelled' ? 'Backup cancelled — reset did not proceed' : (backupResult.error || 'Backup failed — reset did not proceed'));
        return;
      }
      toast.success(`Backup saved to ${backupResult.data.filePath}`);
      await api.auth.resetInstall();
      window.location.reload();
    } catch (e) {
      toast.error(e.message);
    } finally {
      setResetting(false);
    }
  }

  async function resetWithoutBackup() {
    setResetting(true);
    try {
      await api.auth.resetInstall();
      window.location.reload();
    } catch (e) {
      toast.error(e.message);
      setResetting(false);
    }
  }

  async function toggle(nextLocked) {
    if (!isAdmin) return;
    setSaving(true);
    try {
      const ok = await api.auth.verifyAdminPin(user.username, pin);
      if (!ok) { toast.error('Incorrect admin PIN'); setSaving(false); return; }
      const updated = await api.company.update({ invoice_edit_locked: nextLocked ? 1 : 0 });
      onSaved?.(updated);
      setPin('');
      toast.success(nextLocked ? 'Invoice editing is now locked (standard practice)' : 'Invoice editing unlocked — use carefully');
    } catch (e) {
      toast.error(e.message);
    } finally {
      setSaving(false);
    }
  }

  async function saveSecurityQuestions() {
    if (sq1 === sq2) { toast.error('Please choose two different questions'); return; }
    if (!sa1.trim() || !sa2.trim()) { toast.error('Please answer both questions'); return; }
    setSavingSq(true);
    try {
      await api.auth.setSecurityQuestions(user.username, sqCurrent, { q1: sq1, a1: sa1, q2: sq2, a2: sa2 });
      toast.success('Security questions updated');
      setSqCurrent(''); setSa1(''); setSa2('');
    } catch (e) {
      toast.error(e.message);
    } finally {
      setSavingSq(false);
    }
  }

  async function saveAdminPassword() {
    if (!newPassword || newPassword.length < 6) { toast.error('New password must be at least 6 characters'); return; }
    if (newPassword !== confirmNewPassword) { toast.error('Passwords do not match'); return; }
    setSavingPassword(true);
    try {
      await api.auth.setAdminPassword(user.username, currentPin, newPassword);
      toast.success('Login password updated — please sign in again with your new password.');
      setCurrentPin(''); setNewPassword(''); setConfirmNewPassword('');
      logout();
    } catch (e) {
      toast.error(e.message);
    } finally {
      setSavingPassword(false);
    }
  }

  return (
    <div>
      <div className="page-header"><h1>Security & Login</h1></div>
      <p className="text-muted" style={{ marginTop: -8, marginBottom: 14, fontSize: 12.5 }}>
        Manage how you sign in and how you get back in if you forget your password. Your <strong>Admin</strong> signs in with a username + password; <strong>Staff</strong> sign in with a 4-digit PIN (managed under Settings → Staff).
      </p>

      {isAdmin && (
        <div className="card mb-1" style={{ maxWidth: 480 }}>
          <p className="card-title">Change Login Password</p>
          <p className="text-muted" style={{ fontSize: 12.5 }}>
            Set a new Admin login password (at least 6 characters). This is also what you use to sign into the mobile/web dashboard if Cloud Backup is set up.
          </p>
          <Field label="Current PIN or Password">
            <input type="password" value={currentPin} onChange={(e) => setCurrentPin(e.target.value)} />
          </Field>
          <Field label="New Password (min 6 characters)">
            <input type="password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} />
          </Field>
          <Field label="Confirm New Password">
            <input type="password" value={confirmNewPassword} onChange={(e) => setConfirmNewPassword(e.target.value)} />
          </Field>
          <Button onClick={saveAdminPassword} disabled={savingPassword || !currentPin || !newPassword}>
            {savingPassword ? 'Saving…' : 'Update Password'}
          </Button>
        </div>
      )}

      {isAdmin && (
        <div className="card mb-1" style={{ maxWidth: 480 }}>
          <p className="card-title">Security Questions (for password recovery)</p>
          <p className="text-muted" style={{ fontSize: 12.5 }}>
            If you forget your password, answering these two questions lets you set a new one from the Login screen — works even with no internet. Set or update them here.
          </p>
          <Field label="Confirm with current PIN or Password">
            <input type="password" value={sqCurrent} onChange={(e) => setSqCurrent(e.target.value)} />
          </Field>
          <Field label="Question 1">
            <select value={sq1} onChange={(e) => setSq1(e.target.value)}>
              {SECURITY_QUESTIONS.map((q) => <option key={q} value={q}>{q}</option>)}
            </select>
            <input style={{ marginTop: 6 }} value={sa1} onChange={(e) => setSa1(e.target.value)} placeholder="Answer" />
          </Field>
          <Field label="Question 2">
            <select value={sq2} onChange={(e) => setSq2(e.target.value)}>
              {SECURITY_QUESTIONS.map((q) => <option key={q} value={q}>{q}</option>)}
            </select>
            <input style={{ marginTop: 6 }} value={sa2} onChange={(e) => setSa2(e.target.value)} placeholder="Answer" />
          </Field>
          <Button onClick={saveSecurityQuestions} disabled={savingSq || !sqCurrent || !sa1 || !sa2}>
            {savingSq ? 'Saving…' : 'Save Security Questions'}
          </Button>
        </div>
      )}

      <div className="card" style={{ maxWidth: 480 }}>
        <p className="card-title">Invoice Editing Lock <InfoTip term="invoice_edit_locked" /></p>
        <p className="text-muted">
          Currently: <strong>{company?.invoice_edit_locked ? 'Locked (standard practice)' : 'Unlocked — full edit allowed'}</strong>
        </p>
        {!isAdmin ? (
          <p className="text-muted">Only an Admin can change this setting.</p>
        ) : (
          <>
            <Field label="Confirm with your Admin PIN or Password">
              <input type="password" value={pin} onChange={(e) => setPin(e.target.value)} maxLength={72} />
            </Field>
            <div className="flex-row">
              <Button variant={company?.invoice_edit_locked ? 'secondary' : 'primary'} disabled={saving || !pin} onClick={() => toggle(false)}>Unlock Full Editing</Button>
              <Button variant={company?.invoice_edit_locked ? 'primary' : 'secondary'} disabled={saving || !pin} onClick={() => toggle(true)}>Lock (Standard Practice)</Button>
            </div>
          </>
        )}
      </div>

      {isAdmin && !company?.is_preview_mode && (
        <div className="card mt-1" style={{ maxWidth: 480, borderColor: 'var(--color-danger, #c00)' }}>
          <p className="card-title">Reset This Install</p>
          <p className="text-muted" style={{ fontSize: 12.5 }}>
            Wipes all local data on this machine (invoices, customers, products, categories, users) and returns to the first-run setup screen. This never touches your Cloud Backup Sheet — only this computer's local copy. Cannot be undone once done, so a backup is offered first.
          </p>
          {!confirmingReset ? (
            <Button variant="danger" onClick={() => setConfirmingReset(true)}>Reset This Install…</Button>
          ) : !confirmingResetNoBackup ? (
            <div className="setup-banner">
              <span>This will erase everything on this machine. Take a backup first?</span>
              <div className="flex-row mt-1">
                <Button onClick={resetWithBackup} disabled={resetting}>{resetting ? 'Backing up…' : 'Backup then Reset'}</Button>
                <Button variant="secondary" onClick={() => setConfirmingResetNoBackup(true)} disabled={resetting}>Reset without Backup</Button>
                <Button variant="secondary" onClick={() => setConfirmingReset(false)} disabled={resetting}>Cancel</Button>
              </div>
            </div>
          ) : (
            <div className="setup-banner">
              <span>Are you absolutely sure? All local data will be permanently lost with no backup.</span>
              <div className="flex-row mt-1">
                <Button variant="danger" onClick={resetWithoutBackup} disabled={resetting}>{resetting ? 'Resetting…' : 'Yes, erase everything'}</Button>
                <Button variant="secondary" onClick={() => { setConfirmingResetNoBackup(false); setConfirmingReset(false); }} disabled={resetting}>Cancel</Button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
