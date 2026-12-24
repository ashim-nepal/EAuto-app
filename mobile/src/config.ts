import Constants from 'expo-constants';

/**
 * API base URL (public, non-secret — safe to bundle, spec §21).
 *
 * Resolution order:
 * 1. Expo Go dev: derive the host from the Metro dev-server URL the phone
 *    actually connected to (`hostUri`, e.g. "192.168.1.85:8081"). The API
 *    runs on the same PC as Metro, so this self-heals when the PC's LAN IP
 *    changes — no app.json edit / cache clear needed. Only used when the
 *    Metro host is a private LAN IP (tunnel/production hosts are ignored).
 * 2. `expo.extra.apiBaseUrl` in app.json (production builds / fallback).
 * 3. Hard-coded development fallback below.
 *
 * IMPORTANT: `localhost` inside a physical phone points at the phone itself.
 * The backend must listen on all interfaces: uvicorn --host 0.0.0.0 --port 8000.
 * Android emulator: Metro host is usually 10.0.2.2 — derivation yields
 * http://10.0.2.2:8000 automatically.
 */
const fromExtra = (Constants.expoConfig?.extra as { apiBaseUrl?: string } | undefined)?.apiBaseUrl;

function derivedFromMetroHost(): string | null {
  const hostUri = Constants.expoConfig?.hostUri;
  if (!hostUri) return null;
  const host = hostUri.split(':')[0];
  const isPrivateIpv4 = /^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host);
  return isPrivateIpv4 ? `http://${host}:8000` : null;
}

export const API_BASE_URL: string = (derivedFromMetroHost() ?? fromExtra ?? 'http://192.168.1.85:8000').replace(/\/$/, '');

export const API_V1 = `${API_BASE_URL}/api/v1`;
