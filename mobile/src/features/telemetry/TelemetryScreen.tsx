import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNav } from '../../navigation/Navigator';
import * as api from '../../services/api';
import {
  BackButton, Card, Chip, Empty, ErrorBox, GradientHeader, IconTabs, IconTile, Loading, Muted,
  PremiumChart, Screen, SectionHeader, StatTile, StatusPill, Subtitle, Title, CHART_KINDS,
  useAsync, type ChartKind, type IconTabItem,
} from '../../components/ui';
import { colors } from '../../theme';
import type { HourlyRecord, LatestState, SeriesPoint, TierRecord } from '../../types';
import { formatTime } from '../../types';
import { loadLiveRefresh, saveLiveRefresh } from '../../storage/secure';
import * as FileSystem from 'expo-file-system/legacy';

type Granularity = 'hourly' | 'raw';
type Field = 'temperature_c' | 'relative_humidity_pct';
type TabKey = 'overview' | 'live' | 'charts' | 'records' | 'errors';
type RecordTab = 'hourly' | 'six' | 'raw';

const RANGES: { label: string; hours: number }[] = [
  { label: '30m', hours: 0.5 },
  { label: '1H', hours: 1 },
  { label: '6H', hours: 6 },
  { label: '24H', hours: 24 },
  { label: '7D', hours: 168 },
  { label: '30D', hours: 720 },
];

const TEMP_COLOR = '#f97316';
const HUM_COLOR = '#06b6d4';
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const short = (v: number) => (Number.isInteger(v) ? String(v) : v.toFixed(1));

function statsOf(values: number[]) {
  if (!values.length) return null;
  return {
    current: values[values.length - 1],
    avg: Math.round((values.reduce((a, b) => a + b, 0) / values.length) * 100) / 100,
    min: Math.min(...values),
    max: Math.max(...values),
  };
}

export function TelemetryScreen({ projectId, deviceId, deviceName, headerInfo }: {
  projectId: string;
  deviceId?: string;
  /** Station name (e.g. "Atmos Station 001") shown in the header when opened from a device. */
  deviceName?: string;
  /** Extra device info card rendered above the tabs (used on the station page). */
  headerInfo?: React.ReactNode;
}) {
  const nav = useNav();
  const [tab, setTab] = useState<TabKey>('overview');
  const [recordTab, setRecordTab] = useState<RecordTab>('hourly');
  const [chartKind, setChartKind] = useState<ChartKind>('area');
  const [rangeHours, setRangeHours] = useState(1);
  const [field, setField] = useState<Field>('temperature_c');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Per-project live-refresh preference: polling is OFF unless the user
  // turns it on for this project/device (remembered in secure storage).
  const [liveRefresh, setLiveRefresh] = useState(false);

  const history = useAsync(() => api.fetchTelemetryHistory(projectId, deviceId, 1, 20), [projectId, deviceId]);
  const latest = useAsync(() => (projectId ? api.fetchLatestTelemetry(projectId) : Promise.resolve([] as LatestState[])), [projectId]);
  const hourly = useAsync(() => (projectId ? api.fetchHourlyTelemetry(projectId, deviceId) : Promise.resolve({ items: [] as HourlyRecord[], total: 0 })), [projectId, deviceId]);
  const sixHourly = useAsync(() => (projectId ? api.fetchSixHourlyTelemetry(projectId, deviceId) : Promise.resolve({ items: [] as TierRecord[], total: 0 })), [projectId, deviceId]);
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

  // Load this project's saved live-refresh choice (default OFF).
  useEffect(() => {
    let cancelled = false;
    loadLiveRefresh(projectId, deviceId).then((on) => {
      if (!cancelled) setLiveRefresh(on);
    });
    return () => { cancelled = true; };
  }, [projectId, deviceId]);

  // Poll every 15s ONLY when live refresh is switched on for this project —
  // otherwise the backend is hit once on open and on manual Refresh taps.
  useEffect(() => {
    if (!liveRefresh) return;
    const timer = setInterval(reloadAll, 15000);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [liveRefresh, projectId, deviceId, rangeHours]);

  function toggleLiveRefresh() {
    const next = !liveRefresh;
    setLiveRefresh(next);
    void saveLiveRefresh(projectId, deviceId, next);
    if (next) reloadAll();
  }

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

  // On a station page (deviceId set) the dashboard shows only that station's readings.
  const latestList = (latest.data ?? []).filter((s) => !deviceId || s.device_id === deviceId);
  const hourlyList = hourly.data?.items ?? [];
  const sixList = sixHourly.data?.items ?? [];
  const bootstrapping = !latest.data && !hourly.data && (latest.loading || hourly.loading);
  const refreshing = latest.loading || series.loading;

  const sensorErrors = useMemo(
    () => hourlyList.reduce((n, r) => n + (r.sensor_error_count ?? 0), 0),
    [hourlyList],
  );
  const totalSamples = useMemo(
    () => hourlyList.reduce((n, r) => n + (r.samples ?? 0), 0),
    [hourlyList],
  );
  const errorRate = totalSamples > 0 ? (sensorErrors / totalSamples) * 100 : 0;
  const healthPct = Math.max(0, Math.min(100, 100 - errorRate));
  const offlineCount = latestList.filter((s) => !s.is_live).length;
  const failedSensors = latestList.filter((s) => s.sensor_ok === false);

  const errorsByDevice = useMemo(() => {
    const map = new Map<string, { errors: number; samples: number; hours: number }>();
    for (const r of hourlyList) {
      const cur = map.get(r.device_id) ?? { errors: 0, samples: 0, hours: 0 };
      cur.errors += r.sensor_error_count ?? 0;
      cur.samples += r.samples ?? 0;
      cur.hours += 1;
      map.set(r.device_id, cur);
    }
    return [...map.entries()]
      .map(([device, v]) => ({ device, ...v }))
      .sort((a, b) => b.errors - a.errors);
  }, [hourlyList]);

  const worstHours = useMemo(
    () => [...hourlyList].filter((r) => (r.sensor_error_count ?? 0) > 0).sort((a, b) => (b.sensor_error_count ?? 0) - (a.sensor_error_count ?? 0)).slice(0, 12),
    [hourlyList],
  );

  const seriesItems = series.data?.items ?? [];

  const tempSeries = useMemo(() => {
    const values: number[] = []; const labels: string[] = [];
    for (const p of seriesItems) if (typeof p.temperature_c === 'number') { values.push(p.temperature_c); labels.push(formatTime(p.ts)); }
    return { values, labels };
  }, [seriesItems]);

  const humSeries = useMemo(() => {
    const values: number[] = []; const labels: string[] = [];
    for (const p of seriesItems) if (typeof p.relative_humidity_pct === 'number') { values.push(p.relative_humidity_pct); labels.push(formatTime(p.ts)); }
    return { values, labels };
  }, [seriesItems]);

  const chartData = field === 'temperature_c' ? tempSeries : humSeries;
  const chartStats = useMemo(() => statsOf(chartData.values), [chartData]);
  const tempStats = useMemo(() => statsOf(tempSeries.values), [tempSeries]);
  const humStats = useMemo(() => statsOf(humSeries.values), [humSeries]);

  const thresholds = latestList[0]?.thresholds ?? null;
  const warningLine = field === 'temperature_c' ? (thresholds?.temperature_warning ?? 30) : (thresholds?.humidity_warning ?? 70);
  const criticalLine = field === 'temperature_c' ? (thresholds?.temperature_critical ?? 35) : (thresholds?.humidity_critical ?? 80);
  const tempWarn = thresholds?.temperature_warning ?? 30;
  const tempCrit = thresholds?.temperature_critical ?? 35;
  const humWarn = thresholds?.humidity_warning ?? 70;
  const humCrit = thresholds?.humidity_critical ?? 80;
  const liveCount = latestList.filter((s) => s.is_live).length;

  const currentJudgement = !chartStats ? null
    : chartStats.current >= criticalLine ? { label: 'Critical range', tone: 'danger' as const, icon: 'close-circle' as const }
    : chartStats.current >= warningLine ? { label: 'Warning range', tone: 'warning' as const, icon: 'warning' as const }
    : { label: 'Within limits', tone: 'success' as const, icon: 'checkmark-circle' as const };

  const tabs: IconTabItem[] = [
    { key: 'overview', label: 'Overview', icon: 'grid-outline' },
    { key: 'live', label: 'Live', icon: 'pulse-outline', badge: offlineCount },
    { key: 'charts', label: 'Charts', icon: 'bar-chart-outline' },
    { key: 'records', label: 'Records', icon: 'layers-outline' },
    { key: 'errors', label: 'Errors', icon: 'warning-outline', badge: sensorErrors || failedSensors.length },
  ];

  function openChart(f: Field) {
    setField(f);
    setTab('charts');
  }

  function renderExportCard() {
    const btns: { label: string; sub: string; g: Granularity; f: 'csv' | 'json' }[] = [
      { label: 'CSV', sub: 'Hourly', g: 'hourly', f: 'csv' },
      { label: 'JSON', sub: 'Hourly', g: 'hourly', f: 'json' },
      { label: 'CSV', sub: 'Raw 15s', g: 'raw', f: 'csv' },
      { label: 'JSON', sub: 'Raw 15s', g: 'raw', f: 'json' },
    ];
    return (
      <Card>
        <SectionHeader icon="cloud-download-outline" tone="violet" title="Export report" subtitle="Download telemetry for spreadsheets or tooling" />
        <View style={styles.exportGrid}>
          {btns.map((b) => (
            <Pressable
              key={`${b.g}-${b.f}`}
              disabled={busy}
              onPress={() => onExport(b.g, b.f)}
              style={({ pressed }) => [styles.exportBtn, pressed && styles.pressed, busy && styles.dim]}
            >
              <Ionicons name="download-outline" size={20} color={colors.accent} />
              <Text style={styles.exportLabel}>{b.label}</Text>
              <Text style={styles.exportSub}>{b.sub}</Text>
            </Pressable>
          ))}
        </View>
        {busy ? <Muted>Preparing download…</Muted> : null}
        {notice ? <Muted>{notice}</Muted> : null}
        {error ? <ErrorBox message={error} /> : null}
      </Card>
    );
  }

  function renderOverview() {
    return (
      <>
        <View style={styles.kpiRow}>
          <StatTile icon="pulse-outline" tone="emerald" value={String(liveCount)} label="Devices live" />
          <StatTile icon="warning" tone="rose" value={String(sensorErrors)} label="Sensor errors" />
        </View>
        <View style={styles.kpiRow}>
          <StatTile icon="thermometer" tone="amber" value={tempStats ? `${short(tempStats.current)}°C` : '—'} label="Temp now" />
          <StatTile icon="water" tone="cyan" value={humStats ? `${short(humStats.current)}%` : '—'} label="Humidity now" />
        </View>
        <View style={styles.kpiRow}>
          <StatTile icon="layers" tone="violet" value={String(hourlyList.length)} label="Hourly records" />
          <StatTile icon="list" tone="blue" value={String(totalSamples)} label="Samples (hr)" />
        </View>

        <Card>
          <SectionHeader icon="shield-checkmark" tone="emerald" title="Sensor health" subtitle={`${sensorErrors} errors in ${totalSamples} samples`} />
          <View style={styles.healthTrack}>
            <View style={[styles.healthFill, { width: `${Math.max(2, healthPct)}%`, backgroundColor: healthPct >= 95 ? colors.success : healthPct >= 80 ? colors.warning : colors.danger }]} />
          </View>
          <View style={styles.healthRow}>
            <StatusPill icon={healthPct >= 95 ? 'checkmark-circle' : 'warning'} tone={healthPct >= 95 ? 'success' : healthPct >= 80 ? 'warning' : 'danger'} label={`${healthPct.toFixed(1)}% healthy`} />
            <Muted>{errorRate.toFixed(2)}% error rate</Muted>
          </View>
        </Card>

        <Pressable onPress={() => openChart('temperature_c')} style={({ pressed }) => pressed && styles.pressed}>
          <Card>
            <SectionHeader icon="thermometer" tone="amber" title="Temperature" subtitle={tempStats ? `Now ${short(tempStats.current)}°C · avg ${short(tempStats.avg)}°C · ${short(tempStats.min)}–${short(tempStats.max)}°C` : 'No temperature data yet'} />
            <PremiumChart type="area" values={tempSeries.values} labels={tempSeries.labels} height={150} warningLine={tempWarn} criticalLine={tempCrit} color={TEMP_COLOR} unit="°" />
          </Card>
        </Pressable>

        <Pressable onPress={() => openChart('relative_humidity_pct')} style={({ pressed }) => pressed && styles.pressed}>
          <Card>
            <SectionHeader icon="water" tone="cyan" title="Humidity" subtitle={humStats ? `Now ${short(humStats.current)}% · avg ${short(humStats.avg)}% · ${short(humStats.min)}–${short(humStats.max)}%` : 'No humidity data yet'} />
            <PremiumChart type="area" values={humSeries.values} labels={humSeries.labels} height={150} warningLine={humWarn} criticalLine={humCrit} color={HUM_COLOR} unit="%" />
          </Card>
        </Pressable>

        {renderExportCard()}
      </>
    );
  }

  function renderLive() {
    return (
      <Card>
        <SectionHeader
          icon="pulse" tone="emerald" title="Live sensor details"
          subtitle={refreshing ? 'Refreshing…' : liveRefresh ? 'Readings every ~2.5s · auto-refresh 15s ON' : 'Readings every ~2.5s · manual refresh (turn Live refresh on above)'}
          right={
            <Pressable onPress={reloadAll} hitSlop={8} style={styles.refreshBtn} accessibilityLabel="Refresh now">
              <Ionicons name="refresh" size={17} color={colors.accent} />
              <Text style={styles.refreshText}>Refresh</Text>
            </Pressable>
          }
        />
        {!latestList.length ? (
          <Muted>No Atmos devices reporting yet.</Muted>
        ) : latestList.map((s) => {
          const payload = s.payload as Record<string, unknown> | undefined;
          const temp = num(payload?.temperature_c);
          const hum = num(payload?.relative_humidity_pct);
          const live = !!s.is_live;
          const active = !!s.sensor_active;
          const age = typeof s.age_seconds === 'number' ? `${Math.round(s.age_seconds)}s ago` : 'no signal yet';
          return (
            <View key={s.id} style={[styles.deviceCard, { borderColor: live ? colors.cardBorder : '#5c2a35' }]}>
              <View style={styles.deviceHead}>
                <IconTile icon="hardware-chip" tone="cyan" size={42} iconSize={21} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.deviceId} numberOfLines={1}>{s.device_id}</Text>
                  <Muted>{s.status ?? 'unknown'} · updated {age}</Muted>
                </View>
                <Ionicons name={live ? 'radio' : 'radio-outline'} size={22} color={live ? colors.success : colors.danger} />
              </View>
              <View style={styles.pillRow}>
                <StatusPill icon={live ? 'pulse' : 'close-circle'} tone={live ? 'success' : 'danger'} label={live ? 'LIVE' : 'OFFLINE'} />
                <StatusPill icon={active ? 'eye' : 'eye-off'} tone={active ? 'info' : 'muted'} label={active ? 'SENSOR ACTIVE' : 'SENSOR INACTIVE'} />
                <StatusPill
                  icon={s.sensor_ok === false ? 'close-circle' : 'checkmark-circle'}
                  tone={s.sensor_ok === false ? 'danger' : s.sensor_ok === true ? 'success' : 'muted'}
                  label={s.sensor_ok === false ? 'SENSOR FAIL' : s.sensor_ok === true ? 'SENSOR OK' : 'SENSOR —'}
                />
              </View>
              <View style={styles.valueRow}>
                <View style={[styles.valueTile, styles.valueTemp]}>
                  <Ionicons name="thermometer" size={20} color={TEMP_COLOR} />
                  <Text style={styles.valueNum}>{temp !== null ? `${short(temp)}°C` : '—'}</Text>
                  <Text style={styles.valueLabel}>Temperature</Text>
                </View>
                <View style={[styles.valueTile, styles.valueHum]}>
                  <Ionicons name="water" size={20} color={HUM_COLOR} />
                  <Text style={styles.valueNum}>{hum !== null ? `${short(hum)}%` : '—'}</Text>
                  <Text style={styles.valueLabel}>Humidity</Text>
                </View>
              </View>
              <Muted>Seq {String(s.sequence ?? '-')} · received {formatTime(s.received_at)}</Muted>
              {s.thresholds ? (
                <Muted>Thresholds — temp warn {String(s.thresholds.temperature_warning ?? '-')}° / crit {String(s.thresholds.temperature_critical ?? '-')}° · humidity warn {String(s.thresholds.humidity_warning ?? '-')} / crit {String(s.thresholds.humidity_critical ?? '-')}</Muted>
              ) : null}
            </View>
          );
        })}
      </Card>
    );
  }

  function renderCharts() {
    const isTemp = field === 'temperature_c';
    return (
      <Card>
        <SectionHeader
          icon={isTemp ? 'thermometer' : 'water'} tone={isTemp ? 'amber' : 'cyan'}
          title={isTemp ? 'Temperature graph' : 'Humidity graph'}
          subtitle={series.data ? `${series.data.granularity} tier · ${series.data.total} points${refreshing ? ' · refreshing…' : ''}` : 'Loading series…'}
        />
        <IconTabs
          compact
          tabs={[
            { key: 'temperature_c', label: 'Temperature', icon: 'thermometer' },
            { key: 'relative_humidity_pct', label: 'Humidity', icon: 'water' },
          ]}
          value={field}
          onChange={(k) => setField(k as Field)}
        />
        <View style={styles.rangeRow}>
          {RANGES.map((r) => (
            <Chip key={r.label} label={r.label} active={r.hours === rangeHours} onPress={() => setRangeHours(r.hours)} />
          ))}
        </View>
        <IconTabs
          compact
          tabs={CHART_KINDS.map((c) => ({ key: c.key, label: c.label, icon: c.icon }))}
          value={chartKind}
          onChange={(k) => setChartKind(k as ChartKind)}
        />
        {series.error ? <ErrorBox message={series.error} /> : null}
        <PremiumChart
          type={chartKind}
          values={chartData.values}
          labels={chartData.labels}
          height={210}
          warningLine={warningLine}
          criticalLine={criticalLine}
          color={isTemp ? TEMP_COLOR : HUM_COLOR}
          unit={isTemp ? '°' : '%'}
        />
        {chartStats ? (
          <>
            <View style={styles.kpiRow}>
              <StatTile icon="speedometer" tone={isTemp ? 'amber' : 'cyan'} value={`${short(chartStats.current)}${isTemp ? '°C' : '%'}`} label="Now" />
              <StatTile icon="analytics" tone="violet" value={`${short(chartStats.avg)}${isTemp ? '°C' : '%'}`} label="Average" />
            </View>
            <View style={styles.kpiRow}>
              <StatTile icon="arrow-down" tone="blue" value={`${short(chartStats.min)}${isTemp ? '°C' : '%'}`} label="Minimum" />
              <StatTile icon="arrow-up" tone="rose" value={`${short(chartStats.max)}${isTemp ? '°C' : '%'}`} label="Maximum" />
            </View>
            <View style={styles.insightRow}>
              {currentJudgement ? <StatusPill icon={currentJudgement.icon} tone={currentJudgement.tone} label={currentJudgement.label} /> : null}
              <Muted>Spread {short(chartStats.max - chartStats.min)}{isTemp ? '°C' : '%'} · warn ≥ {short(warningLine)} · crit ≥ {short(criticalLine)}</Muted>
            </View>
          </>
        ) : (
          <Muted>No data in this range yet — try a wider range.</Muted>
        )}
      </Card>
    );
  }

  function renderRecordCard(r: TierRecord | HourlyRecord, kind: 'hourly' | 'six') {
    const when = (r as TierRecord).block_start ?? r.hour_start;
    const errs = r.sensor_error_count ?? 0;
    const tempPct = r.temperature_c ? Math.max(0, Math.min(100, (r.temperature_c.avg / 50) * 100)) : 0;
    const humPct = r.relative_humidity_pct ? Math.max(0, Math.min(100, r.relative_humidity_pct.avg)) : 0;
    return (
      <View key={r.id} style={styles.recordCard}>
        <View style={styles.recordHead}>
          <IconTile icon={kind === 'hourly' ? 'time' : 'layers'} tone={errs > 0 ? 'rose' : 'violet'} size={38} iconSize={19} />
          <View style={{ flex: 1 }}>
            <Text style={styles.recordTime} numberOfLines={1}>{formatTime(when)}</Text>
            <Muted>{r.device_id}</Muted>
          </View>
          <StatusPill icon="list" tone="muted" label={`${r.samples} samples`} />
          <StatusPill icon={errs > 0 ? 'warning' : 'shield-checkmark'} tone={errs > 0 ? 'danger' : 'success'} label={errs > 0 ? `${errs} errors` : '0 errors'} />
        </View>
        {r.temperature_c ? (
          <View style={styles.recordMetric}>
            <Ionicons name="thermometer" size={17} color={TEMP_COLOR} />
            <Text style={styles.recordAvg}>{short(r.temperature_c.avg)}°C</Text>
            <View style={styles.metricTrack}><View style={[styles.metricFill, { width: `${tempPct}%`, backgroundColor: TEMP_COLOR }]} /></View>
            <Muted>{short(r.temperature_c.min)}–{short(r.temperature_c.max)}°C</Muted>
          </View>
        ) : null}
        {r.relative_humidity_pct ? (
          <View style={styles.recordMetric}>
            <Ionicons name="water" size={17} color={HUM_COLOR} />
            <Text style={styles.recordAvg}>{short(r.relative_humidity_pct.avg)}%</Text>
            <View style={styles.metricTrack}><View style={[styles.metricFill, { width: `${humPct}%`, backgroundColor: HUM_COLOR }]} /></View>
            <Muted>{short(r.relative_humidity_pct.min)}–{short(r.relative_humidity_pct.max)}%</Muted>
          </View>
        ) : null}
      </View>
    );
  }

  function renderRecords() {
    return (
      <>
        <IconTabs
          tabs={[
            { key: 'hourly', label: 'Hourly', icon: 'time-outline' },
            { key: 'six', label: '6-Hourly', icon: 'layers-outline' },
            { key: 'raw', label: 'Raw 15s', icon: 'pulse-outline' },
          ]}
          value={recordTab}
          onChange={(k) => setRecordTab(k as RecordTab)}
        />
        <Card>
          {recordTab === 'hourly' ? (
            <>
              <SectionHeader icon="time" tone="violet" title="Hourly rollups" subtitle="Today · newest first" />
              {!hourlyList.length ? <Muted>No hourly records yet.</Muted> : [...hourlyList].reverse().slice(0, 14).map((r) => renderRecordCard(r, 'hourly'))}
            </>
          ) : recordTab === 'six' ? (
            <>
              <SectionHeader icon="layers" tone="blue" title="6-hourly records" subtitle="4 per day · long-term trend" />
              {!sixList.length ? <Muted>No 6-hourly records yet.</Muted> : [...sixList].reverse().slice(0, 10).map((r) => renderRecordCard(r, 'six'))}
            </>
          ) : (
            <>
              <SectionHeader icon="pulse" tone="emerald" title="Recent 15s readings" subtitle="Latest raw payloads" />
              {!history.data?.items.length ? <Muted>No raw readings yet.</Muted> : history.data.items.map((item) => (
                <View key={item.id} style={styles.recordCard}>
                  <View style={styles.recordHead}>
                    <IconTile icon="hardware-chip" tone="cyan" size={38} iconSize={19} />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.recordTime}>{formatTime(item.received_at ?? item.recorded_at)}</Text>
                      <Muted>{item.device_id}</Muted>
                    </View>
                    <Ionicons name="time-outline" size={17} color={colors.textMuted} />
                  </View>
                  <View style={styles.payloadRow}>
                    {Object.entries(item.payload).map(([k, v]) => (
                      <View key={k} style={styles.payloadChip}>
                        <Text style={styles.payloadKey}>{k}</Text>
                        <Text style={styles.payloadVal}>{String(v)}</Text>
                      </View>
                    ))}
                  </View>
                </View>
              ))}
            </>
          )}
        </Card>
        {renderExportCard()}
      </>
    );
  }

  function renderErrors() {
    const affected = errorsByDevice.filter((d) => d.errors > 0).length;
    return (
      <>
        <View style={styles.kpiRow}>
          <StatTile icon="warning" tone="rose" value={String(sensorErrors)} label="Total errors" />
          <StatTile icon="hardware-chip" tone="amber" value={String(affected)} label="Devices affected" />
        </View>
        <View style={styles.kpiRow}>
          <StatTile icon="pulse" tone="violet" value={`${errorRate.toFixed(1)}%`} label="Error rate" />
          <StatTile icon="shield-checkmark" tone="emerald" value={`${healthPct.toFixed(1)}%`} label="Sensor health" />
        </View>

        {failedSensors.length > 0 ? (
          <Card>
            <SectionHeader icon="close-circle" tone="rose" title="Sensors currently failing" subtitle="Latest state reports sensor_ok = FAIL" />
            {failedSensors.map((s) => (
              <View key={s.id} style={styles.failRow}>
                <IconTile icon="warning" tone="rose" size={38} iconSize={19} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.deviceId}>{s.device_id}</Text>
                  <Muted>{s.status ?? 'unknown'} · {typeof s.age_seconds === 'number' ? `${Math.round(s.age_seconds)}s ago` : 'no signal'}</Muted>
                </View>
                <StatusPill icon="close-circle" tone="danger" label="FAIL" />
              </View>
            ))}
          </Card>
        ) : null}

        <Card>
          <SectionHeader icon="bug-outline" tone="rose" title="Errors by device" subtitle="Hourly rollups, worst first" />
          {!errorsByDevice.length ? (
            <Muted>No hourly data to summarise yet.</Muted>
          ) : errorsByDevice.map((d) => {
            const pct = d.samples > 0 ? (d.errors / d.samples) * 100 : 0;
            return (
              <View key={d.device} style={styles.errorRow}>
                <IconTile icon="hardware-chip" tone={d.errors > 0 ? 'rose' : 'emerald'} size={38} iconSize={19} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.deviceId} numberOfLines={1}>{d.device}</Text>
                  <Muted>{d.hours} hours · {d.samples} samples</Muted>
                  <View style={styles.metricTrack}>
                    <View style={[styles.metricFill, { width: `${Math.max(d.errors > 0 ? 4 : 0, Math.min(100, pct * 4))}%`, backgroundColor: d.errors > 0 ? '#f43f5e' : '#10b981' }]} />
                  </View>
                </View>
                <StatusPill icon={d.errors > 0 ? 'warning' : 'checkmark-circle'} tone={d.errors > 0 ? 'danger' : 'success'} label={`${d.errors} err`} />
              </View>
            );
          })}
        </Card>

        <Card>
          <SectionHeader icon="time" tone="amber" title="Worst hours" subtitle="Hours with sensor errors, highest first" />
          {!worstHours.length ? (
            <View style={styles.allGood}>
              <Ionicons name="shield-checkmark" size={40} color={colors.success} />
              <Text style={styles.allGoodTitle}>No sensor errors recorded</Text>
              <Muted>Every hourly record is clean. Errors will be listed here when a sensor reports a fault.</Muted>
            </View>
          ) : worstHours.map((r) => renderRecordCard(r, 'hourly'))}
        </Card>
      </>
    );
  }

  return (
    <Screen>
      <BackButton onPress={() => nav.back()} />
      <GradientHeader
        icon="pulse-outline"
        title={deviceName ?? 'Atmos Report'}
        subtitle={deviceName ? 'Atmos station dashboard' : deviceId ? `Device ${deviceId}` : 'All devices in project'}
      />
      <View>
        <Title>Telemetry &amp; Atmos</Title>
        <Subtitle>Live sensor report — storage keeps 1 reading per 15s, averaged to 10-min, hourly and 6-hourly tiers. Refreshes only when you turn Live refresh on (per project), otherwise use Refresh.</Subtitle>
      </View>

      {/* Backend-load control: 15s polling is opt-in per project/device. */}
      <View style={styles.refreshControls}>
        <Pressable
          onPress={toggleLiveRefresh}
          accessibilityRole="switch"
          accessibilityState={{ checked: liveRefresh }}
          style={[styles.liveToggle, liveRefresh ? styles.liveToggleOn : styles.liveToggleOff]}
        >
          <Ionicons name={liveRefresh ? 'pause' : 'play'} size={15} color={liveRefresh ? '#fff' : colors.textMuted} />
          <Text style={[styles.liveToggleText, liveRefresh && styles.liveToggleTextOn]}>
            Live refresh {liveRefresh ? 'ON · every 15s' : 'OFF'}
          </Text>
        </Pressable>
        <Pressable
          onPress={reloadAll}
          disabled={refreshing}
          accessibilityLabel="Refresh now"
          style={[styles.manualRefresh, refreshing && styles.dim]}
        >
          <Ionicons name="refresh" size={16} color={colors.accent} />
          <Text style={styles.manualRefreshText}>{refreshing ? 'Refreshing…' : 'Refresh'}</Text>
        </Pressable>
      </View>

      {headerInfo ?? null}

      <IconTabs tabs={tabs} value={tab} onChange={(k) => setTab(k as TabKey)} />

      {bootstrapping ? (
        <Loading label="Loading Atmos telemetry…" />
      ) : latest.error && !latest.data ? (
        <ErrorBox message={latest.error} />
      ) : (
        <>
          {tab === 'overview' && renderOverview()}
          {tab === 'live' && renderLive()}
          {tab === 'charts' && renderCharts()}
          {tab === 'records' && renderRecords()}
          {tab === 'errors' && renderErrors()}
          {!latestList.length && !hourlyList.length && !seriesItems.length ? (
            <Empty message="No Atmos telemetry yet. Ensure the COM3 gateway is running (device-gateway/run-gateway.ps1) and the Serial Monitor is closed." />
          ) : null}
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  pressed: { opacity: 0.8 },
  dim: { opacity: 0.5 },
  kpiRow: { flexDirection: 'row', gap: 10 },
  refreshBtn: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: colors.accentDim, borderRadius: 999, paddingHorizontal: 11, paddingVertical: 7 },
  refreshText: { color: colors.accent, fontSize: 12.5, fontWeight: '700' },
  refreshControls: { flexDirection: 'row', gap: 9 },
  liveToggle: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, borderRadius: 12, paddingVertical: 11, paddingHorizontal: 12, borderWidth: 1 },
  liveToggleOn: { backgroundColor: '#047857', borderColor: '#047857' },
  liveToggleOff: { backgroundColor: colors.card, borderColor: colors.cardBorder },
  liveToggleText: { color: colors.textMuted, fontSize: 13.5, fontWeight: '800' },
  liveToggleTextOn: { color: '#fff' },
  manualRefresh: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, backgroundColor: colors.accentDim, borderRadius: 12, paddingVertical: 11, paddingHorizontal: 14 },
  manualRefreshText: { color: colors.accent, fontSize: 13.5, fontWeight: '800' },
  healthTrack: { height: 12, borderRadius: 6, backgroundColor: colors.inputBg, overflow: 'hidden' },
  healthFill: { height: '100%', borderRadius: 6 },
  healthRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  rangeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  insightRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 10 },
  deviceCard: { backgroundColor: colors.bgRaised, borderWidth: 1, borderRadius: 16, padding: 14, gap: 11 },
  deviceHead: { flexDirection: 'row', alignItems: 'center', gap: 11 },
  deviceId: { color: colors.text, fontSize: 15.5, fontWeight: '800' },
  pillRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  valueRow: { flexDirection: 'row', gap: 10 },
  valueTile: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 12, paddingVertical: 12, paddingHorizontal: 12 },
  valueTemp: { backgroundColor: '#2e1c0d' },
  valueHum: { backgroundColor: '#0a2e3a' },
  valueNum: { color: colors.text, fontSize: 19, fontWeight: '800' },
  valueLabel: { color: colors.textMuted, fontSize: 11.5, fontWeight: '600' },
  recordCard: { backgroundColor: colors.bgRaised, borderColor: colors.cardBorder, borderWidth: 1, borderRadius: 14, padding: 12, gap: 9 },
  recordHead: { flexDirection: 'row', alignItems: 'center', gap: 9, flexWrap: 'wrap' },
  recordTime: { color: colors.text, fontSize: 14.5, fontWeight: '700' },
  recordMetric: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  recordAvg: { color: colors.text, fontSize: 15, fontWeight: '800', minWidth: 58 },
  metricTrack: { flex: 1, height: 7, borderRadius: 4, backgroundColor: colors.inputBg, overflow: 'hidden' },
  metricFill: { height: '100%', borderRadius: 4 },
  payloadRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  payloadChip: { backgroundColor: colors.inputBg, borderColor: colors.cardBorder, borderWidth: 1, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 6 },
  payloadKey: { color: colors.textMuted, fontSize: 10.5, fontWeight: '700' },
  payloadVal: { color: colors.text, fontSize: 13.5, fontWeight: '800' },
  failRow: { flexDirection: 'row', alignItems: 'center', gap: 11, backgroundColor: '#2a121c', borderColor: '#5c2a35', borderWidth: 1, borderRadius: 14, padding: 12 },
  errorRow: { flexDirection: 'row', alignItems: 'center', gap: 11, backgroundColor: colors.bgRaised, borderColor: colors.cardBorder, borderWidth: 1, borderRadius: 14, padding: 12 },
  allGood: { alignItems: 'center', gap: 7, paddingVertical: 18 },
  allGoodTitle: { color: colors.text, fontSize: 16, fontWeight: '800' },
  exportGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 9 },
  exportBtn: { width: '48%', flexGrow: 1, alignItems: 'center', gap: 3, backgroundColor: colors.bgRaised, borderColor: colors.cardBorder, borderWidth: 1, borderRadius: 14, paddingVertical: 14 },
  exportLabel: { color: colors.text, fontSize: 15, fontWeight: '800', letterSpacing: 0.6 },
  exportSub: { color: colors.textMuted, fontSize: 12, fontWeight: '600' },
});
