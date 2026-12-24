import React, { createContext, useCallback, useContext, useMemo, useState } from 'react';

/**
 * Lightweight Expo Go-friendly navigation (no native dev-client required).
 * Auth guard: unauthenticated users only ever see the Login screen (spec §7.1).
 */
export type Route =
  | { name: 'Login' }
  | { name: 'Home' }
  | { name: 'Projects' }
  | { name: 'Alerts' }
  | { name: 'Profile' }
  | { name: 'ProjectDetail'; projectId: string }
  | { name: 'DeviceDetail'; projectId: string; deviceId: string }
  | { name: 'Telemetry'; projectId: string; deviceId?: string }
  | { name: 'Controls'; projectId: string; deviceId: string }
  | { name: 'Logs'; projectId: string }
  | { name: 'ChangePassword' };

export type TabName = 'Home' | 'Projects' | 'Alerts' | 'Profile';

interface NavCtx {
  route: Route;
  tab: TabName;
  go: (route: Route) => void;
  goTab: (tab: TabName) => void;
  back: () => void;
}

const Ctx = createContext<NavCtx | null>(null);

export function NavigatorProvider({ children }: { children: React.ReactNode }) {
  const [stack, setStack] = useState<Route[]>([{ name: 'Home' }]);
  const [tab, setTab] = useState<TabName>('Home');

  const go = useCallback((route: Route) => {
    setStack((s) => (route.name === 'Home' || route.name === 'Projects' || route.name === 'Alerts' || route.name === 'Profile' ? [route] : [...s, route]));
  }, []);

  const goTab = useCallback((next: TabName) => {
    setTab(next);
    setStack([{ name: next }]);
  }, []);

  const back = useCallback(() => {
    setStack((s) => (s.length > 1 ? s.slice(0, -1) : s));
  }, []);

  const value = useMemo<NavCtx>(() => ({ route: stack[stack.length - 1], tab, go, goTab, back }), [stack, tab, go, goTab, back]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useNav(): NavCtx {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useNav must be used inside NavigatorProvider');
  return ctx;
}

export function isTabRoute(route: Route): boolean {
  return route.name === 'Home' || route.name === 'Projects' || route.name === 'Alerts' || route.name === 'Profile';
}
