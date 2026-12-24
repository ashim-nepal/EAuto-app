import React, { useState } from 'react';
import { useAuth } from '../../app/AuthContext';
import * as api from '../../services/api';
import { Empty, ErrorBox, Loading, OkBox, useAsync } from '../../components/ui';
import { formatTime, type PlatformRole } from '../../types';
import { IconLock } from '../../components/icons';

export function UsersPage() {
  const { user } = useAuth();
  const isSuper = user?.platform_role === 'super_admin';
  const users = useAsync(() => api.fetchUsers(), []);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState({ email: '', password: '', display_name: '', platform_role: 'user' as PlatformRole });
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [resetFor, setResetFor] = useState<string | null>(null);
  const [resetPw, setResetPw] = useState('');
  const [resetPwConfirm, setResetPwConfirm] = useState('');

  async function run(fn: () => Promise<unknown>, ok: string) {
    setError(null);
    setNotice(null);
    try {
      await fn();
      setNotice(ok);
      users.reload();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Action failed');
    }
  }

  async function onReset(e: React.FormEvent, userId: string) {
    e.preventDefault();
    if (resetPw !== resetPwConfirm) {
      setError('New passwords do not match. Please re-enter both fields.');
      return;
    }
    await run(
      () => api.resetPassword(userId, resetPw, resetPwConfirm),
      'Password reset. The user must set a new password at next sign-in; all their sessions were revoked.',
    );
    setResetFor(null);
    setResetPw('');
    setResetPwConfirm('');
  }

  async function onDeleteConfirmed(userId: string) {
    await run(
      () => api.deleteUser(userId),
      'User deleted permanently — account, sessions and project access removed. Audit history retained.',
    );
    setConfirmDeleteId(null);
  }

  async function onCreate(e: React.FormEvent) {
    e.preventDefault();
    await run(() => api.createUser(form), 'User created. Share the password securely — it is stored only as an Argon2id hash.');
    setForm({ email: '', password: '', display_name: '', platform_role: 'user' });
  }

  return (
    <div>
      <h1>Users & roles</h1>
      <p className="subtitle">Platform roles: super_admin, admin, user. Super-admin accounts are protected — they can never be disabled, demoted or deleted (enforced by the backend). Project permissions are granted per project (see Projects & access) — a role alone never grants project data.</p>
      <ErrorBox message={error ?? users.error} />
      <OkBox message={notice} />

      {isSuper && (
        <form className="card" onSubmit={onCreate}>
          <h3 style={{ marginTop: 0 }}>Create user</h3>
          <div className="field">
            <label>Email</label>
            <input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} required />
          </div>
          <div className="field">
            <label>Password (min. 12 chars, upper/lower/digit/symbol)</label>
            <input type="password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} required />
          </div>
          <div className="field">
            <label>Display name</label>
            <input value={form.display_name} onChange={(e) => setForm({ ...form, display_name: e.target.value })} />
          </div>
          <div className="field">
            <label>Platform role</label>
            <select value={form.platform_role} onChange={(e) => setForm({ ...form, platform_role: e.target.value as PlatformRole })}>
              <option value="user">user</option>
              <option value="admin">admin</option>
              <option value="super_admin">super_admin</option>
            </select>
          </div>
          <button type="submit" className="btn">Create user</button>
        </form>
      )}

      {users.loading ? (
        <Loading label="Loading users…" />
      ) : !users.data?.length ? (
        <Empty message="No users yet." />
      ) : (
        <div className="card" style={{ overflowX: 'auto' }}>
          <table>
            <thead>
              <tr><th>Email</th><th>Name</th><th>Role</th><th>Status</th><th>Created</th><th>Actions</th></tr>
            </thead>
            <tbody>
              {users.data.map((u) => (
                <React.Fragment key={u.id}>
                <tr>
                  <td>{u.email}</td>
                  <td>{u.display_name ?? '—'}</td>
                  <td>
                    <span className={`pill pill-${u.platform_role}`}>
                      {u.platform_role === 'super_admin' ? '★ Super Admin' : u.platform_role === 'admin' ? 'Admin' : 'User'}
                    </span>
                  </td>
                  <td>
                    <span className={`pill ${u.status === 'active' ? 'pill-active' : 'pill-disabled'}`}>{u.status}</span>
                  </td>
                  <td>{formatTime(u.created_at)}</td>
                  <td>
                    {u.platform_role === 'super_admin' ? (
                      <span className="muted row" title="Super-admin accounts are protected and cannot be disabled or deleted" style={{ gap: 6 }}>
                        <IconLock size={14} /> Protected super-admin
                      </span>
                    ) : (
                      <div className="row">
                        {isSuper && u.status === 'active' && (
                          <button type="button" className="btn-ghost btn-danger" onClick={() => run(() => api.disableUser(u.id), 'User disabled and sessions revoked.')}>
                            Disable
                          </button>
                        )}
                        {isSuper && (
                          <button type="button" className="btn-ghost" onClick={() => run(() => api.revokeUserSessions(u.id), 'All sessions revoked for this user.')}>
                            Revoke sessions
                          </button>
                        )}
                        {isSuper && (
                          <button type="button" className="btn-ghost" onClick={() => { setResetFor(resetFor === u.id ? null : u.id); setResetPw(''); setResetPwConfirm(''); }}>
                            Reset password
                          </button>
                        )}
                        {isSuper && u.id !== user?.id && (
                          <button type="button" className="btn-ghost btn-danger" onClick={() => setConfirmDeleteId(confirmDeleteId === u.id ? null : u.id)}>
                            Delete
                          </button>
                        )}
                      </div>
                    )}
                  </td>
                </tr>
                {confirmDeleteId === u.id && (
                  <tr>
                    <td colSpan={6}>
                      <div className="row">
                        <span>
                          Permanently delete <strong>{u.email}</strong>? The account, all sessions and project access are removed. Audit history is retained and this deletion is audited. This cannot be undone.
                        </span>
                        <button type="button" className="btn-ghost btn-danger" onClick={() => onDeleteConfirmed(u.id)}>
                          Confirm delete
                        </button>
                        <button type="button" className="btn-ghost" onClick={() => setConfirmDeleteId(null)}>
                          Cancel
                        </button>
                      </div>
                    </td>
                  </tr>
                )}
                {resetFor === u.id && (
                  <tr>
                    <td colSpan={6}>
                      <form onSubmit={(e) => onReset(e, u.id)}>
                        <div className="row">
                          <input type="password" placeholder="Temporary new password (min. 12, upper/lower/digit/symbol)" value={resetPw} onChange={(e) => setResetPw(e.target.value)} required style={{ flex: 1, minWidth: 220 }} />
                          <input type="password" placeholder="Re-enter new password" value={resetPwConfirm} onChange={(e) => setResetPwConfirm(e.target.value)} required style={{ flex: 1, minWidth: 180 }} />
                          <button type="submit" className="btn">Reset</button>
                          <button type="button" className="btn-ghost" onClick={() => setResetFor(null)}>Cancel</button>
                        </div>
                        <p className="muted" style={{ marginBottom: 0 }}>The user must replace this temporary password at next sign-in. Server re-checks confirmation + policy.</p>
                      </form>
                    </td>
                  </tr>
                )}
                </React.Fragment>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
