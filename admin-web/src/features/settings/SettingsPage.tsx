import React from 'react';
import { useAuth } from '../../app/AuthContext';
import { API_BASE_URL } from '../../services/api';
import { ChangePasswordForm } from '../../components/ChangePasswordForm';

export function SettingsPage() {
  const { user, projects, logout } = useAuth();

  return (
    <div>
      <h1>Settings & session</h1>
      <p className="subtitle">Platform configuration lives in backend/.env (never in this bundle). This page shows your current session — there are no fake toggles here.</p>

      <div className="card">
        <h3 style={{ marginTop: 0 }}>Client configuration</h3>
        <p className="muted">API base URL (public, non-secret): <code>{API_BASE_URL}</code></p>
        <p className="muted">Secrets (MONGODB_URI, JWT_SECRET, MQTT password) are server-only in <code>backend/.env</code>.</p>
      </div>

      <div className="card">
        <h3 style={{ marginTop: 0 }}>Your session</h3>
        <p>Email: {user?.email}</p>
        <p>Platform role: {user?.platform_role}</p>
        <p className="muted">Per-device sessions expire absolutely after 7 days server-side. Refresh tokens rotate on every use; reuse revokes the session.</p>
        <p className="muted">Assigned projects: {projects.map((p) => p.id).join(', ') || 'none'}</p>
        <button type="button" className="btn-ghost btn-danger" onClick={() => logout()}>Sign out this browser session</button>
      </div>

      <div className="card">
        <h3 style={{ marginTop: 0 }}>Change your password</h3>
        <p className="muted">Triple-checked: re-enter the current password, enter the new password twice, and pass the full policy. The server re-verifies everything; your other sessions are signed out.</p>
        <ChangePasswordForm />
      </div>

      <div className="card">
        <h3 style={{ marginTop: 0 }}>Where to change things</h3>
        <ul className="muted" style={{ lineHeight: 1.8, marginBottom: 0 }}>
          <li>Database (Atlas/local): <code>backend/.env</code> → <code>MONGODB_URI</code>, <code>MONGODB_DATABASE</code></li>
          <li>CORS origins for this console: <code>WEB_ORIGINS</code></li>
          <li>MQTT broker: <code>MQTT_ENABLED</code>, host/port/credentials</li>
          <li>Mobile API address: <code>mobile/app.json</code> → <code>expo.extra.apiBaseUrl</code> (PC LAN IP for Expo Go)</li>
          <li>First super-admin (when none exists): <code>python -m app.cli create-superadmin</code></li>
        </ul>
      </div>
    </div>
  );
}
