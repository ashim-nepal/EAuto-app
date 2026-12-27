import React, { useState } from 'react';
import * as api from '../../services/api';
import { Empty, ErrorBox, Loading, OkBox, useAsync } from '../../components/ui';
import { IconActivity, IconBell, IconRefresh } from '../../components/icons';
import { formatTime } from '../../types';
import type { Device, HourlyRecord, LatestState } from '../../types';

function numField(payload: Record<string, unknown> | undefined, key: string): number | null {
  const v = payload?.[key];
  return typeof v === 'number' ? v : null;
}

export function TelemetryPage() {
  const projects = useAsync(() => api.fetchProjects(), []);
  const [projectId, setProjectId] = useState('');
  const devices = useAsync(() => (projectId ? api.fetchDevices(projectId) : Promise.resolve([] as Device[])), [projectId]);
  const [deviceId, setDeviceId] = useState('');
  const latest = useAsync(() => (projectId ? api.fetchLatestTelemetry(projectId) : Promise.resolve([] as LatestState[])), [projectId]);
  const hourly = useAsync(() => (projectId ? api.fetchHourlyTelemetry(projectId, { deviceId: deviceId || undefined }) : Promise.resolve({ items: [] as HourlyRecord[], total: 0 })), [projectId, deviceId]);
  const alerts = useAsync(() => api.fetchAlerts(projectId ? projectId : undefined), [projectId]);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function run(fn: () => Promise<unknown>, ok: string) {
    setError(null);
    setNotice(null);
    try {
      await fn();
      setNotice(ok);
      latest.reload();
      hourly.reload();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Action failed');
    }
  }

  async function onDownload(format: 'csv' | 'json', granularity: 'hourly' | 'raw') {
    if (!projectId) return;
    setError(null);
    setNotice(null);
    try {
      const blob = await api.downloadTelemetry(projectId, { format, granularity, deviceId: deviceId || undefined });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${projectId}-${granularity}.${format}`;
      a.click();
      URL.revokeObjectURL(url);
      setNotice(`Download started (${granularity}/${format}).`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Download failed');
    }
  }

  return (
    <div>
      <h1>Telemetry & Project Atmos</h1>
      <p className="subtitle">Project Atmos readings arrive from the Arduino Uno via the COM3 gateway (newline-delimited JSON). Payload fields are normalised (temperature -&gt; temperature_c, humidity -&gt; relative_humidity_pct), status changes are logged, and completed hours are averaged into <code>telemetry_hourly</code> records which are kept; raw rows are pruned after the retention window (24h by default).</p>
      <ErrorBox message={error ?? projects.error} />
      <OkBox message={notice} />

      <div className="card">
        <div className="field">
          <label>Project</label>
          <select value={projectId} onChange={(e) => { setProjectId(e.target.value); setDeviceId(''); }}>
            <option value="">Select a project...</option>
            {(projects.data ?? []).map((p) => (
              <option key={p.id} value={p.id}>{p.name} ({p.id})</option>
            ))}
          </select>
        </div>
        {projectId && (
          <>
            <div className="field">
              <label>Device (optional filter)</label>
              <select value={deviceId} onChange={(e) => setDeviceId(e.target.value)}>
                <option value="">All devices</option>
                {(devices.data ?? []).map((d) => (
                  <option key={d.id} value={d.id}>{d.name}</option>
                ))}
              </select>
            </div>
            <div className="row">
              <button type="button" className="btn-ghost" onClick={() => run(() => api.triggerRollup(projectId, deviceId || undefined), 'Rollup triggered: completed hours averaged, aged raw rows pruned.')}>
                <IconRefresh size={15} /> Trigger rollup
              </button>
              <button type="button" className="btn-ghost" onClick={() => run(() => api.triggerRollup(projectId, deviceId || undefined), 'Rollup triggered (current hour included).')}>
                <IconRefresh size={15} /> Rollup + current hour
              </button>
            </div>
            <div className="row" style={{ marginTop: 8 }}>
              <span className="muted">Export:</span>
              <button type="button" className="btn-ghost" onClick={() => onDownload('csv', 'hourly')}>CSV (hourly)</button>
              <button type="button" className="btn-ghost" onClick={() => onDownload('json', 'hourly')}>JSON (hourly)</button>
              <button type="button" className="btn-ghost" onClick={() => onDownload('csv', 'raw')}>CSV (raw)</button>
              <button type="button" className="btn-ghost" onClick={() => onDownload('json', 'raw')}>JSON (raw)</button>
            </div>
          </>
        )}
      </div>

      {!projectId ? (
        <Empty message="Select a project to view Atmos telemetry." />
      ) : latest.loading ? (
        <Loading label="Loading latest Atmos states..." />
      ) : latest.error ? (
        <ErrorBox message={latest.error} />
      ) : !latest.data?.length ? (
        <Empty message="No Atmos device states yet. Register a device (Devices & Credentials) or ingest telemetry via the device API." />
      ) : (
        <div className="card" style={{ overflowX: 'auto' }}>
          <h3 style={{ marginTop: 0 }}>Latest Atmos device states (status comes from threshold evaluation)</h3>
          <table>
            <thead><tr><th>Device</th><th>Status</th><th>Temp (deg C)</th><th>Humidity (%)</th><th>Sensor</th><th>Seq</th><th>Updated</th></tr></thead>
            <tbody>
              {latest.data.map((s) => (
                <tr key={s.id}>
                  <td>{s.device_id}</td>
                  <td><span className="badge">{s.status ?? 'unknown'}</span></td>
                  <td>{numField(s.payload, 'temperature_c') ?? '—'}</td>
                  <td>{numField(s.payload, 'relative_humidity_pct') ?? '—'}</td>
                  <td>{s.sensor_ok === false ? 'FAIL' : s.sensor_ok === true ? 'OK' : '—'}</td>
                  <td>{s.sequence ?? '—'}</td>
                  <td style={{ whiteSpace: 'nowrap' }}>{s.received_at ? formatTime(s.received_at) : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {projectId && hourly.loading ? (
        <Loading label="Loading hourly rollups..." />
      ) : projectId && hourly.error ? (
        <ErrorBox message={hourly.error} />
      ) : projectId && !hourly.data?.items.length ? (
        <Empty message="No hourly rollups yet. Completed hours are averaged (worker or the rollup button) and raw rows are pruned after retention." />
      ) : projectId ? (
        <div className="card" style={{ overflowX: 'auto' }}>
          <h3 style={{ marginTop: 0 }}>Hourly rollups (kept for graphs/exports)</h3>
          <table>
            <thead><tr><th>Hour start</th><th>Device</th><th>Samples</th><th>Temp avg / min / max</th><th>Humidity avg / min / max</th><th>Sensor errors</th></tr></thead>
            <tbody>
              {(hourly.data?.items ?? []).map((r) => (
                <tr key={r.id}>
                  <td style={{ whiteSpace: 'nowrap' }}>{formatTime(r.hour_start)}</td>
                  <td>{r.device_id}</td>
                  <td>{r.samples}</td>
                  <td>{r.temperature_c ? `${r.temperature_c.avg} / ${r.temperature_c.min} / ${r.temperature_c.max}` : '—'}</td>
                  <td>{r.relative_humidity_pct ? `${r.relative_humidity_pct.avg} / ${r.relative_humidity_pct.min} / ${r.relative_humidity_pct.max}` : '—'}</td>
                  <td>{r.sensor_error_count}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      {projectId && alerts.loading ? (
        <Loading label="Loading alerts..." />
      ) : projectId && alerts.error ? (
        <ErrorBox message={alerts.error} />
      ) : projectId && !alerts.data?.length ? (
        <Empty message="No alerts. Alerts are created only when an Atmos status changes to warning/critical/sensor_error." />
      ) : projectId ? (
        <div className="card" style={{ overflowX: 'auto' }}>
          <h3 style={{ marginTop: 0 }}>Alerts</h3>
          <table>
            <thead><tr><th>Severity</th><th>Title</th><th>Message</th><th>Device</th><th>State</th><th>Time</th></tr></thead>
            <tbody>
              {(alerts.data ?? []).map((a) => (
                <tr key={a.id}>
                  <td>{a.severity ?? '—'}</td>
                  <td>{a.title ?? '—'}</td>
                  <td>{a.message ?? '—'}</td>
                  <td className="muted">{a.device_id ?? '—'}</td>
                  <td><span className="badge">{a.state ?? 'active'}</span></td>
                  <td style={{ whiteSpace: 'nowrap' }}>{a.created_at ? formatTime(a.created_at) : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      <p className="muted">
        <IconActivity size={14} /> Device ingestion uses the X-Device-Key header (device API key). The serial gateway reads COM3 by default
        (EAUTO_SERIAL_PORT overrides) and posts newline-delimited JSON per reading.
      </p>
      <p className="muted">
        <IconBell size={14} /> Alerts with <code>acknowledged</code> state are terminal; acknowledgement requires the alerts.acknowledge
        permission.
      </p>
      <p className="muted">
        <IconRefresh size={14} /> Exports require telemetry.export; hourly granularity uses the averaged records (raw is pruned
        after retention).
      </p>
    </div>
  );
}
