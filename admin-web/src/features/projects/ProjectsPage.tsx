import React, { useState } from 'react';
import { useAuth } from '../../app/AuthContext';
import * as api from '../../services/api';
import { Empty, ErrorBox, Loading, OkBox, useAsync } from '../../components/ui';
import type { Project } from '../../types';

const PRESETS = ['viewer', 'operator', 'project_admin'];

export function ProjectsPage() {
  const { user } = useAuth();
  const isSuper = user?.platform_role === 'super_admin';
  const projects = useAsync(() => api.fetchProjects(), []);
  const users = useAsync(() => api.fetchUsers(), []);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState({ id: '', name: '', module_id: 'atmos', description: '' });
  const [selected, setSelected] = useState<Project | null>(null);
  const [grantUserId, setGrantUserId] = useState('');
  const [grantPreset, setGrantPreset] = useState('viewer');
  const access = useAsync(() => (selected ? api.fetchAccess(selected.id) : Promise.resolve([])), [selected?.id]);

  async function run(fn: () => Promise<unknown>, ok: string) {
    setError(null);
    setNotice(null);
    try {
      await fn();
      setNotice(ok);
      projects.reload();
      access.reload();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Action failed');
    }
  }

  async function onCreate(e: React.FormEvent) {
    e.preventDefault();
    await run(
      () => api.createProject({ id: form.id || undefined, name: form.name, module_id: form.module_id, description: form.description || undefined }),
      'Project created. Now grant users access below.',
    );
    setForm({ id: '', name: '', module_id: 'atmos', description: '' });
  }

  async function onGrant(e: React.FormEvent) {
    e.preventDefault();
    if (!selected || !grantUserId) return;
    await run(() => api.upsertAccess(selected.id, grantUserId, { preset: grantPreset }), `Access granted (${grantPreset}). The user's next project list reflects it immediately.`);
  }

  return (
    <div>
      <h1>Projects & access</h1>
      <p className="subtitle">Create projects and assign users with viewer / operator / project_admin presets (or custom permissions via the API). Revoking blocks API access immediately.</p>
      <ErrorBox message={error ?? projects.error} />
      <OkBox message={notice} />

      <form className="card" onSubmit={onCreate}>
        <h3 style={{ marginTop: 0 }}>Create project</h3>
        <div className="field"><label>Project ID (optional stable slug, e.g. project-atmos)</label><input value={form.id} onChange={(e) => setForm({ ...form, id: e.target.value })} /></div>
        <div className="field"><label>Name</label><input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required /></div>
        <div className="field"><label>Module ID</label><input value={form.module_id} onChange={(e) => setForm({ ...form, module_id: e.target.value })} /></div>
        <div className="field"><label>Description</label><input value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></div>
        <button type="submit" className="btn">Create project</button>
      </form>

      <h2>Projects</h2>
      {projects.loading ? (
        <Loading label="Loading projects…" />
      ) : !projects.data?.length ? (
        <Empty message="No projects yet." />
      ) : (
        projects.data.map((p) => (
          <div key={p.id} className="card">
            <div className="spread">
              <div>
                <strong>{p.name}</strong> <span className="muted">· {p.module_id ?? 'generic'} · {p.id}</span>
                {p.description ? <div className="muted">{p.description}</div> : null}
              </div>
              <button type="button" className="btn-ghost" onClick={() => setSelected(selected?.id === p.id ? null : p)}>
                {selected?.id === p.id ? 'Hide access' : 'Manage access'}
              </button>
            </div>
            {selected?.id === p.id && (
              <div style={{ marginTop: 14 }}>
                {isSuper ? (
                  <form onSubmit={onGrant}>
                    <div className="row">
                      <select value={grantUserId} onChange={(e) => setGrantUserId(e.target.value)} required>
                        <option value="">Select user…</option>
                        {(users.data ?? []).map((u) => (
                          <option key={u.id} value={u.id}>{u.email} ({u.platform_role})</option>
                        ))}
                      </select>
                      <select value={grantPreset} onChange={(e) => setGrantPreset(e.target.value)}>
                        {PRESETS.map((pr) => <option key={pr} value={pr}>{pr}</option>)}
                      </select>
                      <button type="submit" className="btn">Grant access</button>
                    </div>
                  </form>
                ) : (
                  <p className="muted">Only super-admins can change grants. Current grants (read-only):</p>
                )}
                {access.loading ? (
                  <Loading label="Loading grants…" />
                ) : access.error ? (
                  <ErrorBox message={access.error} />
                ) : !access.data?.length ? (
                  <p className="muted">No grants yet for this project.</p>
                ) : (
                  <table>
                    <thead><tr><th>User</th><th>Preset</th><th>Permissions</th><th /></tr></thead>
                    <tbody>
                      {access.data.map((g) => (
                        <tr key={g.id}>
                          <td>{g.user_email ?? g.user_id}</td>
                          <td>{g.preset ?? 'custom'}</td>
                          <td className="muted">{g.permissions.join(', ')}</td>
                          <td>
                            {isSuper && (
                              <button type="button" className="btn-ghost btn-danger" onClick={() => run(() => api.deleteAccess(p.id, g.user_id), 'Access revoked — subsequent API calls are blocked.')}>
                                Revoke
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            )}
          </div>
        ))
      )}
    </div>
  );
}
