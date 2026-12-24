import React, { useMemo, useState } from 'react';
import { View } from 'react-native';
import { useNav } from '../../navigation/Navigator';
import * as api from '../../services/api';
import {
  BarChart, Card, Chip, Empty, ErrorBox, GhostButton, GradientHeader, Loading, Muted,
  Screen, StatTile, Subtitle, Title, useAsync,
} from '../../components/ui';
import type { LatestState } from '../../types';
import { formatTime } from '../../types';
import * as FileSystem from 'expo-file-system/legacy';

type Granularity = 'hourly' | 'raw';

export function TelemetryScreen({ projectId, deviceId }: { projectId: string; deviceId?: string }) {
  const nav = useNav();
  const history = useAsync(() => api.fetchTelemetryHistory(projectId, deviceId, 1, 100), [projectId, deviceId]);
  const latest = useAsync(() => (projectId ? api.fetchLatestTelemetry(projectId) : Promise.resolve([] as LatestState[])), [projectId]);
  const hourly = useAsync(() => (projectId ? api.fetchHourlyTelemetry(projectId, deviceId) : Promise.resolve({ items: [], total: 0 })), [projectId, deviceId]);
  const [field, setField] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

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

  const sensorErrors = useMemo(
    () => (hourly.data?.items ?? []).reduce((n, r) => n + (r.sensor_error_count ?? 0), 0),
    [hourly.data],
  );

  async function onExport(granularity: Granularity, format: 'csv' | 'json') {
    if (!projectId) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const params = new URLSearchParams({ format, granularity });
      if (deviceId) params.set('device_id', deviceId);
      const path = `/projects/${projectId}/telemetry/export?${params.toString()}`;
      const text = await api.fetchTelemetryExport(path);
      const ext = format === 'csv' ? 'csv' : 'json';
      const uri = await FileSystem.writeAsStringAsync(`${FileSystem.documentDirectory}atmos-export.${ext}`, text);
      setNotice(`Downloaded ${format} (${granularity}) - saved to ${uri}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Download failed');
    } finally {
      setBusy(false);
    }
  }

  const latestList = latest.data ?? [];
  const hourlyList = hourly.data?.items ?? [];

  return (
    <Screen>
      <GradientHeader
        icon="pulse-outline"
        title="Telemetry & Atmos"
        subtitle={deviceId ? `Device ${deviceId}` : 'All devices in project'}
      />
      <GhostButton label="< Back" onPress={() => nav.back()} />
      <Title>Telemetry history</Title>
      <Subtitle>Atmos readings are normalised (temperature -&gt; temperature_c, humidity -&gt; relative_humidity_pct) and status changes are logged; completed hours are averaged into hourly rollups.</Subtitle>

      {latest.loading || hourly.loading ? (
        <Loading label="Loading Atmos telemetry..." />
      ) : latest.error ? (
        <ErrorBox message={latest.error} />
      ) : latestList.length > 0 || hourlyList.length > 0 ? (
        <>
          <ViewRow>
            <StatTile icon="pulse-outline" tone="blue" value={String(latestList.length)} label="Latest Atmos states" />
            <StatTile icon="bar-chart" tone="violet" value={String(hourlyList.length)} label="Hourly rollups" />
            <StatTile icon="notifications" tone="amber" value={String(sensorErrors)} label="Sensor errors" />
          </ViewRow>

          <Card>
            <Title>Latest Atmos states (status from threshold evaluation)</Title>
            {latestList.map((s) => {
              const payload = s.payload as Record<string, unknown> | undefined;
              return (
                <Card key={s.id}>
                  <Muted>{s.device_id} - seq {String(s.sequence ?? '-')}</Muted>
                  <Muted>status: {s.status ?? 'unknown'}</Muted>
                  <Muted>temperature_c: {typeof payload?.temperature_c === 'number' ? String(payload.temperature_c) : '-'}</Muted>
                  <Muted>relative_humidity_pct: {typeof payload?.relative_humidity_pct === 'number' ? String(payload.relative_humidity_pct) : '-'}</Muted>
                  <Muted>sensor_ok: {s.sensor_ok === false ? 'FAIL' : s.sensor_ok === true ? 'OK' : '-'}</Muted>
                </Card>
              );
            })}
          </Card>

          <Card>
            <Title>Hourly rollups (kept for graphs/exports)</Title>
            {hourlyList.map((r) => (
              <Card key={r.id}>
                <Muted>{formatTime(r.hour_start)}</Muted>
                <Muted>device {r.device_id} - samples {String(r.samples)} - sensor errors {String(r.sensor_error_count ?? 0)}</Muted>
                {r.temperature_c ? <Muted>temp avg {String(r.temperature_c.avg)} ({String(r.temperature_c.min)}-{String(r.temperature_c.max)})</Muted> : null}
                {r.relative_humidity_pct ? <Muted>humidity avg {String(r.relative_humidity_pct.avg)}</Muted> : null}
              </Card>
            ))}
          </Card>

          <ViewRow>
            <GhostButton label="CSV (hourly)" onPress={() => onExport('hourly', 'csv')} />
            <GhostButton label="JSON (hourly)" onPress={() => onExport('hourly', 'json')} />
            <GhostButton label="CSV (raw)" onPress={() => onExport('raw', 'csv')} />
            <GhostButton label="JSON (raw)" onPress={() => onExport('raw', 'json')} />
          </ViewRow>
          {notice ? <Muted>{notice}</Muted> : null}
          {error ? <ErrorBox message={error} /> : null}

          {numericFields.length > 0 && (
            <Card>
              <Title>{selected}</Title>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                {numericFields.map((f) => (
                  <Chip key={f} label={f} active={f === selected} onPress={() => setField(f)} />
                ))}
              </View>
              <BarChart values={chartValues} />
              <Muted>{chartValues.length} points plotted (oldest to newest)</Muted>
            </Card>
          )}
          {(history.data?.items ?? []).map((item) => (
            <Card key={item.id}>
              <Muted>{formatTime(item.received_at ?? item.recorded_at)} - {item.device_id}</Muted>
              {Object.entries(item.payload).map(([k, v]) => (
                <Muted key={k}>{k}: {String(v)}</Muted>
              ))}
            </Card>
          ))}
        </>
      ) : (
        <Empty message="No Atmos telemetry yet. Send a reading (see README curl example) and pull to revisit." />
      )}
    </Screen>
  );
}

function ViewRow({ children }: { children: React.ReactNode }) {
  return <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 }}>{children}</View>;
}
