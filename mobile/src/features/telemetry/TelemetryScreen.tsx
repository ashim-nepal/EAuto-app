import React, { useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';
import { useNav } from '../../navigation/Navigator';
import * as api from '../../services/api';
import {
  Card, Chip, Empty, ErrorBox, GhostButton, GradientHeader, LineChart, Loading, Muted,
  Screen, StatTile, Subtitle, Title, useAsync,
} from '../../components/ui';
import type { LatestState, SeriesPoint } from '../../types';
import { formatTime } from '../../types';
import * as FileSystem from 'expo-file-system/legacy';

type Granularity = 'hourly' | 'raw';
type Field = 'temperature_c' | 'relative_humidity_pct';

const RANGES: { label: string; hours: number }[] = [
  { label: '30m', hours: 0.5 },
  { label: '1H', hours: 1 },
  { label: '6H', hours: 6 },
  { label: '24H', hours: 24 },
  { label: '7D', hours: 168 },
  { label: '30D', hours: 720 },
];

export function TelemetryScreen({ projectId, deviceId }: { projectId: string; deviceId?: string }) {
  const nav = useNav();
  const [rangeHours, setRangeHours] = useState(1);
  const [field, setField] = useState<Field>('temperature_c');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const history = useAsync(() => api.fetchTelemetryHistory(projectId, deviceId, 1, 20), [projectId, deviceId]);
  const latest = useAsync(() => (projectId ? api.fetchLatestTelemetry(projectId) : Promise.resolve([] as LatestState[])), [projectId]);
  const hourly = useAsync(() => (projectId ? api.fetchHourlyTelemetry(projectId, deviceId) : Promise.resolve({ items: [], total: 0 })), [projectId, deviceId]);
  const sixHourly = useAsync(() => (projectId ? api.fetchSixHourlyTelemetry(projectId, deviceId) : Promise.resolve({ items: [], total: 0 })), [projectId, deviceId]);
  const series = useAsync(() => {
    if (!projectId) return Promise.resolve({ items: [] as SeriesPoint[], total: 0, granularity: 'auto' });
    const to = new Date();
    const from = new Date(to.getTime() - rangeHours * 3600_000);
    return api.fetchTelemetrySeries(projectId, { deviceId, from: from.toISOString(), to: to.toISOString(), granularity: 'auto' });
  }, [projectId, deviceId, rangeHours]);

  function reloadAll() {
    latest.reload();
    series.reload();
    hourly.reload();
    sixHourly.reload();
    history.reload();
  }

  // Live status: poll every 15s so sensor LIVE/ACTIVE state stays current.
  useEffect(() => {
    const timer = setInterval(reloadAll, 15000);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectId, deviceId, rangeHours]);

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
  const sixList = sixHourly.data?.items ?? [];
  const bootstrapping = !latest.data && !hourly.data && (latest.loading || hourly.loading);
  const refreshing = latest.loading || series.loading;

  const sensorErrors = useMemo(
    () => hourlyList.reduce((n, r) => n + (r.sensor_error_count ?? 0), 0),
    [hourlyList],
  );

  const seriesItems = series.data?.items ?? [];
  const chartData = useMemo(() => {
    const values: number[] = [];
    const labels: string[] = [];
    for (const p of seriesItems) {
      const v = field === 'temperature_c' ? p.temperature_c : p.relative_humidity_pct;
      if (typeof v === 'number') {
        values.push(v);
        labels.push(formatTime(p.ts));
      }
    }
    return { values, labels };
  }, [seriesItems, field]);

  const chartStats = useMemo(() => {
    const v = chartData.values;
    if (!v.length) return null;
    return {
      current: v[v.length - 1],
      avg: Math.round((v.reduce((a, b) => a + b, 0) / v.length) * 100) / 100,
      min: Math.min(...v),
      max: Math.max(...v),
    };
  }, [chartData]);

  const thresholds = latestList[0]?.thresholds ?? null;
  const warningLine = field === 'temperature_c' ? (thresholds?.temperature_warning ?? 30) : (thresholds?.humidity_warning ?? 70);
  const criticalLine = field === 'temperature_c' ? (thresholds?.temperature_critical ?? 35) : (thresholds?.humidity_critical ?? 80);
  const liveCount = latestList.filter((s) => s.is_live).length;

  return (
    <Screen>
      <GradientHeader
        icon="pulse-outline"
        title="Telemetry & Atmos"
        subtitle={deviceId ? `Device ${deviceId}` : 'All devices in project'}
      />
      <GhostButton label="< Back" onPress={() => nav.back()} />
      <Title>Live Atmos telemetry</Title>
      <Subtitle>Readings every ~2.5s; storage keeps 1 per 15s, averaged to 10-min, hourly and 6-hourly tiers. Auto-refreshes every 15s.</Subtitle>

      {bootstrapping ? (
        <Loading label="Loading Atmos telemetry..." />
      ) : latest.error && !latest.data ? (
        <ErrorBox message={latest.error} />
      ) : (
        <>
          <ViewRow>
            <StatTile icon="pulse-outline" tone="emerald" value={String(liveCount)} label="Devices live" />
            <StatTile icon="bar-chart" tone="violet" value={String(hourlyList.length)} label="Hourly records" />
            <StatTile icon="notifications" tone="amber" value={String(sensorErrors)} label="Sensor errors" />
          </ViewRow>

          <Card>
            <Title>Live sensor status {refreshing ? '(refreshing...)' : ''}</Title>
            {!latestList.length ? (
              <Muted>No Atmos devices reporting yet.</Muted>
            ) : latestList.map((s) => {
              const payload = s.payload as Record<string, unknown> | undefined;
              const live = s.is_live ? 'LIVE' : 'OFFLINE';
              const sensor = s.sensor_active ? 'ACTIVE' : 'INACTIVE';
              const age = typeof s.age_seconds === 'number' ? `${Math.round(s.age_seconds)}s ago` : 'no signal yet';
              return (
                <Card key={s.id}>
                  <Muted>{s.device_id} - {live} - sensor {sensor}</Muted>
                  <Muted>status: {s.status ?? 'unknown'} - updated {age} - seq {String(s.sequence ?? '-')}</Muted>
                  <Muted>temperature_c: {typeof payload?.temperature_c === 'number' ? String(payload.temperature_c) : '-'}</Muted>
                  <Muted>relative_humidity_pct: {typeof payload?.relative_humidity_pct === 'number' ? String(payload.relative_humidity_pct) : '-'}</Muted>
                  <Muted>sensor_ok: {s.sensor_ok === false ? 'FAIL' : s.sensor_ok === true ? 'OK' : '-'}</Muted>
                </Card>
              );
            })}
            <GhostButton label="Refresh now" onPress={reloadAll} />
          </Card>

          <Card>
            <Title>{field === 'temperature_c' ? 'Temperature' : 'Humidity'} graph</Title>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              <Chip label="Temperature" active={field === 'temperature_c'} onPress={() => setField('temperature_c')} />
              <Chip label="Humidity" active={field === 'relative_humidity_pct'} onPress={() => setField('relative_humidity_pct')} />
            </View>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 6 }}>
              {RANGES.map((r) => (
                <Chip key={r.label} label={r.label} active={r.hours === rangeHours} onPress={() => setRangeHours(r.hours)} />
              ))}
            </View>
            {series.error ? <ErrorBox message={series.error} /> : null}
            <LineChart
              values={chartData.values}
              labels={chartData.labels}
              height={170}
              warningLine={warningLine}
              criticalLine={criticalLine}
              color={field === 'temperature_c' ? '#f97316' : '#06b6d4'}
            />
            <Muted>
              {series.data ? `Tier: ${series.data.granularity} - ${series.data.total} points` : 'Loading series...'}
              {chartStats ? ` - now ${chartStats.current}, avg ${chartStats.avg}, min ${chartStats.min}, max ${chartStats.max}` : ''}
            </Muted>
          </Card>

          <ViewRow>
            <GhostButton label="CSV (hourly)" onPress={() => onExport('hourly', 'csv')} />
            <GhostButton label="JSON (hourly)" onPress={() => onExport('hourly', 'json')} />
            <GhostButton label="CSV (raw)" onPress={() => onExport('raw', 'csv')} />
            <GhostButton label="JSON (raw)" onPress={() => onExport('raw', 'json')} />
          </ViewRow>
          {busy ? <Muted>Preparing download...</Muted> : null}
          {notice ? <Muted>{notice}</Muted> : null}
          {error ? <ErrorBox message={error} /> : null}

          {!!hourlyList.length && (
            <Card>
              <Title>Hourly rollups (today)</Title>
              {[...hourlyList].reverse().slice(0, 12).map((r) => (
                <Card key={r.id}>
                  <Muted>{formatTime(r.hour_start)} - device {r.device_id} - samples {String(r.samples)}</Muted>
                  {r.temperature_c ? <Muted>temp avg {String(r.temperature_c.avg)} ({String(r.temperature_c.min)}-{String(r.temperature_c.max)})</Muted> : null}
                  {r.relative_humidity_pct ? <Muted>humidity avg {String(r.relative_humidity_pct.avg)}</Muted> : null}
                </Card>
              ))}
            </Card>
          )}

          {!!sixList.length && (
            <Card>
              <Title>6-hourly records (4 per day, long-term)</Title>
              {[...sixList].reverse().slice(0, 8).map((r) => (
                <Card key={r.id}>
                  <Muted>{formatTime(r.block_start ?? r.hour_start ?? '')} - device {r.device_id} - samples {String(r.samples)}</Muted>
                  {r.temperature_c ? <Muted>temp avg {String(r.temperature_c.avg)} ({String(r.temperature_c.min)}-{String(r.temperature_c.max)})</Muted> : null}
                  {r.relative_humidity_pct ? <Muted>humidity avg {String(r.relative_humidity_pct.avg)}</Muted> : null}
                </Card>
              ))}
            </Card>
          )}

          {!!(history.data?.items.length) && (
            <Card>
              <Title>Recent 15s readings</Title>
              {(history.data?.items ?? []).map((item) => (
                <Card key={item.id}>
                  <Muted>{formatTime(item.received_at ?? item.recorded_at)} - {item.device_id}</Muted>
                  {Object.entries(item.payload).map(([k, v]) => (
                    <Muted key={k}>{k}: {String(v)}</Muted>
                  ))}
                </Card>
              ))}
            </Card>
          )}
          {!latestList.length && !hourlyList.length && !seriesItems.length ? (
            <Empty message="No Atmos telemetry yet. Ensure the COM3 gateway is running (device-gateway/run-gateway.ps1) and the Serial Monitor is closed." />
          ) : null}
        </>
      )}
    </Screen>
  );
}

function ViewRow({ children }: { children: React.ReactNode }) {
  return <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 }}>{children}</View>;
}
