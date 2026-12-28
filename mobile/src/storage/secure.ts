import * as SecureStore from 'expo-secure-store';

/**
 * Refresh tokens live in OS-protected secure storage only (spec §7.2).
 * Never use AsyncStorage/plain storage for refresh credentials.
 * Access tokens are kept in memory in services/api.ts.
 */
const REFRESH_KEY = 'eauto.refresh_token';
const DEVICE_KEY = 'eauto.device_id';

export async function saveRefreshToken(token: string): Promise<void> {
  await SecureStore.setItemAsync(REFRESH_KEY, token);
}

export async function loadRefreshToken(): Promise<string | null> {
  return SecureStore.getItemAsync(REFRESH_KEY);
}

export async function clearRefreshToken(): Promise<void> {
  await SecureStore.deleteItemAsync(REFRESH_KEY);
}

/**
 * Per-project "live refresh" preference (poll backend every 15s or not).
 * Keyed by project (+ optional device) so each project remembers its own
 * choice independently. Default OFF — polling is opt-in to save backend load.
 */
function liveRefreshKey(projectId: string, deviceId?: string): string {
  return `eauto.live_refresh.${projectId}.${deviceId ?? 'all'}`;
}

export async function loadLiveRefresh(projectId: string, deviceId?: string): Promise<boolean> {
  try {
    return (await SecureStore.getItemAsync(liveRefreshKey(projectId, deviceId))) === 'on';
  } catch {
    return false;
  }
}

export async function saveLiveRefresh(projectId: string, deviceId: string | undefined, on: boolean): Promise<void> {
  try {
    await SecureStore.setItemAsync(liveRefreshKey(projectId, deviceId), on ? 'on' : 'off');
  } catch { /* preference is best-effort */ }
}

export async function getOrCreateDeviceId(): Promise<string> {
  const existing = await SecureStore.getItemAsync(DEVICE_KEY);
  if (existing) return existing;
  const id = `device-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  await SecureStore.setItemAsync(DEVICE_KEY, id);
  return id;
}
