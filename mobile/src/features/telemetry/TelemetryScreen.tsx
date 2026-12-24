import React, { useMemo, useState } from 'react';
import { View } from 'react-native';
import { useNav } from '../../navigation/Navigator';
import * as api from '../../services/api';
import { BarChart, Card, Chip, Empty, ErrorBox, GhostButton, Loading, Muted, Screen, Subtitle, Title, useAsync } from '../../components/ui';
import { formatTime } from '../../types';

export function TelemetryScreen({ projectId, deviceId }: { projectId: string; deviceId?: string }) {
  const nav = useNav();
  const history = useAsync(() => api.fetchTelemetryHistory(projectId, deviceId, 1, 100), [projectId, deviceId]);
  const [field, setField] = useState<string | null>(null);

  const numericFields = useMemo(() => {
    const fields = new Set<string>();
    for (const item of history.data?.items ?? []) {
      for (const [k, v] of Object.entries(item.payload)) {
        if (typeof v === 'number') fields.add(k);
      }
    }
    return [...fields];
  }, [history.data]);

  const selected = field ?? numericFields[0];
  const chartValues = useMemo(() => {
    if (!selected) return [];
    return [...(history.data?.items ?? [])]
      .reverse()
      .map((i) => i.payload[selected])
      .filter((v): v is number => typeof v === 'number')
      .slice(-40);
  }, [history.data, selected]);

  return (
    <Screen>
      <GhostButton label="‹ Back" onPress={() => nav.back()} />
      <Title>Telemetry history</Title>
      <Subtitle>{deviceId ? `Device ${deviceId}` : 'All devices in project'} · newest first</Subtitle>

      {history.loading ? (
        <Loading label="Loading telemetry…" />
      ) : history.error ? (
        <ErrorBox message={history.error} />
      ) : !history.data?.items.length ? (
        <Empty message="No telemetry points yet. Send a reading (see README curl example) and pull to revisit." />
      ) : (
        <>
          {numericFields.length > 0 && (
            <Card>
              <Title>{selected}</Title>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                {numericFields.map((f) => (
                  <Chip key={f} label={f} active={f === selected} onPress={() => setField(f)} />
                ))}
              </View>
              <BarChart values={chartValues} />
              <Muted>{chartValues.length} points plotted (oldest → newest)</Muted>
            </Card>
          )}
          {history.data.items.map((item) => (
            <Card key={item.id}>
              <Muted>{formatTime(item.received_at ?? item.recorded_at)} · {item.device_id}</Muted>
              {Object.entries(item.payload).map(([k, v]) => (
                <Muted key={k}>{k}: {String(v)}</Muted>
              ))}
            </Card>
          ))}
        </>
      )}
    </Screen>
  );
}
