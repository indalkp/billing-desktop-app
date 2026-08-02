import { useEffect, useState } from 'react';
import { api } from '../../lib/api';
import { useAuth } from '../../lib/AuthContext';
import { useToast } from '../../components/ui/Toast';
import { Button } from '../../components/ui/Button';
import { Field } from '../../components/ui/Field';
import { Badge } from '../../components/ui/Badge';

const PIN_REGEX = /^\d{4}$/;

// "Staff" screen (route stays /settings/users). Admins add staff members who sign in with a
// 4-digit PIN, and can now manage existing ones: reset a forgotten PIN, change role, deactivate,
// or delete — with the backend guarding against ever removing the last admin.
export default function Staff() {
  const { isAdmin, user } = useAuth();
  const toast = useToast();
  const [staff, setStaff] = useState([]);
  const [username, setUsername] = useState('');
  const [pin, setPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [role, setRole] = useState('staff');
  const [saving, setSaving] = useState(false);
  const [resetFor, setResetFor] = useState(null); // user row being PIN-reset
  const [resetPin, setResetPin] = useState('');

  async function reload() {
    setStaff(await api.auth.listStaff());
  }

  useEffect(() => { reload(); }, []);

  const pinError = pin && !PIN_REGEX.test(pin) ? 'PIN must be exactly 4 digits' : null;
  const confirmError = confirmPin && confirmPin !== pin ? 'PINs do not match' : null;
  const canSave = username.trim() && PIN_REGEX.test(pin) && pin === confirmPin;

  async function addUser() {
    if (!canSave) return;
    setSaving(true);
    try {
      await api.auth.createUser(username.trim(), pin, role);
      toast.success(`Staff "${username.trim()}" added`);
      setUsername(''); setPin(''); setConfirmPin(''); setRole('staff');
      await reload();
    } catch (e) {
      toast.error(e.message);
    } finally {
      setSaving(false);
    }
  }

  async function doResetPin() {
    if (!PIN_REGEX.test(resetPin)) { toast.error('PIN must be exactly 4 digits'); return; }
    try {
      await api.auth.resetUserPin(resetFor.id, resetPin);
      toast.success(`PIN reset for ${resetFor.username}`);
      setResetFor(null); setResetPin('');
    } catch (e) {
      toast.error(e.message);
    }
  }

  async function changeRole(row, nextRole) {
    try {
      await api.auth.setUserRole(row.id, nextRole);
      toast.success(`${row.username} is now ${nextRole}`);
      await reload();
    } catch (e) {
      toast.error(e.message);
    }
  }

  async function toggleActive(row) {
    try {
      await api.auth.setUserActive(row.id, !row.active);
      toast.success(row.active ? `${row.username} deactivated` : `${row.username} reactivated`);
      await reload();
    } catch (e) {
      toast.error(e.message);
    }
  }

  async function remove(row) {
    if (!confirm(`Delete "${row.username}"? This cannot be undone. Their past invoices stay intact.`)) return;
    try {
      await api.auth.deleteUser(row.id);
      toast.success(`${row.username} deleted`);
      await reload();
    } catch (e) {
      toast.error(e.message);
    }
  }

  if (!isAdmin) {
    return (
      <div>
        <div className="page-header"><h1>Staff</h1></div>
        <p className="text-muted">Only an Admin can manage staff.</p>
      </div>
    );
  }

  return (
    <div>
      <div className="page-header"><h1>Staff</h1></div>
      <p className="text-muted" style={{ marginTop: -8, marginBottom: 14, fontSize: 12.5 }}>
        Staff sign in with a 4-digit PIN. Admins can do everything; Staff are limited to day-to-day billing. You can reset a forgotten PIN, change a role, or remove someone here.
      </p>

      <div className="card mb-1" style={{ maxWidth: 480, marginBottom: 18 }}>
        <p className="card-title">Add Staff Member</p>
        <Field label="Name / Username">
          <input value={username} onChange={(e) => setUsername(e.target.value)} autoFocus />
        </Field>
        <div className="form-grid">
          <Field label="4-Digit PIN" error={pinError}>
            <input type="password" value={pin} onChange={(e) => setPin(e.target.value)} maxLength={4} autoComplete="off" />
          </Field>
          <Field label="Confirm PIN" error={confirmError}>
            <input type="password" value={confirmPin} onChange={(e) => setConfirmPin(e.target.value)} maxLength={4} autoComplete="off" />
          </Field>
          <Field label="Role">
            <select value={role} onChange={(e) => setRole(e.target.value)}>
              <option value="staff">Staff</option>
              <option value="admin">Admin</option>
            </select>
          </Field>
        </div>
        <Button onClick={addUser} disabled={saving || !canSave}>Add Staff</Button>
      </div>

      <table className="data-table">
        <thead><tr><th>Name</th><th>Role</th><th>Status</th><th>Actions</th></tr></thead>
        <tbody>
          {staff.map((u) => (
            <tr key={u.id}>
              <td>{u.username}{u.username === user?.username ? ' (you)' : ''}</td>
              <td style={{ textTransform: 'capitalize' }}>{u.role}</td>
              <td>{u.active ? <Badge variant="success">Active</Badge> : <Badge variant="muted">Inactive</Badge>}</td>
              <td>
                <div className="flex-row" style={{ gap: 6, flexWrap: 'wrap' }}>
                  <Button size="sm" variant="secondary" onClick={() => { setResetFor(u); setResetPin(''); }}>Reset PIN</Button>
                  {u.role === 'staff'
                    ? <Button size="sm" variant="ghost" onClick={() => changeRole(u, 'admin')}>Make Admin</Button>
                    : <Button size="sm" variant="ghost" onClick={() => changeRole(u, 'staff')}>Make Staff</Button>}
                  <Button size="sm" variant="ghost" onClick={() => toggleActive(u)}>{u.active ? 'Deactivate' : 'Activate'}</Button>
                  <Button size="sm" variant="danger" onClick={() => remove(u)}>Delete</Button>
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      {resetFor && (
        <div className="card mt-1" style={{ maxWidth: 360 }}>
          <p className="card-title">Reset PIN — {resetFor.username}</p>
          <Field label="New 4-Digit PIN">
            <input type="password" value={resetPin} onChange={(e) => setResetPin(e.target.value)} maxLength={4} autoFocus />
          </Field>
          <div className="flex-row">
            <Button size="sm" onClick={doResetPin} disabled={!PIN_REGEX.test(resetPin)}>Set PIN</Button>
            <Button size="sm" variant="secondary" onClick={() => setResetFor(null)}>Cancel</Button>
          </div>
        </div>
      )}
    </div>
  );
}
