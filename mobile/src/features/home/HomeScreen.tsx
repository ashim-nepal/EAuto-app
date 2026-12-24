import React from 'react';
import { View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../../hooks/useAuth';
import { useNav } from '../../navigation/Navigator';
import { Card, Empty, ErrorBox, GradientHeader, IconTile, Loading, Muted, Screen, StatTile, Title, useAsync } from '../../components/ui';
import * as api from '../../services/api';
import { formatTime } from '../../types';
import { colors } from '../../theme';

export function HomeScreen() {
  const { info, user } = useAuth();
  const nav = useNav();
  const latest = useAsync(async () => {
    const projectId = info?.projects[0]?.id;
    if (!projectId) return [];
    return api.fetchLatestTelemetry(projectId);
  }, [info?.projects.length]);

  const readingCount = (latest.data ?? []).reduce((n, s) => n + Object.keys(s.payload).length, 0);

  return (
    <Screen>
      <GradientHeader
        icon="home"
        title={user?.display_name ? `Welcome, ${user.display_name.split(' ')[0]}` : 'Welcome to EAuto'}
        subtitle={`${user?.email ?? ''} · ${user?.platform_role?.replace('_', ' ') ?? ''}`}
      />

      <View style={{ flexDirection: 'row', gap: 10 }}>
        <StatTile icon="folder" tone="violet" value={String(info?.projects.length ?? 0)} label="Projects" />
        <StatTile icon="shield-checkmark" tone="emerald" value={user?.platform_role === 'super_admin' ? 'Super' : user?.platform_role === 'admin' ? 'Admin' : 'Member'} label="Access role" />
        <StatTile icon="pulse" tone="cyan" value={String(readingCount)} label="Live readings" />
      </View>

      <Title>My projects</Title>
      {!info?.projects.length ? (
        <Empty message="No projects assigned yet. Ask an administrator to grant you project access." />
      ) : (
        info.projects.map((p) => (
          <Card key={p.id} onPress={() => nav.go({ name: 'ProjectDetail', projectId: p.id })}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <IconTile icon="folder" tone="violet" />
              <View style={{ flex: 1 }}>
                <Title>{p.name}</Title>
                <Muted>{p.module_id ?? 'generic'} · {p.id}</Muted>
              </View>
              <Ionicons name="chevron-forward" size={20} color={colors.textMuted} />
            </View>
          </Card>
        ))
      )}

      <Title>Latest telemetry</Title>
      {latest.loading ? (
        <Loading label="Loading latest readings…" />
      ) : latest.error ? (
        <ErrorBox message={latest.error} />
      ) : !latest.data?.length ? (
        <Empty message="No telemetry received yet. Ingest a reading from a device to see live values here." />
      ) : (
        latest.data.map((s) => (
          <Card key={s.id}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Ionicons name="thermometer" size={17} color={colors.accent} />
              <Muted>{formatTime(s.received_at)}</Muted>
            </View>
            {Object.entries(s.payload).map(([k, v]) => (
              <Muted key={k}>
                <Ionicons name="pulse" size={12} color={colors.success} /> {k}: <Title>{String(v)}</Title>
              </Muted>
            ))}
          </Card>
        ))
      )}
    </Screen>
  );
}
