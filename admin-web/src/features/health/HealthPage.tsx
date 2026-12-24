import React, { useState } from 'react';
import { useAuth } from '../../app/AuthContext';
import * as api from '../../services/api';
import { Empty, ErrorBox, Loading, StatusDot, healthTone, useAsync } from '../../components/ui';
import { formatTime } from '../../types';

function BoolRow({ label, value }: { label: string; value: boolean }) {
  return (
    <div className="spread" style={{ padding: '6px 0', borderBottom: '1px solid var(--border)' }}>
      <span>{label}</span>
      <span className="row"><StatusDot tone={value ? 'ok' : 'bad'} />{value ? 'yes' : 'no'}</span>
    </div>
  );
}

export function HealthPage() {
  const { user } = useAuth();
  const isSuper = user?.platform_role === 'super_admin';
  const [tab, setTab] = useState<'database' | 'services'>('database');
  const db = useAsync(() => api.fetchDatabaseHealth(), [tab]);
  const services = useAsync(() => api.fetchServicesHealth(), [tab]);
  const summary = useAsync(() => api.fetchHealthSummary(), []);

  return (
    <div>
      <h1>Backend & database health</h1>
      <p className="subtitle">Authenticated diagnostics. Database ping/read/write probes use a dedicated health-check record with short timeouts — results are never fabricated; unavailable provider metrics are labelled as such.</p>

      <div className="card">
        <h3 style={{ marginTop: 0 }}>Summary (all signed-in admins)</h3>
        {summary.loading ? (
          <Loading label="Loading summary…" />
        ) : summary.error ? (
          <ErrorBox message={summary.error} />
        ) : (
          Object.entries(summary.data ?? {}).map(([k, v]) => (
            <div key={k} className="spread" style={{ padding: '6px 0', borderBottom: '1px solid var(--border)' }}>
              <span style={{ textTransform: 'capitalize' }}>{k}</span>
              <span className="row"><StatusDot tone={healthTone(v === 'configured' ? 'available' : v === 'not_configured' ? 'unknown' : v)} />{v}</span>
            </div>
          ))
        )}
      </div>

      {!isSuper ? (
        <Empty message="Detailed database diagnostics require the super_admin role (GET /api/v1/admin/health/database). Your account can see the summary above." />
      ) : (
        <>
          <div className="row" style={{ marginBottom: 12 }}>
            <button type="button" className={`chip ${tab === 'database' ? 'active' : ''}`} onClick={() => setTab('database')}>Database</button>
            <button type="button" className={`chip ${tab === 'services' ? 'active' : ''}`} onClick={() => setTab('services')}>Services (worker / MQTT)</button>
            <button type="button" className="btn-ghost" onClick={() => { db.reload(); services.reload(); }}>Re-check now</button>
          </div>

          {tab === 'database' && (
            db.loading ? <Loading label="Pinging database…" /> : db.error ? <ErrorBox message={db.error} /> : db.data ? (
              <div className="card">
                <div className="spread"><strong>MongoDB</strong><span className="muted">checked {formatTime(db.data.checked_at)}</span></div>
                <BoolRow label="Connection" value={db.data.ping} />
                <BoolRow label="Ping" value={db.data.ping} />
                <BoolRow label="Read check" value={db.data.read_check} />
                <BoolRow label="Safe write check" value={db.data.write_check} />
                <div className="spread" style={{ padding: '6px 0', borderBottom: '1px solid var(--border)' }}><span>Latency</span><span>{db.data.latency_ms} ms</span></div>
                <div className="spread" style={{ padding: '6px 0', borderBottom: '1px solid var(--border)' }}><span>Store mode</span><span>{db.data.mode}{db.data.mode === 'memory' ? ' (dev in-memory — set MONGODB_URI for Atlas persistence)' : ''}</span></div>
                <div className="spread" style={{ padding: '6px 0' }}><span>Provider metrics</span><span className="muted">{db.data.provider_metrics}{db.data.provider_metrics_note ? ` — ${db.data.provider_metrics_note}` : ''}</span></div>
              </div>
            ) : null
          )}

          {tab === 'services' && (
            services.loading ? <Loading label="Checking services…" /> : services.error ? <ErrorBox message={services.error} /> : services.data ? (
              <div className="card">
                <div className="spread" style={{ padding: '6px 0', borderBottom: '1px solid var(--border)' }}>
                  <span>API</span><span className="row"><StatusDot tone={healthTone(services.data.api.status)} />{services.data.api.status}</span>
                </div>
                <div className="spread" style={{ padding: '6px 0', borderBottom: '1px solid var(--border)' }}>
                  <span>Worker heartbeat</span>
                  <span className="row"><StatusDot tone={healthTone(services.data.worker.status)} />{services.data.worker.status} · last {formatTime(services.data.worker.last_heartbeat_at)}</span>
                </div>
                <div className="spread" style={{ padding: '6px 0', borderBottom: '1px solid var(--border)' }}>
                  <span>MQTT broker</span>
                  <span className="row"><StatusDot tone={healthTone(services.data.mqtt.status === 'configured' ? 'available' : 'unknown')} />{services.data.mqtt.status}{services.data.mqtt.broker_host ? ` · ${services.data.mqtt.broker_host}` : ''}</span>
                </div>
                <p className="muted">Worker = top-level worker/ process heartbeat. MQTT stays “not configured” until MQTT_ENABLED=true with a broker (see worker/README).</p>
              </div>
            ) : null
          )}
        </>
      )}
    </div>
  );
}
