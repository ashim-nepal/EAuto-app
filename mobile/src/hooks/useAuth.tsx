import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import * as api from '../services/api';
import { getOrCreateDeviceId } from '../storage/secure';
import type { AuthInfo, User } from '../types';

interface AuthCtx {
  ready: boolean;
  user: User | null;
  info: AuthInfo | null;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  refreshMe: () => Promise<void>;
}

const Ctx = createContext<AuthCtx | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [info, setInfo] = useState<AuthInfo | null>(null);
  const deviceIdRef = useRef<string>('expo-go-phone');

  const refreshMe = useCallback(async () => {
    const me = await api.fetchMe();
    setInfo(me);
  }, []);

  const handleExpired = useCallback(() => setInfo(null), []);

  useEffect(() => {
    api.setSessionExpiredHandler(handleExpired);
    (async () => {
      try {
        deviceIdRef.current = await getOrCreateDeviceId();
        if (await api.tryRestoreSession()) {
          await refreshMe();
        }
      } catch {
        setInfo(null);
      } finally {
        setReady(true);
      }
    })();
    return () => api.setSessionExpiredHandler(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const login = useCallback(async (email: string, password: string) => {
    const deviceId = deviceIdRef.current;
    await api.login(email.trim(), password, 'Expo Go phone', deviceId);
    await refreshMe();
  }, [refreshMe]);

  const logout = useCallback(async () => {
    await api.logout();
    setInfo(null);
  }, []);

  const value = useMemo<AuthCtx>(
    () => ({ ready, user: info?.user ?? null, info, login, logout, refreshMe }),
    [ready, info, login, logout, refreshMe],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth(): AuthCtx {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}

export function projectById(info: AuthInfo | null, projectId: string) {
  return info?.projects.find((p) => p.id === projectId) ?? null;
}
