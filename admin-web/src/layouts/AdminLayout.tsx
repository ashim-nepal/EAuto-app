import React, { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { isAdminOrAbove, isSuperAdmin, useAuth } from '../app/AuthContext';
import * as api from '../services/api';
import { StatusDot } from '../components/ui';
import {
  IconActivity, IconCpu, IconFile, IconFolder, IconGrid, IconLock, IconLogout,
  IconShield, IconSliders, IconUsers, IconZap,
} from '../components/icons';

const TITLES: Record<string, string> = {
  '/': 'Platform Overview',
  '/users': 'Users & Roles',
  '/projects': 'Projects & Access',
  '/devices': 'Devices & Credentials',
  '/health': 'Service Health',
  '/telemetry': 'Telemetry & Atmos',
  '/logs': 'Project Logs',
  '/audit': 'Audit Logs',
  '/settings': 'Settings & Session',
};

function initials(email?: string | null): string {
  if (!email) return 'EA';
  const local = email.split('@')[0];
  const parts = local.split(/[._-]+/).filter(Boolean);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return local.slice(0, 2).toUpperCase();
}

export function AdminLayout() {
  const { user, logout } = useAuth();
  const location = useLocation();
  const superAdmin = isSuperAdmin(user);
  const adminPlus = isAdminOrAbove(user);
  const [apiState, setApiState] = useState<'ok' | 'bad' | 'checking'>('checking');

  useEffect(() => {
    let alive = true;
    api
      .fetchHealthSummary()
      .then(() => alive && setApiState('ok'))
      .catch(() => alive && setApiState('bad'));
    return () => {
      alive = false;
    };
  }, []);

  const title = TITLES[location.pathname] ?? 'EAuto Admin';
  const linkCls = ({ isActive }: { isActive: boolean }) => `nav-link${isActive ? ' active' : ''}`;

  const navItem = (to: string, label: string, Icon: React.ComponentType<{ size?: number }>, end = false) => (
    <NavLink key={to} className={linkCls} to={to} end={end}>
      <Icon size={18} />
      {label}
    </NavLink>
  );

  return (
    <div className="layout">
      <aside className="sidebar">
        <div className="brand">
          <span className="logo-mark">
            <IconZap size={21} strokeWidth={2.4} />
          </span>
          <span>
            <span className="brand-name">EAuto</span>
            <small>Admin Console</small>
          </span>
        </div>

        <div className="nav-label">Operate</div>
        {navItem('/', 'Overview', IconGrid, true)}
        {adminPlus && navItem('/telemetry', 'Telemetry & Atmos', IconActivity)}
        {adminPlus && navItem('/users', 'Users & Roles', IconUsers)}
        {adminPlus && navItem('/projects', 'Projects & Access', IconFolder)}
        {adminPlus && navItem('/devices', 'Devices', IconCpu)}
        {navItem('/health', 'Service Health', IconActivity)}

        <div className="nav-label">Records</div>
        {navItem('/logs', 'Project Logs', IconFile)}
        {superAdmin && navItem('/audit', 'Audit Logs', IconShield)}
        {navItem('/settings', 'Settings & Session', IconSliders)}

        <div className="sidebar-footer">
          <div className="who">
            Signed in as
            <br />
            <strong style={{ color: 'var(--text)' }}>{user?.email}</strong>
            <br />
            <span style={{ textTransform: 'capitalize' }}>{user?.platform_role?.replace('_', ' ')}</span> access
          </div>
          <button type="button" className="btn-ghost" onClick={() => logout()} style={{ justifyContent: 'center' }}>
            <IconLogout size={16} /> Sign out
          </button>
        </div>
      </aside>

      <div className="content-col">
        <header className="topbar">
          <div>
            <h1 className="topbar-title">{title}</h1>
            <div className="topbar-sub">EAuto embedded automation platform</div>
          </div>
          <div className="row" style={{ flexWrap: 'nowrap' }}>
            <span className="api-pill">
              <StatusDot tone={apiState === 'ok' ? 'ok' : apiState === 'checking' ? 'warn' : 'bad'} />
              {apiState === 'ok' ? 'API operational' : apiState === 'checking' ? 'Checking API…' : 'API unreachable'}
            </span>
            <span className="avatar" aria-hidden="true">
              {initials(user?.email)}
            </span>
            <span className="identity">
              <span className="identity-name">{user?.display_name ?? user?.email?.split('@')[0] ?? 'Admin'}</span>
              <br />
              <span className="identity-role">{user?.platform_role?.replace('_', ' ')}</span>
            </span>
            <button type="button" className="btn-ghost icon-btn" title="Sign out" onClick={() => logout()}>
              <IconLogout size={17} />
            </button>
          </div>
        </header>
        <main className="main">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
