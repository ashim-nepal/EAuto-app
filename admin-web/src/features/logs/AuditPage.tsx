import React from 'react';
import * as api from '../../services/api';
import { Empty, ErrorBox, Loading, useAsync } from '../../components/ui';
import { formatTime } from '../../types';

export function AuditPage() {
  const audit = useAsync(() => api.fetchAuditLogs(), []);

  return (
    <div>
      <h1>Audit logs</h1>
      <p className="subtitle">Security & admin history (super-admin only, append-only for normal admins): logins, access grants/revocations, disables, session revocations and log deletions.</p>
      {audit.loading ? (
        <Loading label="Loading audit logs…" />
      ) : audit.error ? (
        <ErrorBox message={audit.error} />
      ) : !audit.data?.items.length ? (
        <Empty message="No audit records yet. Sign-ins and admin actions will appear here." />
      ) : (
        <div className="card" style={{ overflowX: 'auto' }}>
          <table>
            <thead><tr><th>Time</th><th>Action</th><th>Actor</th><th>Project</th><th>Details</th></tr></thead>
            <tbody>
              {audit.data.items.map((a) => (
                <tr key={a.id}>
                  <td style={{ whiteSpace: 'nowrap' }}>{formatTime(a.created_at)}</td>
                  <td><code>{a.action}</code></td>
                  <td className="muted">{a.actor_user_id ?? '—'}</td>
                  <td className="muted">{a.project_id ?? '—'}</td>
                  <td className="muted">{a.details ? JSON.stringify(a.details) : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="muted">{audit.data.total} record(s) · page 1</p>
        </div>
      )}
    </div>
  );
}
