import React, { useEffect, useMemo, useState } from 'react';
import * as api from '../../services/api';
import { Empty, ErrorBox, Loading, OkBox, useAsync } from '../../components/ui';
import { IconActivity, IconBell, IconRefresh, IconTrash } from '../../components/icons';
import { formatTime } from '../../types';
import type { Device, HourlyRecord, LatestState, TierRecord } from '../../types';

function numField(payload: Record<string, unknown> | undefined, key: string): number | null {
  const v = payload?.[key];
  return typeof v === 'number' ? v : null;
}

type Field = 'temperature_c' | 'relative_humidity_pct';

const RANGES: { label: string; hours: number }[] = [
  { label: '30m', hours: 0.5 },
  { label: '1H', hours: 1 },
  { label: '6H', hours: 6 },
  { label: '24H', hours: 24 },
  { label: '7D', hours: 168 },
  { label: '30D', hours: 720 },
];

function LineChart({ values, warning, critical, color }: { values: number[]; warning?: number; critical?: number; color: string }) {
  const W = 720;
  const H = 190;
  const PAD = 10;
  if (!values.length) return <p className="muted">No numeric data yet for this range.</p>;
  const all = [...values, ...(warning !== undefined ? [warning] : []), ...(critical !== undefined ? [critical] : [])];
  let min = Math.min(...all);
  let max = Math.max(...all);
  if (min === max) { min -= 1; max += 1; }
  const spanPad = (max - min) * 0.15;
  min -= spanPad;
  max += spanPad;
  const x = (i: number) => (values.length === 1 ? W / 2 : PAD + (i * (W - PAD * 2)) / (values.length - 1));
  const y = (v: number) => H - PAD - ((v - min) / (max - min)) * (H - PAD * 2);
  const pts = values.map((v, i) => `${x(i)},${y(v)}`).join(' ');
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" height={H} role="img" aria-label="Atmos line chart">
      {[0.25, 0.5, 0.75].map((f) => (
        <line key={String(f)} x1={PAD} x2={W - PAD} y1={H * f} y2={H * f} stroke="#cbd5e1" strokeWidth="0.7" opacity="0.6" />
      ))}
      {warning !== undefined && (
        <>
          <line x1={PAD} x2={W - PAD} y1={y(warning)} y2={y(warning)} stroke="#f59e0b" strokeWidth="1.2" strokeDasharray="6,4" />
          <text x={W - PAD - 2} y={y(warning) - 4} fill="#b45309" fontSize="11" textAnchor="end">{`warn ${warning}`}</text>
        </>
      )}
      {critical !== undefined && (
        <>
          <line x1={PAD} x2={W - PAD} y1={y(critical)} y2={y(critical)} stroke="#f43f5e" strokeWidth="1.2" strokeDasharray="6,4" />
          <text x={W - PAD - 2} y={y(critical) - 4} fill="#be123c" fontSize="11" textAnchor="end">{`critical ${critical}`}</text>
        </>
      )}
      <polyline points={pts} fill="none" stroke={color} strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={x(values.length - 1)} cy={y(values[values.length - 1])} r="4" fill={color} />
    </svg>
  );
}

export function TelemetryPage() {
  const projects = useAsync(() => api.fetchProjects(), []);
  const [projectId, setProjectId] = useState('');
  const devices = useAsync(() => (projectId ? api.fetchDevices(projectId) : Promise.resolve([] as Device[])), [projectId]);
  const [deviceId, setDeviceId] = useState('');
  const [rangeHours, setRangeHours] = useState(1);
  const [field, setField] = useState<Field>('temperature_c');
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);

  const latest = useAsync(() => (projectId ? api.fetchLatestTelemetry(projectId) : Promise.resolve([] as LatestState[])), [projectId]);
  const hourly = useAsync(() => (projectId ? api.fetchHourlyTelemetry(projectId, { deviceId: deviceId || undefined }) : Promise.resolve({ items: [] as HourlyRecord[], total: 0 })), [projectId, deviceId]);
  const sixHourly = useAsync(() => (projectId ? api.fetchSixHourlyTelemetry(projectId, { deviceId: deviceId || undefined }) : Promise.resolve({ items: [] as TierRecord[], total: 0 })), [projectId, deviceId]);
  const series = useAsync(() => {
    if (!projectId) return Promise.resolve({ items: [], total: 0, granularity: 'auto' });
    const to = new Date();
    const from = new Date(to.getTime() - rangeHours * 3600_000);
    return api.fetchTelemetrySeries(projectId, { deviceId: deviceId || undefined, from: from.toISOString(), to: to.toISOString(), granularity: 'auto' });
  }, [projectId, deviceId, rangeHours]);
  const alerts = useAsync(() => api.fetchAlerts(projectId ? projectId : undefined), [projectId]);
  const atmosLogs = useAsync(() => (projectId ? api.fetchAtmosLogs(projectId) : Promise.resolve({ items: [], total: 0 })), [projectId]);

  function reloadAll() {
    latest.reload();
    hourly.reload();
    sixHourly.reload();
    series.reload();
    alerts.reload();
    atmosLogs.reload();
  }

  useEffect(() => {
    if (!autoRefresh || !projectId) return undefined;
    const timer = setInterval(reloadAll, 15000);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoRefresh, projectId]);

  async function run(fn: () => Promise<unknown>, ok: string) {
    setError(null);
    setNotice(null);
    try {
      await fn();
      setNotice(ok);
      reloadAll();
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

  const chartData = useMemo(() => {
    const values: number[] = [];
    for (const p of series.data?.items ?? []) {
      const v = field === 'temperature_c' ? p.temperature_c : p.relative_humidity_pct;
      if (typeof v === 'number') values.push(v);
    }
    return values;
  }, [series.data, field]);

  const chartStats = useMemo(() => {
    if (!chartData.length) return null;
    return {
      current: chartData[chartData.length - 1],
      avg: Math.round((chartData.reduce((a, b) => a + b, 0) / chartData.length) * 100) / 100,
      min: Math.min(...chartData),
      max: Math.max(...chartData),
    };
  }, [chartData]);

  const latestList = latest.data ?? [];
  const thresholds = latestList[0]?.thresholds ?? null;
  const warningLine = field === 'temperature_c' ? (thresholds?.temperature_warning ?? 30) : (thresholds?.humidity_warning ?? 70);
  const criticalLine = field === 'temperature_c' ? (thresholds?.temperature_critical ?? 35) : (thresholds?.humidity_critical ?? 80);
  const liveCount = latestList.filter((s) => s.is_live).length;

  return (
    <div>
      <h1>Telemetry & Project Atmos</h1>
      <p className="subtitle">Project Atmos readings arrive from the Arduino Uno via the COM3 gateway at 9600 baud (newline-delimited JSON, every ~2.5s). Storage keeps 1 record per 15s, averaged to 10-min, hourly and 6-hourly (4/day) tiers; each finer tier is deleted once its average is kept. Status changes are logged; steady readings stay silent.</p>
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
              <button type="button" className="btn-ghost" onClick={() => run(() => api.triggerRollup(projectId, deviceId || undefined), 'Rollup ladder run: 15s to 10-min to hourly to 6-hourly, finer tiers pruned.')}>
                <IconRefresh size={15} /> Trigger rollup ladder
              </button>
              <button type="button" className="btn-ghost" onClick={() => run(() => api.triggerRollup(projectId, deviceId || undefined, true), 'Rollup ladder run including the current (incomplete) buckets.')}>
                <IconRefresh size={15} /> Rollup + current buckets
              </button>
              <button type="button" className="btn-ghost" onClick={reloadAll}>
                <IconRefresh size={15} /> Refresh now
              </button>
              <button type="button" className={`chip ${autoRefresh ? 'active' : ''}`} onClick={() => setAutoRefresh((v) => !v)}>
                Auto-refresh {autoRefresh ? 'ON (15s)' : 'OFF'}
              </button>
            </div>
            <div className="row" style={{ marginTop: 8 }}>
              <span className="muted">Export:</span>
              <button type="button" className="btn-ghost" onClick={() => onDownload('csv', 'hourly')}>CSV (hourly)</button>
              <button type="button" className="btn-ghost" onClick={() => onDownload('json', 'hourly')}>JSON (hourly)</button>
              <button type="button" className="btn-ghost" onClick={() => onDownload('csv', 'raw')}>CSV (raw 15s)</button>
              <button type="button" className="btn-ghost" onClick={() => onDownload('json', 'raw')}>JSON (raw 15s)</button>
            </div>
          </>
        )}
      </div>

      {!projectId ? (
        <Empty message="Select a project to view Atmos telemetry." />
      ) : latest.loading && !latest.data ? (
        <Loading label="Loading latest Atmos states..." />
      ) : latest.error && !latest.data ? (
        <ErrorBox message={latest.error} />
      ) : !latestList.length ? (
        <Empty message="No Atmos device states yet. Ensure the COM3 gateway is running (device-gateway/run-gateway.ps1) with the Serial Monitor closed." />
      ) : (
        <div className="card" style={{ overflowX: 'auto' }}>
          <h3 style={{ marginTop: 0 }}>Live Atmos status - {liveCount} of {latestList.length} devices live{latest.loading ? ' (refreshing...)' : ''}</h3>
          <table>
            <thead><tr><th>Device</th><th>Live</th><th>Sensor</th><th>Status</th><th>Temp (deg C)</th><th>Humidity (%)</th><th>Sensor OK</th><th>Seq</th><th>Updated</th></tr></thead>
            <tbody>
              {latestList.map((s) => (
                <tr key={s.id}>
                  <td>{s.device_id}</td>
                  <td><span className="badge">{s.is_live ? 'LIVE' : 'OFFLINE'}</span></td>
                  <td><span className="badge">{s.sensor_active ? 'ACTIVE' : 'INACTIVE'}</span></td>
                  <td><span className="badge">{s.status ?? 'unknown'}</span></td>
                  <td>{numField(s.payload, 'temperature_c') ?? '-'}</td>
                  <td>{numField(s.payload, 'relative_humidity_pct') ?? '-'}</td>
                  <td>{s.sensor_ok === false ? 'FAIL' : s.sensor_ok === true ? 'OK' : '-'}</td>
                  <td>{s.sequence ?? '-'}</td>
                  <td style={{ whiteSpace: 'nowrap' }}>{s.received_at ? `${formatTime(s.received_at)}${typeof s.age_seconds === 'number' ? ` (${Math.round(s.age_seconds)}s ago)` : ''}` : '-'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {projectId && (
        <div className="card" style={{ overflowX: 'auto' }}>
          <h3 style={{ marginTop: 0 }}>{field === 'temperature_c' ? 'Temperature' : 'Humidity'} graph</h3>
          <div className="row">
            <button type="button" className={`chip ${field === 'temperature_c' ? 'active' : ''}`} onClick={() => setField('temperature_c')}>Temperature</button>
            <button type="button" className={`chip ${field === 'relative_humidity_pct' ? 'active' : ''}`} onClick={() => setField('relative_humidity_pct')}>Humidity</button>
            <span className="muted">Range:</span>
            {RANGES.map((r) => (
              <button key={r.label} type="button" className={`chip ${r.hours === rangeHours ? 'active' : ''}`} onClick={() => setRangeHours(r.hours)}>{r.label}</button>
            ))}
          </div>
          {series.loading && !series.data ? (
            <Loading label="Loading graph series..." />
          ) : series.error ? (
            <ErrorBox message={series.error} />
          ) : (
            <>
              <LineChart values={chartData} warning={warningLine} critical={criticalLine} color={field === 'temperature_c' ? '#ea580c' : '#0891b2'} />
              <p className="muted">
                {series.data ? `Tier: ${series.data.granularity} - ${series.data.total} points` : ''}
                {chartStats ? ` - now ${chartStats.current}, avg ${chartStats.avg}, min ${chartStats.min}, max ${chartStats.max}` : ''}
              </p>
            </>
          )}
        </div>
      )}

      {projectId && hourly.loading ? (
        <Loading label="Loading hourly rollups..." />
      ) : projectId && hourly.error ? (
        <ErrorBox message={hourly.error} />
      ) : projectId && !hourly.data?.items.length ? (
        <Empty message="No hourly records yet today. Completed hours are averaged from 10-min records and promoted to 6-hourly after each 6-hour block." />
      ) : projectId ? (
        <div className="card" style={{ overflowX: 'auto' }}>
          <h3 style={{ marginTop: 0 }}>Hourly records (today, before 6-hour promotion)</h3>
          <table>
            <thead><tr><th>Hour start</th><th>Device</th><th>Samples</th><th>Temp avg / min / max</th><th>Humidity avg / min / max</th><th>Sensor errors</th></tr></thead>
            <tbody>
              {(hourly.data?.items ?? []).map((r) => (
                <tr key={r.id}>
                  <td style={{ whiteSpace: 'nowrap' }}>{formatTime(r.hour_start)}</td>
                  <td>{r.device_id}</td>
                  <td>{r.samples}</td>
                  <td>{r.temperature_c ? `${r.temperature_c.avg} / ${r.temperature_c.min} / ${r.temperature_c.max}` : '-'}</td>
                  <td>{r.relative_humidity_pct ? `${r.relative_humidity_pct.avg} / ${r.relative_humidity_pct.min} / ${r.relative_humidity_pct.max}` : '-'}</td>
                  <td>{r.sensor_error_count}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      {projectId && sixHourly.data && !!sixHourly.data.items.length && (
        <div className="card" style={{ overflowX: 'auto' }}>
          <h3 style={{ marginTop: 0 }}>6-hourly records (4 per day, long-term)</h3>
          <table>
            <thead><tr><th>Block start</th><th>Device</th><th>Samples</th><th>Temp avg / min / max</th><th>Humidity avg / min / max</th><th>Sensor errors</th></tr></thead>
            <tbody>
              {sixHourly.data.items.map((r) => (
                <tr key={r.id}>
                  <td style={{ whiteSpace: 'nowrap' }}>{formatTime(r.block_start ?? '')}</td>
                  <td>{r.device_id}</td>
                  <td>{r.samples}</td>
                  <td>{r.temperature_c ? `${r.temperature_c.avg} / ${r.temperature_c.min} / ${r.temperature_c.max}` : '-'}</td>
                  <td>{r.relative_humidity_pct ? `${r.relative_humidity_pct.avg} / ${r.relative_humidity_pct.min} / ${r.relative_humidity_pct.max}` : '-'}</td>
                  <td>{r.sensor_error_count}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {projectId && (
        <div className="card" style={{ overflowX: 'auto' }}>
          <h3 style={{ marginTop: 0 }}>Atmos status logs</h3>
          <p className="muted">Status-change events only (sensor errors, warnings, criticals, recoveries). Deleting requires logs.delete - super-admins always have full control. Deletion is audited server-side.</p>
          {atmosLogs.loading && !atmosLogs.data ? (
            <Loading label="Loading Atmos logs..." />
          ) : atmosLogs.error ? (
            <ErrorBox message={atmosLogs.error} />
          ) : !atmosLogs.data?.items.length ? (
            <Empty message="No Atmos status changes logged yet. Steady normal readings intentionally produce no logs." />
          ) : (
            <table>
              <thead><tr><th>Time</th><th>Severity</th><th>Message</th><th>Device</th><th /></tr></thead>
              <tbody>
                {atmosLogs.data.items.map((log) => (
                  <tr key={log.id}>
                    <td style={{ whiteSpace: 'nowrap' }}>{formatTime(log.created_at)}</td>
                    <td><span className="badge">{(log.severity ?? 'info').toUpperCase()}</span></td>
                    <td>{log.message}</td>
                    <td className="muted">{log.device_id ?? '-'}</td>
                    <td>
                      {confirmDeleteId === log.id ? (
                        <span className="row">
                          <button type="button" className="btn-ghost btn-danger" onClick={() => run(() => api.deleteLog(projectId, log.id), 'Atmos log deleted (soft-delete, audited).').then(() => setConfirmDeleteId(null))}>Confirm delete</button>
                          <button type="button" className="btn-ghost" onClick={() => setConfirmDeleteId(null)}>Cancel</button>
                        </span>
                      ) : (
                        <button type="button" className="btn-ghost btn-danger" onClick={() => setConfirmDeleteId(log.id)}>
                          <IconTrash size={13} /> Delete
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {!confirmClear ? (
            <div style={{ marginTop: 12 }}>
              <button type="button" className="btn-ghost btn-danger" onClick={() => setConfirmClear(true)}>Clear ALL project logs (super-admin)...</button>
            </div>
          ) : (
            <div className="card" style={{ marginTop: 12 }}>
              <p style={{ marginTop: 0 }}>Clear ALL logs in this project? This is audited. Telemetry tiers, commands and audit logs remain intact.</p>
              <div className="row">
                <button
                  type="button"
                  className="btn-ghost btn-danger"
                  onClick={async () => {
                    await run(() => api.clearLogs(projectId), 'Project logs cleared (soft-delete, audited). Telemetry untouched.');
                    setConfirmClear(false);
                  }}
                >
                  Confirm clear
                </button>
                <button type="button" className="btn-ghost" onClick={() => setConfirmClear(false)}>Cancel</button>
              </div>
            </div>
          )}
        </div>
      )}

      {projectId && (alerts.loading ? (
        <Loading label="Loading alerts..." />
      ) : alerts.error ? (
        <ErrorBox message={alerts.error} />
      ) : !alerts.data?.length ? (
        <Empty message="No alerts. Alerts are created only when an Atmos status changes to warning/critical/sensor_error." />
      ) : (
        <div className="card" style={{ overflowX: 'auto' }}>
          <h3 style={{ marginTop: 0 }}>Alerts</h3>
          <table>
            <thead><tr><th>Severity</th><th>Title</th><th>Message</th><th>Device</th><th>State</th><th>Time</th></tr></thead>
            <tbody>
              {(alerts.data ?? []).map((a) => (
                <tr key={a.id}>
                  <td>{a.severity ?? '-'}</td>
                  <td>{a.title ?? '-'}</td>
                  <td>{a.message ?? '-'}</td>
                  <td className="muted">{a.device_id ?? '-'}</td>
                  <td><span className="badge">{a.state ?? 'active'}</span></td>
                  <td style={{ whiteSpace: 'nowrap' }}>{a.created_at ? formatTime(a.created_at) : '-'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}

      <p className="muted">
        <IconActivity size={14} /> Device ingestion uses the X-Device-Key header (device API key). The serial gateway reads COM3 at 9600 baud
        (EAUTO_SERIAL_PORT / EAUTO_SERIAL_BAUD override) and posts newline-delimited JSON per reading.
      </p>
      <p className="muted">
        <IconBell size={14} /> Alerts with <code>acknowledged</code> state are terminal; acknowledgement requires the alerts.acknowledge
        permission.
      </p>
      <p className="muted">
        <IconRefresh size={14} /> Exports require telemetry.export; hourly granularity uses the averaged records (raw 15s rows are pruned
        after the 10-minute rollup).
      </p>
    </div>
  );
}
