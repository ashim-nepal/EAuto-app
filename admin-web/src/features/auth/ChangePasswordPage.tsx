import React from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../app/AuthContext';
import { ChangePasswordForm } from '../../components/ChangePasswordForm';

export function ChangePasswordPage() {
  const navigate = useNavigate();
  const { user, logout } = useAuth();

  return (
    <div className="center-screen">
      <div className="login-card">
        <h1 style={{ marginBottom: 4 }}>Set a new password</h1>
        <p className="subtitle">
          {user?.email} — your account uses a bootstrap or reset password. The console stays locked until you set your own password
          (the server also blocks every other API route for this account).
        </p>
        <div className="card">
          <ChangePasswordForm forced onDone={() => navigate('/')} />
        </div>
        <button type="button" className="btn-ghost btn-danger" onClick={() => logout()}>
          Sign out instead
        </button>
      </div>
    </div>
  );
}
