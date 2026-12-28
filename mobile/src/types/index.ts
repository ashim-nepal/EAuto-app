export type PlatformRole = 'super_admin' | 'admin' | 'user';

export interface User {
  id: string;
  email: string | null;
  username: string | null;
  display_name: string | null;
  platform_role: PlatformRole;
  status: string;
  must_change_password?: boolean;
  password_changed_at?: string | null;
  created_at?: string | null;
}

export interface Project {
  id: string;
  name: string;
  slug?: string | null;
  module_id?: string | null;
  module_version?: string | null;
  description?: string | null;
  status?: string | null;
  my_permissions?: string[];
  created_at?: string;
}

export interface Device {
  id: string;
  project_id: string;
  device_key: string;
  /** Firmware identity expected in payloads, e.g. "atmos-001" (shared COM3 safety). */
  firmware_device_id?: string | null;
  name: string;
  hardware_platform?: string | null;
  firmware_version?: string | null;
  connectivity?: string | null;
  protocol_version?: number | null;
  capabilities?: string[];
  status?: string | null;
  last_seen_at?: string | null;
}

export interface TelemetryPoint {
  id: string;
  project_id: string;
  device_id: string;
  payload: Record<string, unknown>;
  recorded_at?: string | null;
  received_at?: string | null;
}

export interface DeviceState {
  id: string;
  device_id: string;
  project_id: string;
  payload: Record<string, unknown>;
  received_at?: string | null;
}

export interface FieldStats {
  avg: number;
  min: number;
  max: number;
  last: number;
  count: number;
}

export interface HourlyRecord {
  id: string;
  project_id: string;
  device_id: string;
  hour_start: string;
  temperature_c: FieldStats | null;
  relative_humidity_pct: FieldStats | null;
  sensor_error_count: number;
  samples: number;
  first_at?: string | null;
  last_at?: string | null;
}

export interface LatestState {
  id: string;
  device_id: string;
  project_id: string;
  payload: Record<string, unknown>;
  status?: string | null;
  sensor_ok?: boolean | null;
  thresholds?: Record<string, number> | null;
  sequence?: number | null;
  received_at?: string | null;
  is_live?: boolean | null;
  sensor_active?: boolean | null;
  age_seconds?: number | null;
  device_status?: string | null;
}

export interface TierRecord {
  id: string;
  project_id: string;
  device_id: string;
  bucket_start?: string | null;
  hour_start?: string | null;
  block_start?: string | null;
  temperature_c: FieldStats | null;
  relative_humidity_pct: FieldStats | null;
  sensor_error_count: number;
  samples: number;
  first_at?: string | null;
  last_at?: string | null;
}

export interface SeriesPoint {
  ts: string;
  granularity: string;
  temperature_c: number | null;
  relative_humidity_pct: number | null;
  temperature_c_min?: number | null;
  temperature_c_max?: number | null;
  relative_humidity_pct_min?: number | null;
  relative_humidity_pct_max?: number | null;
  samples: number;
}

export interface Command {
  id: string;
  project_id: string;
  device_id: string;
  action: string;
  parameters?: Record<string, unknown>;
  status: string;
  result?: Record<string, unknown> | null;
  error_code?: string | null;
  created_at?: string | null;
  expires_at?: string | null;
}

export interface ProjectLog {
  id: string;
  project_id: string;
  device_id?: string | null;
  actor_user_id?: string | null;
  category: string;
  severity: string;
  message: string;
  metadata?: Record<string, unknown>;
  created_at?: string | null;
}

export interface Alert {
  id: string;
  project_id: string;
  device_id?: string | null;
  title?: string | null;
  message?: string | null;
  severity?: string | null;
  state?: string | null;
  created_at?: string | null;
}

export interface Session {
  id: string;
  device_label?: string | null;
  device_id?: string | null;
  created_at?: string | null;
  expires_at?: string | null;
  last_used_at?: string | null;
  current?: boolean;
}

export interface AuthInfo {
  user: User;
  projects: Project[];
  session_id: string;
}

export type ServiceStatusState = 'checking' | 'available' | 'unavailable' | 'unknown';

export interface ServiceStatus {
  status: 'available' | 'unavailable';
  message: string;
  checked_at: string;
}

/** Serial gateway (COM3 bridge) state, controlled from the backend. */
export interface GatewayStatus {
  state: 'running' | 'stopped';
  pid: number | null;
  managed_by_backend: boolean;
  started_at?: string | null;
  exit_code?: number | null;
  expected_port: string;
  serial_ports: string[];
  log_tail: string[];
}

export function hasPermission(project: Project | undefined | null, permission: string): boolean {
  return !!project?.my_permissions?.includes(permission);
}

export function formatTime(value?: string | null): string {
  if (!value) return '—';
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? value : d.toLocaleString();
}
