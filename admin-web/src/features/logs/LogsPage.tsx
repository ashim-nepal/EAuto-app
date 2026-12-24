import React, { useState } from 'react';
import * as api from '../../services/api';
import { Empty, ErrorBox, Loading, OkBox, useAsync } from '../../components/ui';
import { formatTime } from '../../types';

const SEVERITIES = ['all', 'info', 'warning', 'error'];

function severityColor(s: string): string {
  if (s === 'error' || s === 'critical') return 'var(--danger)';
  if (s === 'warning') return 'var(--warning)';
  return 'var(--muted)';
}

export function LogsPage() {
  const projects = useAsync(() => api.fetchProjects(), []);
  const [projectId, setProjectId] = useState('');
  const [severity, setSeverity] = useState('all');
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const logs = useAsync(() => (projectId ? api.fetchProjectLogs(projectId, severity) : Promise.resolve({ items: [], total: 0 })), [projectId, severity]);

  async function run(fn: () => Promise<unknown>, ok: string) {
    setError(null);
    setNotice(null);
    try {
      await fn();
      setNotice(ok);
      logs.reload();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Action failed');
    }
  }

  return (
    <div>
      <h1>Project logs</h1>
      <p className="subtitle">User-facing project activity. Deleting (soft-delete) requires logs.delete and writes an audit record. Clearing project logs never deletes telemetry, commands or audit history. Local joystick movement is not logged centrally.</p>
      <ErrorBox message={error ?? projects.error} />
      <OkBox message={notice} />

      <div className="card">
        <div className="field">
          <label>Project</label>
          <select value={projectId} onChange={(e) => setProjectId(e.target.value)}>
            <option value="">Select a project…</option>
            {(projects.data ?? []).map((p) => (
              <option key={p.id} value={p.id}>{p.name} ({p.id})</option>
            ))}
          </select>
        </div>
        <div className="row">
          {SEVERITIES.map((s) => (
            <button key={s} type="button" className={`chip ${severity === s ? 'active' : ''}`} onClick={() => setSeverity(s)}>{s}</button>
          ))}
        </div>
        {projectId && !confirmClear && (
          <div style={{ marginTop: 12 }}>
            <button type="button" className="btn-ghost btn-danger" onClick={() => setConfirmClear(true)}>Clear all project logs…</button>
          </div>
        )}
        {projectId && confirmClear && (
          <div className="card" style={{ marginTop: 12 }}>
            <p style={{ marginTop: 0 }}>Clear ALL logs in this project? This is audited. Telemetry, commands and audit logs remain intact.</p>
            <div className="row">
              <button
                type="button"
                className="btn-ghost btn-danger"
                onClick={async () => {
                  await run(() => api.clearLogs(projectId), 'Project logs cleared (soft-delete). Telemetry and audit history untouched.');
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

      {!projectId ? (
        <Empty message="Select a project to view its logs." />
      ) : logs.loading ? (
        <Loading label="Loading logs…" />
      ) : logs.error ? (
        <ErrorBox message={logs.error} />
      ) : !logs.data?.items.length ? (
        <Empty message="No logs match this filter." />
      ) : (
        <div className="card" style={{ overflowX: 'auto' }}>
          <table>
            <thead><tr><th>Time</th><th>Severity</th><th>Category</th><th>Message</th><th>Device</th><th /></tr></thead>
            <tbody>
              {logs.data.items.map((log) => (
                <tr key={log.id}>
                  <td style={{ whiteSpace: 'nowrap' }}>{formatTime(log.created_at)}</td>
                  <td><span className="badge" style={{ color: severityColor(log.severity) }}>{log.severity.toUpperCase()}</span></td>
                  <td>{log.category}</td>
                  <td>{log.message}</td>
                  <td className="muted">{log.device_id ?? '—'}</td>
                  <td>
                    <button
                      type="button"
                      className="btn-ghost btn-danger"
                      onClick={() => run(() => api.deleteLog(projectId, log.id), 'Log deleted (soft-delete, audited).')}
                    >
                      Delete
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="muted">{logs.data.total} log(s) total · page 1</p>
        </div>
      )}
    </div>
  );
}
