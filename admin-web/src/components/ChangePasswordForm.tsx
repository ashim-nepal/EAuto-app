import React, { useMemo, useState } from 'react';
import { useAuth } from '../app/AuthContext';
import * as api from '../services/api';
import { ErrorBox, OkBox } from './ui';

interface Check { label: string; ok: boolean }

export function passwordChecks(current: string, confirmCurrent: string, next: string, confirmNext: string): Check[] {
  return [
    { label: 'Current password re-entered exactly', ok: confirmCurrent.length > 0 && confirmCurrent === current },
    { label: 'At least 12 characters', ok: next.length >= 12 },
    { label: 'Includes uppercase letter', ok: /[A-Z]/.test(next) },
    { label: 'Includes lowercase letter', ok: /[a-z]/.test(next) },
    { label: 'Includes a digit', ok: /\d/.test(next) },
    { label: 'Includes a symbol (e.g. @ # !)', ok: /[^A-Za-z0-9]/.test(next) },
    { label: 'New password differs from current', ok: next.length > 0 && next !== current },
    { label: 'New password re-entered exactly', ok: confirmNext.length > 0 && confirmNext === next },
  ];
}

export function ChangePasswordForm({ forced = false, onDone }: { forced?: boolean; onDone?: () => void }) {
  const { refreshMe } = useAuth();
  const [current, setCurrent] = useState('');
  const [confirmCurrent, setConfirmCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirmNext, setConfirmNext] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const checks = useMemo(() => passwordChecks(current, confirmCurrent, next, confirmNext), [current, confirmCurrent, next, confirmNext]);
  const allOk = checks.every((c) => c.ok);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      // Server re-verifies ALL checks independently (hash, confirms, policy).
      await api.changePassword({
        current_password: current,
        confirm_current_password: confirmCurrent,
        new_password: next,
        confirm_new_password: confirmNext,
      });
      setNotice('Password changed. Your other sessions were signed out.');
      setCurrent('');
      setConfirmCurrent('');
      setNext('');
      setConfirmNext('');
      await refreshMe();
      onDone?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Password change failed');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit}>
      <ErrorBox message={error} />
      <OkBox message={notice} />
      <div className="field">
        <label>Current password</label>
        <input type="password" value={current} onChange={(e) => setCurrent(e.target.value)} autoComplete="current-password" required />
      </div>
      <div className="field">
        <label>Re-enter current password</label>
        <input type="password" value={confirmCurrent} onChange={(e) => setConfirmCurrent(e.target.value)} autoComplete="current-password" required />
      </div>
      <div className="field">
        <label>New password</label>
        <input type="password" value={next} onChange={(e) => setNext(e.target.value)} autoComplete="new-password" required />
      </div>
      <div className="field">
        <label>Re-enter new password</label>
        <input type="password" value={confirmNext} onChange={(e) => setConfirmNext(e.target.value)} autoComplete="new-password" required />
      </div>

      <div className="card" style={{ marginBottom: 12 }}>
        <div className="muted" style={{ marginBottom: 6 }}>Strict checks — all must pass before submit</div>
        {checks.map((c) => (
          <div key={c.label} className="row" style={{ gap: 6, padding: '2px 0' }}>
            <span style={{ color: c.ok ? 'var(--success)' : 'var(--muted)', fontWeight: 800 }}>{c.ok ? '✓' : '○'}</span>
            <span className="muted">{c.label}</span>
          </div>
        ))}
        <p className="muted" style={{ marginBottom: 0 }}>
          The server independently re-checks the current password against its Argon2id hash, verifies both confirmations match, and enforces the full policy.
          {forced ? ' You cannot use the console until this is done.' : ''}
        </p>
      </div>

      <button type="submit" className="btn" disabled={!allOk || busy}>
        {busy ? 'Changing…' : 'Change password'}
      </button>
    </form>
  );
}
