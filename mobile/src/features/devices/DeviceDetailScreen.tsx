import React from 'react';
import { View } from 'react-native';
import * as api from '../../services/api';
import { Card, ErrorBox, IconTile, Muted, StatusDot, StatusPill, Title, useAsync } from '../../components/ui';
import { GatewayControl } from '../../components/GatewayControl';
import { TelemetryScreen } from '../telemetry/TelemetryScreen';
import { formatTime } from '../../types';

/**
 * Station page (e.g. tapping "Atmos Station 001"): the Atmos dashboard itself,
 * filtered to this station — no separate "Telemetry history" page and no
 * "Remote controls" (this project is sensor-only / read-only).
 */
export function DeviceDetailScreen({ projectId, deviceId }: { projectId: string; deviceId: string }) {
  const device = useAsync(() => api.fetchDevice(deviceId), [deviceId]);
  const d = device.data;

  const headerInfo = device.error ? (
    <ErrorBox message={device.error} />
  ) : (
    <Card>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <IconTile icon="hardware-chip" tone="cyan" size={42} iconSize={21} />
        <View style={{ flex: 1 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <StatusDot status={d?.status} />
            <Title>{d?.name ?? 'Atmos Station'}</Title>
          </View>
          <Muted>{d?.device_key ?? deviceId} · {d?.hardware_platform ?? '—'} · firmware {d?.firmware_version ?? '—'}</Muted>
        </View>
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 7 }}>
        <StatusPill icon="radio" tone={d?.status === 'online' ? 'success' : 'danger'} label={(d?.status ?? 'unknown').toUpperCase()} />
        {d?.firmware_device_id ? <StatusPill icon="code-outline" tone="info" label={`FW ${d.firmware_device_id}`} /> : null}
        <StatusPill icon="wifi" tone="info" label={d?.connectivity ?? '—'} />
        <StatusPill icon="time-outline" tone="muted" label={`Seen ${formatTime(d?.last_seen_at)}`} />
      </View>
      <Muted>Capabilities: {(d?.capabilities ?? []).join(', ') || 'none'}{device.loading ? ' · loading station info…' : ''}</Muted>
      <GatewayControl />
    </Card>
  );

  return (
    <TelemetryScreen
      projectId={projectId}
      deviceId={deviceId}
      deviceName={d?.name}
      headerInfo={headerInfo}
    />
  );
}

