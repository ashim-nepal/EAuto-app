import React from 'react';
import { Link } from 'react-router-dom';
import { isAdminOrAbove, useAuth } from '../../app/AuthContext';
import * as api from '../../services/api';
import { Empty, ErrorBox, Loading, StatusDot, healthTone, useAsync } from '../../components/ui';
import { IconActivity, IconAlert, IconArrowRight, IconBell, IconFolder, IconRefresh, IconServer, IconUsers, IconZap } from '../../components/icons';

export function OverviewPage() {
  const { user, projects } = useAuth();
  const adminPlus = isAdminOrAbove(user);
  const overview = useAsync(() => api.fetchOverview(), []);
  const summary = useAsync(() => api.fetchHealthSummary(), []);

  const metrics = overview.data
    ? [
        { label: 'Active users', value: overview.data.active_users, icon: IconUsers, tone: 'kpi-blue' },
        { label: 'Projects', value: overview.data.projects, icon: IconFolder, tone: 'kpi-violet' },
        { label: 'Devices online', value: overview.data.devices_online, icon: IconZap, tone: 'kpi-emerald' },
        { label: 'Devices offline', value: overview.data.devices_offline, icon: IconServer, tone: 'kpi-amber' },
        { label: 'Open alerts', value: overview.data.open_alerts, icon: IconBell, tone: 'kpi-rose' },
        { label: 'Failed commands', value: overview.data.failed_commands, icon: IconAlert, tone: 'kpi-rose' },
        { label: 'Telemetry points', value: overview.data.telemetry_points, icon: IconActivity, tone: 'kpi-cyan' },
        { label: 'Total users', value: overview.data.total_users, icon: IconUsers, tone: 'kpi-violet' },
      ]
    : [];

  return (
    <div>
      <section className="hero">
        <div className="hero-eyebrow">EAuto Platform</div>
        <h1>Mission control for your embedded fleet</h1>
        <p>
          Monitor projects, devices, telemetry and service health from one console — signed in as {user?.email} (
          {user?.platform_role?.replace('_', ' ')}). Every number below comes live from the API.
        </p>
        <div className="hero-actions">
          {adminPlus && (
            <Link className="btn-hero" to="/users">
              Manage users <IconArrowRight size={16} />
            </Link>
          )}
          <Link className="btn-hero-ghost" to="/health">
            <IconActivity size={16} /> Service health
          </Link>
          {adminPlus && (
            <Link className="btn-hero-ghost" to="/projects">
              Projects & access
            </Link>
          )}
        </div>
      </section>

      <ErrorBox message={overview.error} />
      {overview.loading ? (
        <Loading label="Loading platform metrics…" />
      ) : (
        <div className="grid">
          {metrics.map((m) => (
            <div key={m.label} className="card kpi">
              <span className={`kpi-icon ${m.tone}`}>
                <m.icon size={23} />
              </span>
              <span>
                <div className="metric-value">{m.value}</div>
                <div className="metric-label">{m.label}</div>
              </span>
            </div>
          ))}
        </div>
      )}

      <div className="grid-2" style={{ marginTop: 14 }}>
        <div className="card" style={{ marginBottom: 0 }}>
          <div className="spread">
            <h3 style={{ margin: '0 0 4px' }}>Service health</h3>
            <Link to="/health" className="muted" style={{ textDecoration: 'none', fontWeight: 600 }}>
              Details →
            </Link>
          </div>
          {summary.loading ? (
            <Loading label="Checking services…" />
          ) : summary.error ? (
            <ErrorBox message={summary.error} />
          ) : (
            Object.entries(summary.data ?? {}).map(([key, value]) => (
              <div key={key} className="spread" style={{ padding: '9px 0', borderBottom: '1px solid var(--border)' }}>
                <span style={{ textTransform: 'capitalize', fontWeight: 600 }}>{key}</span>
                <span className="row">
                  <StatusDot tone={healthTone(value === 'configured' ? 'available' : value === 'not_configured' ? 'unknown' : value)} />
                  <span style={{ textTransform: 'capitalize' }}>{value.replace('_', ' ')}</span>
                </span>
              </div>
            ))
          )}
          <p className="muted" style={{ marginBottom: 0 }}>
            Detailed database ping/read/write checks live on the Service Health page.
          </p>
        </div>

        <div className="card" style={{ marginBottom: 0 }}>
          <h3 style={{ margin: '0 0 6px' }}>Your projects</h3>
          {!projects.length ? (
            <Empty message="No projects are assigned to your account. A super-admin can create projects and grant access from Projects & Access." />
          ) : (
            projects.map((p) => (
              <div key={p.id} className="project-row">
                <span className="project-tile">
                  <IconFolder size={18} />
                </span>
                <span style={{ minWidth: 0 }}>
                  <strong>{p.name}</strong>
                  <div className="muted" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 380 }}>
                    {p.module_id ?? 'generic'} · {p.id}
                  </div>
                  <div className="muted">{(p.my_permissions ?? []).length} permissions granted</div>
                </span>
              </div>
            ))
          )}
        </div>
      </div>

      <p className="muted" style={{ marginTop: 16, display: 'flex', gap: 6, alignItems: 'center' }}>
        <IconRefresh size={14} /> Metrics refresh on page load — reload to re-check. Failed commands count rejected + failed + expired remote commands.
      </p>
    </div>
  );
}
