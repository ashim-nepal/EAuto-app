import React from 'react';
import { View } from 'react-native';
import { projectById, useAuth } from '../../hooks/useAuth';
import { useNav } from '../../navigation/Navigator';
import * as api from '../../services/api';
import { Ionicons } from '@expo/vector-icons';
import { Card, Empty, ErrorBox, GhostButton, IconTile, Loading, Muted, Screen, StatusDot, Subtitle, Title, useAsync } from '../../components/ui';
import { colors } from '../../theme';
import { formatTime, hasPermission } from '../../types';

export function ProjectDetailScreen({ projectId }: { projectId: string }) {
  const { info } = useAuth();
  const nav = useNav();
  const project = projectById(info, projectId);
  const devices = useAsync(() => api.fetchDevices(projectId), [projectId]);
  const latest = useAsync(() => api.fetchLatestTelemetry(projectId), [projectId]);

  return (
    <Screen>
      <GhostButton label="‹ Back" onPress={() => nav.back()} />
      <Title>{project?.name ?? projectId}</Title>
      <Subtitle>{project?.description ?? 'Project overview'}</Subtitle>
      <Muted>Module: {project?.module_id ?? 'generic'} · Permissions: {(project?.my_permissions ?? []).join(', ') || '—'}</Muted>

      <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
        <GhostButton label="Telemetry history" onPress={() => nav.go({ name: 'Telemetry', projectId })} />
        <GhostButton label="Project logs" onPress={() => nav.go({ name: 'Logs', projectId })} />
      </View>

      <Title>Devices</Title>
      {devices.loading ? <Loading /> : devices.error ? <ErrorBox message={devices.error} /> : !devices.data?.length ? (
        <Empty message="No devices registered in this project yet." />
      ) : (
        devices.data.map((d) => (
          <Card key={d.id} onPress={() => nav.go({ name: 'DeviceDetail', projectId, deviceId: d.id })}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <IconTile icon="hardware-chip" tone="cyan" size={40} iconSize={20} />
              <View style={{ flex: 1 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <StatusDot status={d.status} />
                  <Title>{d.name}</Title>
                </View>
              </View>
              <Ionicons name="chevron-forward" size={20} color={colors.textMuted} />
            </View>
            <Muted>{d.device_key} · {d.hardware_platform ?? 'unknown hw'} · fw {d.firmware_version ?? '—'}</Muted>
            <Muted>Last seen: {formatTime(d.last_seen_at)}</Muted>
            <Muted>Capabilities: {(d.capabilities ?? []).join(', ') || 'none'}</Muted>
          </Card>
        ))
      )}

      <Title>Latest telemetry</Title>
      {latest.loading ? <Loading /> : latest.error ? <ErrorBox message={latest.error} /> : !latest.data?.length ? (
        <Empty message="No telemetry yet for this project." />
      ) : (
        latest.data.map((s) => (
          <Card key={s.id}>
            <Muted>{formatTime(s.received_at)}</Muted>
            {Object.entries(s.payload).map(([k, v]) => (
              <Muted key={k}>{k}: {String(v)}</Muted>
            ))}
          </Card>
        ))
      )}

      {!hasPermission(project, 'device.view') ? <Muted>You do not have device.view permission for this project.</Muted> : null}
    </Screen>
  );
}
