import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../app/AuthContext';
import { API_BASE_URL, fetchServiceStatus } from '../../services/api';
import { ErrorBox, StatusDot } from '../../components/ui';
import { IconActivity, IconFolder, IconLock, IconShield, IconZap } from '../../components/icons';
import type { ServiceStatusState } from '../../types';

export function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState('superadmin@eauto.local');
  const [password, setPassword] = useState('Superadmin@123');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [statusState, setStatusState] = useState<ServiceStatusState>('checking');
  const [statusMessage, setStatusMessage] = useState('Checking service…');

  const checkStatus = useCallback(async () => {
    setStatusState('checking');
    setStatusMessage('Checking service…');
    try {
      const s = await fetchServiceStatus();
      if (s.status === 'available') {
        setStatusState('available');
        setStatusMessage('Sign-in service is available');
      } else {
        setStatusState('unavailable');
        setStatusMessage('Sign-in is temporarily unavailable');
      }
    } catch {
      setStatusState('unknown');
      setStatusMessage('Could not check service availability');
    }
  }, []);

  useEffect(() => { checkStatus(); }, [checkStatus]);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await login(email, password);
      navigate('/');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign-in failed');
    } finally {
      setBusy(false);
    }
  }

  const tone = statusState === 'available' ? 'ok' : statusState === 'checking' ? 'warn' : 'bad';

  return (
    <div className="login-split">
      <section className="login-hero">
        <div className="brand" style={{ margin: 0 }}>
          <span className="logo-mark">
            <IconZap size={21} strokeWidth={2.4} />
          </span>
          <span>
            <span className="brand-name">EAuto</span>
            <small>Admin Console</small>
          </span>
        </div>
        <h1>Run your entire embedded fleet from one console</h1>
        <p>
          Projects, devices, telemetry, alerts and remote commands — secured by role-based access and audited end to end.
          One platform: multiple projects, one identity.
        </p>
        <div className="login-features">
          <div className="login-feature">
            <span className="login-feature-icon"><IconShield size={20} /></span>
            <span>
              <strong>Zero-trust permissions</strong>
              <span>Every project action is checked server-side. UI hiding is never the security boundary.</span>
            </span>
          </div>
          <div className="login-feature">
            <span className="login-feature-icon"><IconActivity size={20} /></span>
            <span>
              <strong>Live service health</strong>
              <span>Database ping/read/write probes, worker heartbeats and broker status — honestly reported, never faked.</span>
            </span>
          </div>
          <div className="login-feature">
            <span className="login-feature-icon"><IconFolder size={20} /></span>
            <span>
              <strong>Project modules</strong>
              <span>Atmos today, robotics and automation tomorrow — all sharing one registry and identity system.</span>
            </span>
          </div>
          <div className="login-feature">
            <span className="login-feature-icon"><IconLock size={20} /></span>
            <span>
              <strong>Seven-day device sessions</strong>
              <span>Rotating refresh tokens, forced password changes and full audit trails for sensitive actions.</span>
            </span>
          </div>
        </div>
      </section>

      <section className="login-pane">
        <div className="login-card">
          <h1 style={{ fontFamily: "'Sora', sans-serif", marginBottom: 4 }}>Welcome back</h1>
          <p className="subtitle">Sign in to the super-admin & administrator console.</p>

          <div className="card">
            <div className="row">
              <StatusDot tone={tone} />
              <span>{statusMessage}</span>
            </div>
            <div className="row" style={{ marginTop: 8 }}>
              <button type="button" className="btn-ghost" onClick={checkStatus}>
                Check service availability
              </button>
            </div>
            <p className="muted" style={{ marginBottom: 0 }}>API: {API_BASE_URL}</p>
          </div>

          <form onSubmit={onSubmit} className="card">
            <ErrorBox message={error} />
            <div className="field">
              <label htmlFor="email">Email</label>
              <input id="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" required />
            </div>
            <div className="field">
              <label htmlFor="password">Password</label>
              <input id="password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required />
            </div>
            <button type="submit" className="btn" disabled={busy} style={{ width: '100%' }}>
              {busy ? 'Signing in…' : 'Sign in to console'}
            </button>
            <p className="muted" style={{ marginBottom: 0 }}>
              Super-admin: superadmin@eauto.local / Superadmin@123 — you will be required to set a new password at first sign-in.
            </p>
          </form>
          <p className="login-footnote">EAuto · Embedded Automation — secure by default</p>
        </div>
      </section>
    </div>
  );
}
