import React, { useMemo, useState } from 'react';
import { View } from 'react-native';
import { useAuth } from '../../hooks/useAuth';
import { useNav } from '../../navigation/Navigator';
import * as api from '../../services/api';
import { Ionicons } from '@expo/vector-icons';
import { Card, ErrorBox, Field, GhostButton, GradientHeader, Muted, OkText, PrimaryButton, Screen } from '../../components/ui';
import { colors } from '../../theme';

interface Check { label: string; ok: boolean }

export function passwordChecks(current: string, confirmCurrent: string, next: string, confirmNext: string): Check[] {
  return [
    { label: 'Current password re-entered exactly', ok: confirmCurrent.length > 0 && confirmCurrent === current },
    { label: 'At least 12 characters', ok: next.length >= 12 },
    { label: 'Includes uppercase letter', ok: /[A-Z]/.test(next) },
    { label: 'Includes lowercase letter', ok: /[a-z]/.test(next) },
    { label: 'Includes a digit', ok: /\d/.test(next) },
    { label: 'Includes a symbol (e.g. @ # !)', ok: /[^A-Za-z0-9]/.test(next) },
    { label: 'New password differs from current', ok: next.length > 0 && next !== current },
    { label: 'New password re-entered exactly', ok: confirmNext.length > 0 && confirmNext === next },
  ];
}

export function ChangePasswordScreen({ forced = false }: { forced?: boolean }) {
  const { refreshMe, logout } = useAuth();
  const nav = useNav();
  const [current, setCurrent] = useState('');
  const [confirmCurrent, setConfirmCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirmNext, setConfirmNext] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  const checks = useMemo(() => passwordChecks(current, confirmCurrent, next, confirmNext), [current, confirmCurrent, next, confirmNext]);
  const allOk = checks.every((c) => c.ok);

  async function submit() {
    setError(null);
    setBusy(true);
    try {
      // Server re-verifies ALL of this independently (current hash, confirms, policy).
      await api.changePassword({
        current_password: current,
        confirm_current_password: confirmCurrent,
        new_password: next,
        confirm_new_password: confirmNext,
      });
      setDone(true);
      await refreshMe();
      if (!forced) nav.back();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Password change failed');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen>
      {!forced ? <GhostButton label="‹ Back" onPress={() => nav.back()} /> : null}
      <GradientHeader
        icon="lock-closed"
        title={forced ? 'Set a new password' : 'Change password'}
        subtitle={
          forced
            ? 'Bootstrap/reset credential detected — set your own password to unlock EAuto.'
            : 'Verified again by the server. Other sessions are signed out.'
        }
      />

      {done && !forced ? <OkText>Password changed.</OkText> : null}
      <ErrorBox message={error} />

      <Field label="Current password" icon="key" value={current} onChangeText={setCurrent} placeholder="Current password" secureTextEntry textContentType="password" />
      <Field label="Re-enter current password" icon="key" value={confirmCurrent} onChangeText={setConfirmCurrent} placeholder="Current password again" secureTextEntry textContentType="password" />
      <Field label="New password" icon="lock-closed" value={next} onChangeText={setNext} placeholder="New password (min. 12 chars)" secureTextEntry textContentType="newPassword" />
      <Field label="Re-enter new password" icon="lock-closed" value={confirmNext} onChangeText={setConfirmNext} placeholder="New password again" secureTextEntry textContentType="newPassword" />

      <Card>
        <Muted>Strict checks — all must pass before submit</Muted>
        {checks.map((c) => (
          <View key={c.label} style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
            <Ionicons name={c.ok ? 'checkmark-circle' : 'ellipse-outline'} size={17} color={c.ok ? colors.success : colors.textMuted} />
            <Muted>{c.label}</Muted>
          </View>
        ))}
        <Muted>The server independently re-checks the current password hash, both confirmations, and the full policy.</Muted>
      </Card>

      <PrimaryButton label="Change password" onPress={submit} disabled={!allOk} loading={busy} />
      {forced ? <GhostButton label="Sign out instead" danger onPress={() => logout()} /> : null}
    </Screen>
  );
}
