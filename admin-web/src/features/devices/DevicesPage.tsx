import React, { useState } from 'react';
import * as api from '../../services/api';
import { Empty, ErrorBox, Loading, OkBox, StatusDot, useAsync } from '../../components/ui';
import { formatTime, type DeviceWithKey } from '../../types';

export function DevicesPage() {
  const projects = useAsync(() => api.fetchProjects(), []);
  const [projectId, setProjectId] = useState('');
  const devices = useAsync(() => (projectId ? api.fetchDevices(projectId) : Promise.resolve([])), [projectId]);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState({ device_key: '', name: '', hardware_platform: 'ESP32', capabilities: 'temperature.read,humidity.read' });
  const [newKey, setNewKey] = useState<DeviceWithKey | null>(null);

  async function onCreate(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setNewKey(null);
    try {
      const caps = form.capabilities.split(',').map((c) => c.trim()).filter(Boolean);
      const created = await api.createDevice(projectId, { device_key: form.device_key, name: form.name, hardware_platform: form.hardware_platform, capabilities: caps });
      setNewKey(created);
      setNotice('Device registered. Copy the API key now — only its hash is stored server-side.');
      devices.reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Register failed');
    }
  }

  return (
    <div>
      <h1>Devices & credentials</h1>
      <p className="subtitle">Register devices with capabilities. The device API key is shown once at registration; the backend stores only its hash.</p>
      <ErrorBox message={error ?? projects.error} />
      <OkBox message={notice} />

      <div className="card">
        <div className="field" style={{ marginBottom: 0 }}>
          <label>Project</label>
          <select value={projectId} onChange={(e) => setProjectId(e.target.value)}>
            <option value="">Select a project…</option>
            {(projects.data ?? []).map((p) => (
              <option key={p.id} value={p.id}>{p.name} ({p.id})</option>
            ))}
          </select>
        </div>
      </div>

      {projectId && (
        <>
          <form className="card" onSubmit={onCreate}>
            <h3 style={{ marginTop: 0 }}>Register device</h3>
            <div className="field"><label>Device key (stable, e.g. atmos-station-001)</label><input value={form.device_key} onChange={(e) => setForm({ ...form, device_key: e.target.value })} required /></div>
            <div className="field"><label>Name</label><input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required /></div>
            <div className="field"><label>Hardware platform</label><input value={form.hardware_platform} onChange={(e) => setForm({ ...form, hardware_platform: e.target.value })} /></div>
            <div className="field"><label>Capabilities (comma-separated)</label><input value={form.capabilities} onChange={(e) => setForm({ ...form, capabilities: e.target.value })} /></div>
            <button type="submit" className="btn">Register device</button>
          </form>

          {newKey?.api_key && (
            <div className="card">
              <strong>New device API key (shown once)</strong>
              <div style={{ marginTop: 8 }}><code>{newKey.api_key}</code></div>
              <p className="muted">Send it as header <code>X-Device-Key</code> when posting telemetry / acknowledgements.</p>
            </div>
          )}

          {devices.loading ? (
            <Loading label="Loading devices…" />
          ) : devices.error ? (
            <ErrorBox message={devices.error} />
          ) : !devices.data?.length ? (
            <Empty message="No devices registered in this project yet." />
          ) : (
            <div className="card" style={{ overflowX: 'auto' }}>
              <table>
                <thead><tr><th>Device</th><th>Platform</th><th>Status</th><th>Last seen</th><th>Capabilities</th></tr></thead>
                <tbody>
                  {devices.data.map((d) => (
                    <tr key={d.id}>
                      <td><strong>{d.name}</strong><br /><span className="muted">{d.device_key} · fw {d.firmware_version ?? '—'}</span></td>
                      <td>{d.hardware_platform ?? '—'}</td>
                      <td><span className="row"><StatusDot tone={d.status === 'online' ? 'ok' : 'muted'} />{d.status ?? 'unknown'}</span></td>
                      <td>{formatTime(d.last_seen_at)}</td>
                      <td className="muted">{(d.capabilities ?? []).join(', ')}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </div>
  );
}
