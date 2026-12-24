import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import * as api from '../services/api';
import type { Project, User } from '../types';

interface AuthCtx {
  ready: boolean;
  user: User | null;
  projects: Project[];
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  refreshMe: () => Promise<void>;
}

const Ctx = createContext<AuthCtx | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [projects, setProjects] = useState<Project[]>([]);

  const refreshMe = useCallback(async () => {
    const me = await api.fetchMe();
    setUser(me.user);
    setProjects(me.projects);
  }, []);

  useEffect(() => {
    api.setSessionExpiredHandler(() => {
      setUser(null);
      setProjects([]);
    });
    (async () => {
      try {
        if (await api.restoreSession()) await refreshMe();
      } catch {
        setUser(null);
      } finally {
        setReady(true);
      }
    })();
    return () => api.setSessionExpiredHandler(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const login = useCallback(async (email: string, password: string) => {
    await api.login(email.trim(), password);
    await refreshMe();
  }, [refreshMe]);

  const logout = useCallback(async () => {
    await api.logout();
    setUser(null);
    setProjects([]);
  }, []);

  const value = useMemo<AuthCtx>(() => ({ ready, user, projects, login, logout, refreshMe }), [ready, user, projects, login, logout, refreshMe]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth(): AuthCtx {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}

export function isSuperAdmin(user: User | null) { return user?.platform_role === 'super_admin'; }
export function isAdminOrAbove(user: User | null) { return user?.platform_role === 'super_admin' || user?.platform_role === 'admin'; }
