import { API_V1 } from '../config';
import { clearRefreshToken, loadRefreshToken, saveRefreshToken } from '../storage/secure';
import type {
  Alert, AuthInfo, Command, Device, DeviceState, GatewayStatus, HourlyRecord, LatestState, Project,
  ProjectLog, SeriesPoint, ServiceStatus, Session, TelemetryPoint, TierRecord, User,
} from '../types';

export class ApiError extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

// Access token in memory only (spec §7.2). Refresh token -> SecureStore.
let accessToken: string | null = null;
let onSessionExpired: (() => void) | null = null;

export function setAccessToken(token: string | null): void {
  accessToken = token;
}

export function setSessionExpiredHandler(handler: (() => void) | null): void {
  onSessionExpired = handler;
}

interface AuthPayload {
  access_token: string;
  refresh_token: string;
  user: User;
  session_expires_at?: string;
  session_id: string;
}

async function applyAuth(payload: AuthPayload): Promise<void> {
  accessToken = payload.access_token;
  await saveRefreshToken(payload.refresh_token);
}

async function rawRequest<T>(path: string, options: RequestInit, token: string | null): Promise<T> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json', ...(options.headers as Record<string, string> | undefined) };
  if (token) headers.Authorization = `Bearer ${token}`;
  let res: Response;
  try {
    res = await fetch(`${API_V1}${path}`, { ...options, headers });
  } catch {
    throw new ApiError(0, 'network_error', 'Could not reach the EAuto server. Check the API address and Wi-Fi connection.');
  }
  const text = await res.text();
  let body: unknown = null;
  try { body = text ? JSON.parse(text) : null; } catch { body = text; }
  if (!res.ok) {
    const errBody = body as { error?: { code?: string; message?: string } } | null;
    throw new ApiError(res.status, errBody?.error?.code ?? 'error', errBody?.error?.message ?? `Request failed (${res.status})`);
  }
  return body as T;
}

async function refreshAccessToken(): Promise<boolean> {
  const refresh = await loadRefreshToken();
  if (!refresh) return false;
  try {
    const payload = await rawRequest<AuthPayload>('/auth/refresh', { method: 'POST', body: JSON.stringify({ refresh_token: refresh }) }, null);
    await applyAuth(payload);
    return true;
  } catch {
    return false;
  }
}

export async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  try {
    return await rawRequest<T>(path, options, accessToken);
  } catch (e) {
    if (e instanceof ApiError && e.status === 401) {
      if (await refreshAccessToken()) {
        return rawRequest<T>(path, options, accessToken);
      }
      await clearRefreshToken();
      accessToken = null;
      onSessionExpired?.();
    }
    throw e;
  }
}

const get = <T>(path: string) => request<T>(path, { method: 'GET' });
const post = <T>(path: string, body?: unknown) =>
  request<T>(path, { method: 'POST', body: body === undefined ? undefined : JSON.stringify(body) });

// ---- Public (login screen) ----
export async function fetchServiceStatus(): Promise<ServiceStatus> {
  const res = await fetch(`${API_V1}/public/service-status`);
  const body = (await res.json()) as ServiceStatus;
  if (!res.ok && body.status !== 'unavailable') {
    throw new ApiError(res.status, 'service_unavailable', body.message ?? 'Service unavailable');
  }
  return body;
}

// ---- Auth ----
export async function login(email: string, password: string, deviceLabel: string, deviceId: string): Promise<User> {
  const payload = await rawRequest<AuthPayload>('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password, device_label: deviceLabel, device_id: deviceId }),
  }, null);
  await applyAuth(payload);
  return payload.user;
}

export async function tryRestoreSession(): Promise<boolean> {
  const refresh = await loadRefreshToken();
  if (!refresh) return false;
  return refreshAccessToken();
}

export async function fetchMe(): Promise<AuthInfo> {
  return get<AuthInfo>('/auth/me');
}

export async function logout(): Promise<void> {
  try { await post('/auth/logout'); } catch { /* clear locally regardless */ }
  accessToken = null;
  await clearRefreshToken();
}

export async function fetchSessions(): Promise<Session[]> {
  return get<Session[]>('/auth/sessions');
}

export async function revokeSession(sessionId: string): Promise<void> {
  await request(`/auth/sessions/${sessionId}`, { method: 'DELETE' });
}

export interface ChangePasswordBody {
  current_password: string;
  confirm_current_password: string;
  new_password: string;
  confirm_new_password: string;
}

export async function changePassword(body: ChangePasswordBody): Promise<{ status: string; user: User }> {
  return post('/auth/change-password', body);
}

export async function logoutAll(): Promise<void> {
  try { await post('/auth/logout-all'); } catch { /* ignore */ }
  accessToken = null;
  await clearRefreshToken();
}

// ---- Projects / devices / telemetry ----
export async function fetchProjects(): Promise<Project[]> {
  return get<Project[]>('/projects');
}

export async function fetchProject(projectId: string): Promise<Project> {
  return get<Project>(`/projects/${projectId}`);
}

export async function fetchDevices(projectId: string): Promise<Device[]> {
  return get<Device[]>(`/projects/${projectId}/devices`);
}

export async function fetchDevice(deviceId: string): Promise<Device> {
  return get<Device>(`/devices/${deviceId}`);
}

export async function fetchLatestTelemetry(projectId: string): Promise<LatestState[]> {
  return get<LatestState[]>(`/projects/${projectId}/telemetry/latest`);
}

export async function fetchTelemetryHistory(projectId: string, deviceId?: string, page = 1, pageSize = 50): Promise<{ items: TelemetryPoint[]; total: number }> {
  const q = new URLSearchParams({ page: String(page), page_size: String(pageSize) });
  if (deviceId) q.set('device_id', deviceId);
  return get(`/projects/${projectId}/telemetry/history?${q.toString()}`);
}

// ---- Atmos latest state + hourly rollup (project Atmos policy) ----

export async function fetchHourlyTelemetry(projectId: string, deviceId?: string): Promise<{ items: HourlyRecord[]; total: number }> {
  const q = new URLSearchParams();
  if (deviceId) q.set('device_id', deviceId);
  const qs = q.toString();
  return get(`/projects/${projectId}/telemetry/hourly${qs ? `?${qs}` : ''}`);
}

export async function fetchSixHourlyTelemetry(projectId: string, deviceId?: string): Promise<{ items: TierRecord[]; total: number }> {
  const q = new URLSearchParams();
  if (deviceId) q.set('device_id', deviceId);
  const qs = q.toString();
  return get(`/projects/${projectId}/telemetry/sixhourly${qs ? `?${qs}` : ''}`);
}

export async function fetchTelemetrySeries(
  projectId: string,
  opts: { deviceId?: string; from: string; to: string; granularity?: string } = {} as { from: string; to: string },
): Promise<{ items: SeriesPoint[]; total: number; granularity: string }> {
  const q = new URLSearchParams({ from: opts.from, to: opts.to, granularity: opts.granularity ?? 'auto' });
  if (opts.deviceId) q.set('device_id', opts.deviceId);
  return get(`/projects/${projectId}/telemetry/series?${q.toString()}`);
}

/** Fetch an export (csv/json) as text. The API requires telemetry.export permission. */
export async function fetchTelemetryExport(path: string): Promise<string> {
  const result = await request<unknown>(path);
  return typeof result === 'string' ? result : JSON.stringify(result, null, 2);
}

// ---- Commands ----
export async function createCommand(deviceId: string, action: string, parameters: Record<string, unknown>): Promise<Command> {
  return post<Command>(`/devices/${deviceId}/commands`, { action, parameters });
}

export async function fetchCommand(commandId: string): Promise<Command> {
  return get<Command>(`/commands/${commandId}`);
}

export async function fetchCommands(projectId: string): Promise<{ items: Command[]; total: number }> {
  return get(`/projects/${projectId}/commands?page=1&page_size=50`);
}

// ---- Logs ----
export async function fetchLogs(projectId: string, severity?: string): Promise<{ items: ProjectLog[]; total: number }> {
  const q = new URLSearchParams({ page: '1', page_size: '100', sort: 'newest' });
  if (severity && severity !== 'all') q.set('severity', severity);
  return get(`/projects/${projectId}/logs?${q.toString()}`);
}

export async function deleteLog(projectId: string, logId: string): Promise<void> {
  await request(`/projects/${projectId}/logs/${logId}`, { method: 'DELETE' });
}

export async function clearLogs(projectId: string): Promise<{ cleared: number }> {
  return post(`/projects/${projectId}/logs/clear`, { confirm: true });
}

// ---- Serial gateway control (backend-managed; admin/super_admin only) ----
export async function fetchGatewayStatus(): Promise<GatewayStatus> {
  return get<GatewayStatus>('/admin/gateway/status');
}

export async function startGateway(): Promise<GatewayStatus> {
  return post<GatewayStatus>('/admin/gateway/start');
}

export async function stopGateway(): Promise<GatewayStatus> {
  return post<GatewayStatus>('/admin/gateway/stop');
}

// ---- Alerts ----
export async function fetchAlerts(projectId?: string): Promise<Alert[]> {
  const path = projectId ? `/alerts?project_id=${encodeURIComponent(projectId)}` : '/alerts';
  return get<Alert[]>(path);
}

export async function acknowledgeAlert(alertId: string): Promise<Alert> {
  return post<Alert>(`/alerts/${alertId}/acknowledge`);
}
