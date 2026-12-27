import type {
  AccessGrant, AlertRecord, AuditLog, DatabaseHealth, Device, DeviceWithKey, HourlyRecord, LatestState, Overview, Project,
  ProjectLog, SeriesPoint, ServiceStatus, ServicesHealth, TierRecord, User,
} from '../types';

/** Public, non-secret API base URL (spec §21). */
export const API_BASE_URL: string = (import.meta.env.VITE_API_BASE_URL ?? 'http://127.0.0.1:8000').replace(/\/$/, '');
const API_V1 = `${API_BASE_URL}/api/v1`;

export class ApiError extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

let accessToken: string | null = sessionStorage.getItem('eauto.access_token');
let onExpired: (() => void) | null = null;

export function setSessionExpiredHandler(handler: (() => void) | null) { onExpired = handler; }
export function hasAccessToken() { return !!accessToken; }

function saveTokens(access: string, refresh: string) {
  accessToken = access;
  sessionStorage.setItem('eauto.access_token', access);
  sessionStorage.setItem('eauto.refresh_token', refresh);
}

function clearTokens() {
  accessToken = null;
  sessionStorage.removeItem('eauto.access_token');
  sessionStorage.removeItem('eauto.refresh_token');
}

interface AuthPayload { access_token: string; refresh_token: string; user: User; }

async function raw<T>(path: string, options: RequestInit, token: string | null): Promise<T> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json', ...(options.headers as Record<string, string> | undefined) };
  if (token) headers.Authorization = `Bearer ${token}`;
  let res: Response;
  try {
    res = await fetch(`${API_V1}${path}`, { ...options, headers });
  } catch {
    throw new ApiError(0, 'network_error', 'Could not reach the EAuto API. Is the backend running?');
  }
  const text = await res.text();
  let body: unknown = null;
  try { body = text ? JSON.parse(text) : null; } catch { body = text; }
  if (!res.ok) {
    const e = body as { error?: { code?: string; message?: string } } | null;
    throw new ApiError(res.status, e?.error?.code ?? 'error', e?.error?.message ?? `Request failed (${res.status})`);
  }
  return body as T;
}

async function refresh(): Promise<boolean> {
  const rt = sessionStorage.getItem('eauto.refresh_token');
  if (!rt) return false;
  try {
    const payload = await raw<AuthPayload>('/auth/refresh', { method: 'POST', body: JSON.stringify({ refresh_token: rt }) }, null);
    saveTokens(payload.access_token, payload.refresh_token);
    return true;
  } catch {
    return false;
  }
}

export async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  try {
    return await raw<T>(path, options, accessToken);
  } catch (e) {
    if (e instanceof ApiError && e.status === 401) {
      if (await refresh()) return raw<T>(path, options, accessToken);
      clearTokens();
      onExpired?.();
    }
    throw e;
  }
}

const get = <T>(p: string) => request<T>(p, { method: 'GET' });
const post = <T>(p: string, body?: unknown) => request<T>(p, { method: 'POST', body: body === undefined ? undefined : JSON.stringify(body) });
const put = <T>(p: string, body?: unknown) => request<T>(p, { method: 'PUT', body: body === undefined ? undefined : JSON.stringify(body) });
const patch = <T>(p: string, body?: unknown) => request<T>(p, { method: 'PATCH', body: body === undefined ? undefined : JSON.stringify(body) });
const del = <T>(p: string) => request<T>(p, { method: 'DELETE' });

export async function fetchServiceStatus(): Promise<ServiceStatus> {
  const res = await fetch(`${API_V1}/public/service-status`);
  return (await res.json()) as ServiceStatus;
}

export async function login(email: string, password: string): Promise<User> {
  const payload = await raw<AuthPayload>('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password, device_label: 'EAuto Admin Web', device_id: 'admin-web' }),
  }, null);
  saveTokens(payload.access_token, payload.refresh_token);
  return payload.user;
}

export async function restoreSession(): Promise<boolean> {
  if (!accessToken && !sessionStorage.getItem('eauto.refresh_token')) return false;
  if (accessToken) {
    try { await get('/auth/me'); return true; } catch { /* fall through to refresh */ }
  }
  return refresh();
}

export async function logout(): Promise<void> {
  try { await post('/auth/logout'); } catch { /* clear locally */ }
  clearTokens();
}

export async function changePassword(body: {
  current_password: string;
  confirm_current_password: string;
  new_password: string;
  confirm_new_password: string;
}): Promise<{ status: string; user: User }> {
  return post('/auth/change-password', body);
}

export async function resetPassword(userId: string, newPassword: string, confirmNewPassword: string): Promise<User> {
  return post(`/admin/users/${userId}/reset-password`, { new_password: newPassword, confirm_new_password: confirmNewPassword });
}

export async function fetchMe(): Promise<{ user: User; projects: Project[] }> {
  return get('/auth/me');
}

export async function fetchOverview(): Promise<Overview> { return get('/admin/overview'); }
export async function fetchUsers(): Promise<User[]> { return get('/admin/users'); }
export async function createUser(body: { email: string; password: string; display_name?: string; platform_role: string }): Promise<User> {
  return post('/admin/users', body);
}
export async function disableUser(userId: string): Promise<User> { return post(`/admin/users/${userId}/disable`); }
export async function deleteUser(userId: string): Promise<{ status: string; user_id: string; email: string }> {
  return del(`/admin/users/${userId}`);
}

export async function revokeUserSessions(userId: string): Promise<{ revoked_sessions: number }> {
  return post(`/admin/users/${userId}/sessions/revoke`);
}
export async function patchUser(userId: string, body: { platform_role?: string; status?: string; display_name?: string }): Promise<User> {
  return patch(`/admin/users/${userId}`, body);
}

export async function fetchProjects(): Promise<Project[]> { return get('/projects'); }
export async function createProject(body: { id?: string; name: string; module_id?: string; description?: string }): Promise<Project> {
  return post('/projects', body);
}
export async function fetchAccess(projectId: string): Promise<AccessGrant[]> {
  return get(`/admin/projects/${projectId}/access`);
}
export async function upsertAccess(projectId: string, userId: string, body: { preset?: string }): Promise<AccessGrant> {
  return put(`/admin/projects/${projectId}/access/${userId}`, body);
}
export async function deleteAccess(projectId: string, userId: string): Promise<void> {
  await del(`/admin/projects/${projectId}/access/${userId}`);
}

export async function fetchDevices(projectId: string): Promise<Device[]> {
  return get(`/projects/${projectId}/devices`);
}
export async function createDevice(projectId: string, body: { device_key: string; name: string; hardware_platform?: string; capabilities: string[] }): Promise<DeviceWithKey> {
  return post(`/projects/${projectId}/devices`, body);
}

export async function fetchDatabaseHealth(): Promise<DatabaseHealth> { return get('/admin/health/database'); }
export async function fetchServicesHealth(): Promise<ServicesHealth> { return get('/admin/health/services'); }
export async function fetchHealthSummary(): Promise<Record<string, string>> { return get('/health/summary'); }

export async function fetchProjectLogs(projectId: string, severity?: string): Promise<{ items: ProjectLog[]; total: number }> {
  const q = new URLSearchParams({ page: '1', page_size: '100', sort: 'newest' });
  if (severity && severity !== 'all') q.set('severity', severity);
  return get(`/projects/${projectId}/logs?${q.toString()}`);
}
export async function deleteLog(projectId: string, logId: string): Promise<void> {
  await del(`/projects/${projectId}/logs/${logId}`);
}
export async function clearLogs(projectId: string): Promise<{ cleared: number }> {
  return post(`/projects/${projectId}/logs/clear`, { confirm: true });
}
export async function fetchLatestTelemetry(projectId: string): Promise<LatestState[]> {
  return get(`/projects/${projectId}/telemetry/latest`);
}

export async function fetchHourlyTelemetry(
  projectId: string,
  opts: { deviceId?: string; from?: string; to?: string } = {},
): Promise<{ items: HourlyRecord[]; total: number }> {
  const q = new URLSearchParams();
  if (opts.deviceId) q.set('device_id', opts.deviceId);
  if (opts.from) q.set('from', opts.from);
  if (opts.to) q.set('to', opts.to);
  const qs = q.toString();
  return get(`/projects/${projectId}/telemetry/hourly${qs ? `?${qs}` : ''}`);
}

export async function triggerRollup(projectId: string, deviceId?: string, includeCurrent = false): Promise<{ hours_rolled: number; raw_deleted: number }> {
  const q = new URLSearchParams();
  if (deviceId) q.set('device_id', deviceId);
  if (includeCurrent) q.set('include_current', 'true');
  const qs = q.toString();
  return post(`/projects/${projectId}/telemetry/rollup${qs ? `?${qs}` : ''}`);
}

export async function fetchSixHourlyTelemetry(
  projectId: string,
  opts: { deviceId?: string; from?: string; to?: string } = {},
): Promise<{ items: TierRecord[]; total: number }> {
  const q = new URLSearchParams();
  if (opts.deviceId) q.set('device_id', opts.deviceId);
  if (opts.from) q.set('from', opts.from);
  if (opts.to) q.set('to', opts.to);
  const qs = q.toString();
  return get(`/projects/${projectId}/telemetry/sixhourly${qs ? `?${qs}` : ''}`);
}

export async function fetchTelemetrySeries(
  projectId: string,
  opts: { deviceId?: string; from: string; to: string; granularity?: string },
): Promise<{ items: SeriesPoint[]; total: number; granularity: string }> {
  const q = new URLSearchParams({ from: opts.from, to: opts.to, granularity: opts.granularity ?? 'auto' });
  if (opts.deviceId) q.set('device_id', opts.deviceId);
  return get(`/projects/${projectId}/telemetry/series?${q.toString()}`);
}

export async function fetchAtmosLogs(projectId: string): Promise<{ items: ProjectLog[]; total: number }> {
  return get(`/projects/${projectId}/logs?category=atmos.status&page=1&page_size=50&sort=newest`);
}

export async function fetchAlerts(projectId?: string): Promise<AlertRecord[]> {
  return get(projectId ? `/alerts?project_id=${encodeURIComponent(projectId)}` : '/alerts');
}

export async function acknowledgeAlert(alertId: string): Promise<AlertRecord> {
  return post(`/alerts/${alertId}/acknowledge`);
}

/** Authenticated file download (telemetry export) returned as a Blob. */
export async function downloadTelemetry(
  projectId: string,
  opts: { format: 'csv' | 'json'; granularity: 'hourly' | 'raw'; deviceId?: string },
): Promise<Blob> {
  const q = new URLSearchParams({ format: opts.format, granularity: opts.granularity });
  if (opts.deviceId) q.set('device_id', opts.deviceId);
  const path = `/projects/${projectId}/telemetry/export?${q.toString()}`;
  const doFetch = async (token: string | null) => {
    const headers: Record<string, string> = {};
    if (token) headers.Authorization = `Bearer ${token}`;
    return fetch(`${API_V1}${path}`, { headers });
  };
  let res = await doFetch(accessToken);
  if (res.status === 401 && (await refresh())) {
    res = await doFetch(accessToken);
  }
  if (!res.ok) {
    let message = `Download failed (${res.status})`;
    try {
      const body = (await res.json()) as { error?: { message?: string } };
      if (body?.error?.message) message = body.error.message;
    } catch { /* keep default */ }
    throw new ApiError(res.status, 'download_failed', message);
  }
  return res.blob();
}

export async function fetchAuditLogs(): Promise<{ items: AuditLog[]; total: number }> {
  return get('/admin/audit-logs?page=1&page_size=100');
}
