import React from 'react';
import { View } from 'react-native';
import { projectById, useAuth } from '../../hooks/useAuth';
import { useNav } from '../../navigation/Navigator';
import * as api from '../../services/api';
import { Card, ErrorBox, GhostButton, Loading, Muted, Screen, StatusDot, Subtitle, Title, useAsync } from '../../components/ui';
import { formatTime, hasPermission } from '../../types';

export function DeviceDetailScreen({ projectId, deviceId }: { projectId: string; deviceId: string }) {
  const { info } = useAuth();
  const nav = useNav();
  const project = projectById(info, projectId);
  const device = useAsync(() => api.fetchDevice(deviceId), [deviceId]);
  const latest = useAsync(() => api.fetchLatestTelemetry(projectId), [projectId]);

  const canRemote = hasPermission(project, 'device.control.remote');
  const caps = device.data?.capabilities ?? [];
  const controlCaps = caps.filter((c) => !c.endsWith('.read'));

  return (
    <Screen>
      <GhostButton label="‹ Back" onPress={() => nav.back()} />
      {device.loading ? (
        <Loading />
      ) : device.error ? (
        <ErrorBox message={device.error} />
      ) : (
        <>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <StatusDot status={device.data?.status} />
            <Title>{device.data?.name ?? deviceId}</Title>
          </View>
          <Subtitle>
            {device.data?.device_key} · {device.data?.hardware_platform ?? '—'} · firmware {device.data?.firmware_version ?? '—'}
          </Subtitle>
          <Muted>Connectivity: {device.data?.connectivity ?? '—'} · Last seen: {formatTime(device.data?.last_seen_at)}</Muted>
          <Muted>Capabilities: {caps.join(', ') || 'none'}</Muted>

          <Card>
            <Title>Latest readings</Title>
            {latest.loading ? (
              <Loading label="Loading readings…" />
            ) : latest.data?.filter((s) => s.device_id === deviceId).length ? (
              latest.data
                .filter((s) => s.device_id === deviceId)
                .map((s) => (
                  <Muted key={s.id}>
                    {formatTime(s.received_at)} — {Object.entries(s.payload).map(([k, v]) => `${k}: ${String(v)}`).join('  ')}
                  </Muted>
                ))
            ) : (
              <Muted>No readings from this device yet.</Muted>
            )}
          </Card>

          <GhostButton label="Telemetry history" onPress={() => nav.go({ name: 'Telemetry', projectId, deviceId })} />
          {controlCaps.length > 0 ? (
            <GhostButton label={canRemote ? 'Remote controls' : 'Remote controls (no permission)'} onPress={() => nav.go({ name: 'Controls', projectId, deviceId })} />
          ) : null}
          {!canRemote && controlCaps.length > 0 ? <Muted>You need device.control.remote permission to send commands.</Muted> : null}
        </>
      )}
    </Screen>
  );
}
