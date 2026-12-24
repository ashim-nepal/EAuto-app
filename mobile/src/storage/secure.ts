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

export async function getOrCreateDeviceId(): Promise<string> {
  const existing = await SecureStore.getItemAsync(DEVICE_KEY);
  if (existing) return existing;
  const id = `device-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  await SecureStore.setItemAsync(DEVICE_KEY, id);
  return id;
}
