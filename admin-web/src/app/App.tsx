import React from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { AuthProvider, isAdminOrAbove, isSuperAdmin, useAuth } from './AuthContext';
import { AdminLayout } from '../layouts/AdminLayout';
import { LoginPage } from '../features/auth/LoginPage';
import { ChangePasswordPage } from '../features/auth/ChangePasswordPage';
import { OverviewPage } from '../features/overview/OverviewPage';
import { UsersPage } from '../features/users/UsersPage';
import { ProjectsPage } from '../features/projects/ProjectsPage';
import { DevicesPage } from '../features/devices/DevicesPage';
import { HealthPage } from '../features/health/HealthPage';
import { TelemetryPage } from '../features/telemetry/TelemetryPage';
import { LogsPage } from '../features/logs/LogsPage';
import { AuditPage } from '../features/logs/AuditPage';
import { SettingsPage } from '../features/settings/SettingsPage';
import { Loading } from '../components/ui';

function Protected({ children, require }: { children: React.ReactNode; require?: 'admin' | 'super' }) {
  const { ready, user } = useAuth();
  const location = useLocation();
  if (!ready) {
    return (
      <div className="center-screen">
        <Loading label="Restoring session…" />
      </div>
    );
  }
  if (!user) return <Navigate to="/login" replace />;
  // Bootstrap/reset credential: console locked until password is changed.
  if (user.must_change_password && location.pathname !== '/change-password') {
    return <Navigate to="/change-password" replace />;
  }
  if (require === 'admin' && !isAdminOrAbove(user)) return <Navigate to="/" replace />;
  if (require === 'super' && !isSuperAdmin(user)) return <Navigate to="/" replace />;
  return <>{children}</>;
}

function ChangePasswordGate({ children }: { children: React.ReactNode }) {
  const { ready, user } = useAuth();
  if (!ready) {
    return (
      <div className="center-screen">
        <Loading label="Restoring session…" />
      </div>
    );
  }
  if (!user) return <Navigate to="/login" replace />;
  if (!user.must_change_password) return <Navigate to="/" replace />;
  return <>{children}</>;
}

function GuestOnly({ children }: { children: React.ReactNode }) {
  const { ready, user } = useAuth();
  if (!ready) {
    return (
      <div className="center-screen">
        <Loading label="Restoring session…" />
      </div>
    );
  }
  if (user) return <Navigate to="/" replace />;
  return <>{children}</>;
}

export default function App() {
  return (
    <AuthProvider>
      <Routes>
        <Route
          path="/login"
          element={
            <GuestOnly>
              <LoginPage />
            </GuestOnly>
          }
        />
        <Route
          path="/change-password"
          element={
            <ChangePasswordGate>
              <ChangePasswordPage />
            </ChangePasswordGate>
          }
        />
        <Route
          element={
            <Protected>
              <AdminLayout />
            </Protected>
          }
        >
          <Route index element={<OverviewPage />} />
          <Route
            path="/users"
            element={
              <Protected require="admin">
                <UsersPage />
              </Protected>
            }
          />
          <Route
            path="/projects"
            element={
              <Protected require="admin">
                <ProjectsPage />
              </Protected>
            }
          />
          <Route
            path="/devices"
            element={
              <Protected require="admin">
                <DevicesPage />
              </Protected>
            }
          />
          <Route path="/health" element={<HealthPage />} />
          <Route path="/telemetry" element={<TelemetryPage />} />
          <Route path="/logs" element={<LogsPage />} />
          <Route
            path="/audit"
            element={
              <Protected require="super">
                <AuditPage />
              </Protected>
            }
          />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </AuthProvider>
  );
}
