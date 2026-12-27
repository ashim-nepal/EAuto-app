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
  created_at?: string | null;
}

export interface AccessGrant {
  id: string;
  user_id: string;
  project_id: string;
  preset?: string | null;
  permissions: string[];
  user_email?: string | null;
  user_display_name?: string | null;
}

export interface Device {
  id: string;
  project_id: string;
  device_key: string;
  name: string;
  hardware_platform?: string | null;
  firmware_version?: string | null;
  connectivity?: string | null;
  capabilities?: string[];
  status?: string | null;
  last_seen_at?: string | null;
}

export interface DeviceWithKey extends Device {
  api_key?: string;
}

export interface ProjectLog {
  id: string;
  project_id: string;
  device_id?: string | null;
  actor_user_id?: string | null;
  category: string;
  severity: string;
  message: string;
  created_at?: string | null;
}

export interface AuditLog {
  id: string;
  actor_user_id?: string | null;
  project_id?: string | null;
  action: string;
  details?: Record<string, unknown>;
  created_at?: string | null;
}

export interface Overview {
  active_users: number;
  total_users: number;
  projects: number;
  devices: number;
  devices_online: number;
  devices_offline: number;
  open_alerts: number;
  failed_commands: number;
  telemetry_points: number;
}

export interface DatabaseHealth {
  connection: string;
  ping: boolean;
  read_check: boolean;
  write_check: boolean;
  latency_ms: number;
  mode: string;
  provider_metrics: string;
  provider_metrics_note?: string;
  checked_at: string;
}

export interface ServicesHealth {
  api: { status: string };
  database: DatabaseHealth;
  worker: { status: string; last_heartbeat_at?: string | null };
  mqtt: { status: string; broker_host?: string | null };
  checked_at: string;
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

export interface AlertRecord {
  id: string;
  project_id: string;
  device_id?: string | null;
  title?: string | null;
  message?: string | null;
  severity?: string | null;
  state?: string | null;
  created_at?: string | null;
}

export interface ServiceStatus {
  status: 'available' | 'unavailable';
  message: string;
  checked_at: string;
}

export type ServiceStatusState = 'checking' | 'available' | 'unavailable' | 'unknown';

export function formatTime(value?: string | null): string {
  if (!value) return '—';
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? value : d.toLocaleString();
}
