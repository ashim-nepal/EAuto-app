import React, { useState } from 'react';
import { View } from 'react-native';
import { API_BASE_URL } from '../../config';
import { useAuth } from '../../hooks/useAuth';
import { useNav } from '../../navigation/Navigator';
import * as api from '../../services/api';
import { Avatar, Card, Empty, ErrorBox, GhostButton, IconTile, Loading, Muted, PrimaryButton, Screen, Subtitle, Title, useAsync } from '../../components/ui';
import { formatTime } from '../../types';

export function ProfileScreen() {
  const { user, info, logout } = useAuth();
  const nav = useNav();
  const sessions = useAsync(() => api.fetchSessions(), []);
  const [msg, setMsg] = useState<string | null>(null);

  async function revoke(id: string) {
    try {
      await api.revokeSession(id);
      setMsg('Session revoked. That device must sign in again.');
      sessions.reload();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'Revoke failed');
    }
  }

  async function signOutEverywhere() {
    await api.logoutAll();
    await logout();
  }

  return (
    <Screen>
      <Title>Profile</Title>
      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 13 }}>
          <Avatar label={user?.display_name ?? user?.email} />
          <View style={{ flex: 1 }}>
            <Title>{user?.display_name ?? user?.email ?? 'Signed in'}</Title>
            <Subtitle>{user?.email}</Subtitle>
          </View>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 9, marginTop: 6 }}>
          <IconTile icon="shield-checkmark" tone="emerald" size={30} iconSize={16} />
          <Muted>Role: {user?.platform_role?.replace('_', ' ')} · Status: {user?.status}</Muted>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 9 }}>
          <IconTile icon="phone-portrait" tone="cyan" size={30} iconSize={16} />
          <Muted>Session lasts up to 7 days per device (absolute). Refresh tokens are stored in secure device storage.</Muted>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 9 }}>
          <IconTile icon="link" tone="violet" size={30} iconSize={16} />
          <Muted>API: {API_BASE_URL}</Muted>
        </View>
      </Card>

      <ErrorBox message={msg} />

      <Title>Active sessions</Title>
      {sessions.loading ? (
        <Loading label="Loading sessions…" />
      ) : sessions.error ? (
        <ErrorBox message={sessions.error} />
      ) : !sessions.data?.length ? (
        <Empty message="No active sessions found." />
      ) : (
        sessions.data.map((s) => (
          <Card key={s.id}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <Subtitle>{s.device_label ?? 'Device'}{s.current ? ' (this device)' : ''}</Subtitle>
            </View>
            <Muted>Signed in {formatTime(s.created_at)} · expires {formatTime(s.expires_at)}</Muted>
            {!s.current ? <GhostButton label="Revoke session" danger onPress={() => revoke(s.id)} /> : null}
          </Card>
        ))
      )}

      <Title>Projects & permissions</Title>
      {info?.projects.map((p) => (
        <Card key={p.id}>
          <Subtitle>{p.name}</Subtitle>
          <Muted>{(p.my_permissions ?? []).join(', ') || 'no permissions listed'}</Muted>
        </Card>
      ))}

      <GhostButton label="Change password" onPress={() => nav.go({ name: 'ChangePassword' })} />
      <PrimaryButton label="Sign out" onPress={() => logout()} />
      <GhostButton label="Sign out everywhere" danger onPress={signOutEverywhere} />
    </Screen>
  );
}
