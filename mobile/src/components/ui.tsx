import React from 'react';
import {
  ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View, type TextInputProps,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, {
  Circle, Defs, Line, LinearGradient as SvgLinearGradient, Polygon, Polyline, Rect, Stop, Text as SvgText,
} from 'react-native-svg';
import { colors, radius, spacing } from '../theme';

export type IconName = keyof typeof Ionicons.glyphMap;

const TONES: Record<string, readonly [string, string]> = {
  blue: ['#2f7bff', '#1d4ed8'],
  violet: ['#8b5cf6', '#6d28d9'],
  emerald: ['#10b981', '#047857'],
  amber: ['#f59e0b', '#b45309'],
  rose: ['#f43f5e', '#be123c'],
  cyan: ['#06b6d4', '#0e7490'],
};

/** Back button — icon only: a plain "<" chevron in a circular gradient tile, top-left. */
export function BackButton({ onPress, label = 'Back' }: { onPress: () => void; label?: string }) {
  return (
    <Pressable
      onPress={onPress}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [styles.backBtn, pressed && styles.pressed]}
    >
      <LinearGradient colors={['#2563eb', '#7c3aed']} style={styles.backCircle}>
        <Ionicons name="chevron-back" size={24} color="#fff" />
      </LinearGradient>
    </Pressable>
  );
}

export type PillTone = 'success' | 'warning' | 'danger' | 'info' | 'muted';
const PILL_COLORS: Record<PillTone, [string, string]> = {
  success: ['#0f3d2c', '#3ddc97'],
  warning: ['#3d2f0f', '#ffc857'],
  danger: ['#3d1522', '#ff6b6b'],
  info: ['#122c4d', '#4da3ff'],
  muted: ['#1b2740', '#93a4c4'],
};

/** Small icon + label status pill (LIVE, ACTIVE, sensor OK/FAIL, error counts…). */
export function StatusPill({ icon, label, tone = 'muted' }: { icon?: IconName; label: string; tone?: PillTone }) {
  const [bg, fg] = PILL_COLORS[tone];
  return (
    <View style={[styles.pill, { backgroundColor: bg }]}>
      {icon ? <Ionicons name={icon} size={12} color={fg} /> : null}
      <Text style={[styles.pillText, { color: fg }]}>{label}</Text>
    </View>
  );
}

export interface IconTabItem { key: string; label: string; icon: IconName; badge?: number }

/** Icon-based tab bar: horizontal pills with icons, active = blue→violet gradient. */
export function IconTabs({ tabs, value, onChange, compact = false }: {
  tabs: IconTabItem[]; value: string; onChange: (key: string) => void; compact?: boolean;
}) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.iconTabsRow}>
      {tabs.map((t) => {
        const active = t.key === value;
        const inner = (
          <>
            <Ionicons name={t.icon} size={compact ? 16 : 18} color={active ? '#fff' : colors.textMuted} />
            <Text style={[styles.iconTabText, compact && styles.iconTabTextCompact, active && styles.iconTabTextActive]}>{t.label}</Text>
            {typeof t.badge === 'number' && t.badge > 0 ? (
              <View style={styles.tabBadge}>
                <Text style={styles.tabBadgeText}>{t.badge > 99 ? '99+' : String(t.badge)}</Text>
              </View>
            ) : null}
          </>
        );
        return active ? (
          <Pressable key={t.key} onPress={() => onChange(t.key)} accessibilityRole="tab" accessibilityState={{ selected: true }}>
            <LinearGradient colors={['#2563eb', '#7c3aed']} style={[styles.iconTab, compact && styles.iconTabCompact]}>{inner}</LinearGradient>
          </Pressable>
        ) : (
          <Pressable key={t.key} onPress={() => onChange(t.key)} accessibilityRole="tab" accessibilityState={{ selected: false }} style={[styles.iconTab, styles.iconTabIdle, compact && styles.iconTabCompact]}>
            {inner}
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

/** Section heading with gradient icon tile (premium card headers). */
export function SectionHeader({ icon, tone = 'blue', title, subtitle, right }: {
  icon: IconName; tone?: string; title: string; subtitle?: string; right?: React.ReactNode;
}) {
  return (
    <View style={styles.sectionHeader}>
      <IconTile icon={icon} tone={tone} size={38} iconSize={19} />
      <View style={{ flex: 1 }}>
        <Text style={styles.sectionTitle}>{title}</Text>
        {subtitle ? <Text style={styles.sectionSubtitle} numberOfLines={2}>{subtitle}</Text> : null}
      </View>
      {right ?? null}
    </View>
  );
}

/** Gradient icon tile (vector icon font bundled with Expo Go — works offline). */
export function IconTile({ icon, tone = 'blue', size = 44, iconSize = 22 }: { icon: IconName; tone?: string; size?: number; iconSize?: number }) {
  const grad = TONES[tone] ?? TONES.blue;
  return (
    <LinearGradient colors={grad} style={[styles.iconTile, { width: size, height: size, borderRadius: size * 0.3 }]}>
      <Ionicons name={icon} size={iconSize} color="#fff" />
    </LinearGradient>
  );
}

/** Premium gradient hero header used across screens. */
export function GradientHeader({ icon, title, subtitle }: { icon: IconName; title: string; subtitle?: string }) {
  return (
    <LinearGradient colors={['#2563eb', '#7c3aed']} style={styles.hero}>
      <View style={styles.heroIcon}>
        <Ionicons name={icon} size={26} color="#fff" />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={styles.heroTitle}>{title}</Text>
        {subtitle ? <Text style={styles.heroSubtitle}>{subtitle}</Text> : null}
      </View>
    </LinearGradient>
  );
}

/** Gradient avatar with initials. */
export function Avatar({ label, size = 52 }: { label?: string | null; size?: number }) {
  const initials = (() => {
    if (!label) return 'EA';
    const local = label.split('@')[0];
    const parts = local.split(/[._-]+/).filter(Boolean);
    if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
    return local.slice(0, 2).toUpperCase();
  })();
  return (
    <LinearGradient colors={['#2563eb', '#7c3aed']} style={[styles.avatar, { width: size, height: size, borderRadius: size / 2 }]}>
      <Text style={[styles.avatarText, { fontSize: Math.round(size * 0.34) }]}>{initials}</Text>
    </LinearGradient>
  );
}

/** KPI stat tile with gradient icon. */
export function StatTile({ icon, tone, value, label }: { icon: IconName; tone: string; value: string; label: string }) {
  return (
    <View style={[styles.card, styles.statTile]}>
      <IconTile icon={icon} tone={tone} size={40} iconSize={20} />
      <Text style={styles.statValue} numberOfLines={1}>{value}</Text>
      <Text style={styles.muted} numberOfLines={1}>{label}</Text>
    </View>
  );
}

export function Screen({ children, scroll = true }: { children: React.ReactNode; scroll?: boolean }) {
  if (!scroll) return <View style={styles.screen}>{children}</View>;
  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      {children}
    </ScrollView>
  );
}

export function Card({ children, onPress }: { children: React.ReactNode; onPress?: () => void }) {
  if (onPress) {
    return (
      <Pressable onPress={onPress} style={({ pressed }) => [styles.card, pressed && styles.pressed]}>
        {children}
      </Pressable>
    );
  }
  return <View style={styles.card}>{children}</View>;
}

export function Title({ children }: { children: React.ReactNode }) {
  return <Text style={styles.title}>{children}</Text>;
}

export function Subtitle({ children }: { children: React.ReactNode }) {
  return <Text style={styles.subtitle}>{children}</Text>;
}

export function Muted({ children }: { children: React.ReactNode }) {
  return <Text style={styles.muted}>{children}</Text>;
}

export function PrimaryButton({ label, onPress, disabled, loading }: { label: string; onPress: () => void; disabled?: boolean; loading?: boolean }) {
  return (
    <Pressable onPress={onPress} disabled={disabled || loading} style={[styles.btn, (disabled || loading) && styles.btnDisabled]}>
      {loading ? <ActivityIndicator color="#fff" /> : <Text style={styles.btnText}>{label}</Text>}
    </Pressable>
  );
}

export function GhostButton({ label, onPress, danger }: { label: string; onPress: () => void; danger?: boolean }) {
  return (
    <Pressable onPress={onPress} style={[styles.ghostBtn, danger && styles.ghostDanger]}>
      <Text style={[styles.ghostText, danger && { color: colors.danger }]}>{label}</Text>
    </Pressable>
  );
}

export function Chip({ label, active, onPress }: { label: string; active?: boolean; onPress?: () => void }) {
  return (
    <Pressable onPress={onPress} style={[styles.chip, active && styles.chipActive]}>
      <Text style={[styles.chipText, active && styles.chipTextActive]}>{label}</Text>
    </Pressable>
  );
}

export function Field({ label, icon, ...props }: { label: string; icon?: IconName } & TextInputProps) {
  return (
    <View style={styles.fieldWrap}>
      <Text style={styles.label}>{label}</Text>
      <View style={styles.inputRow}>
        {icon ? <Ionicons name={icon} size={18} color={colors.textMuted} /> : null}
        <TextInput
          {...props}
          placeholderTextColor={colors.textMuted}
          style={styles.inputFlex}
          autoCapitalize="none"
          autoCorrect={false}
        />
      </View>
    </View>
  );
}

export function OkText({ children }: { children: React.ReactNode }) {
  return (
    <View style={styles.okBox}>
      <Text style={styles.okText}>{children}</Text>
    </View>
  );
}

export function ErrorBox({ message }: { message: string | null | undefined }) {
  if (!message) return null;
  return (
    <View style={styles.errorBox}>
      <Text style={styles.errorText}>{message}</Text>
    </View>
  );
}

export function Loading({ label = 'Loading…' }: { label?: string }) {
  return (
    <View style={styles.center}>
      <ActivityIndicator color={colors.accent} size="large" />
      <Muted>{label}</Muted>
    </View>
  );
}

export function Empty({ message }: { message: string }) {
  return (
    <Card>
      <Muted>{message}</Muted>
    </Card>
  );
}

export function StatusDot({ status }: { status?: string | null }) {
  const color = status === 'online' || status === 'available' || status === 'executed' ? colors.success : status === 'checking' ? colors.warning : colors.danger;
  return <View style={[styles.dot, { backgroundColor: color }]} />;
}

export function SeverityBadge({ severity }: { severity?: string | null }) {
  const color = severity === 'error' || severity === 'critical' ? colors.danger : severity === 'warning' ? colors.warning : colors.textMuted;
  return <Text style={[styles.badge, { color }]}>{(severity ?? 'info').toUpperCase()}</Text>;
}

export type ChartKind = 'line' | 'area' | 'bar' | 'dots';
export const CHART_KINDS: { key: ChartKind; label: string; icon: IconName }[] = [
  { key: 'line', label: 'Line', icon: 'trending-up' },
  { key: 'area', label: 'Area', icon: 'analytics' },
  { key: 'bar', label: 'Bars', icon: 'bar-chart' },
  { key: 'dots', label: 'Dots', icon: 'radio-button-on' },
];

const WARN_COLOR = '#f59e0b';
const CRIT_COLOR = '#f43f5e';
const fmtTick = (v: number) => (Number.isInteger(v) ? String(v) : v.toFixed(1));

function samplePoints(values: number[], labels: string[] | undefined, maxPts: number) {
  if (values.length <= maxPts) return { values, labels };
  const step = (values.length - 1) / (maxPts - 1);
  const v: number[] = [];
  const l: string[] = [];
  for (let i = 0; i < maxPts; i++) {
    const idx = Math.round(i * step);
    v.push(values[idx]);
    if (labels) l.push(labels[idx] ?? '');
  }
  return { values: v, labels: labels ? l : undefined };
}

function thresholdFill(v: number, fallback: string, warningLine?: number, criticalLine?: number): string {
  if (criticalLine !== undefined && v >= criticalLine) return CRIT_COLOR;
  if (warningLine !== undefined && v >= warningLine) return WARN_COLOR;
  return fallback;
}

/**
 * Premium chart (react-native-svg): line / gradient area / bars / dots,
 * with Y-axis tick labels, X first·mid·last labels, grid, dashed
 * warning/critical thresholds and threshold-coloured points & bars.
 * Dense series are evenly down-sampled (endpoints always kept).
 */
export function PremiumChart({ type = 'line', values, labels, height = 190, warningLine, criticalLine, color = '#2f7bff', unit = '' }: {
  type?: ChartKind;
  values: number[];
  labels?: string[];
  height?: number;
  warningLine?: number;
  criticalLine?: number;
  color?: string;
  unit?: string;
}) {
  const rawId = React.useId().replace(/[^a-zA-Z0-9]/g, '');
  const gradId = `cg${rawId}`;
  const W = 340;
  const H = height;
  const PADL = 36;
  const PADR = 10;
  const PADT = 16;
  const PADB = 24;
  const plotW = W - PADL - PADR;
  const plotH = H - PADT - PADB;

  if (!values.length) {
    return (
      <View style={styles.chartEmpty}>
        <Ionicons name="analytics-outline" size={34} color={colors.textMuted} />
        <Text style={styles.chartEmptyText}>No numeric data yet</Text>
        <Muted>Data will appear here once the sensor reports.</Muted>
      </View>
    );
  }

  const sampled = samplePoints(values, labels, type === 'line' || type === 'area' ? 90 : 42);
  const vals = sampled.values;
  const labs = sampled.labels;

  const all = [...values, ...(warningLine !== undefined ? [warningLine] : []), ...(criticalLine !== undefined ? [criticalLine] : [])];
  let min = Math.min(...all);
  let max = Math.max(...all);
  if (min === max) { min -= 1; max += 1; }
  const spanPad = (max - min) * 0.15;
  min -= spanPad;
  max += spanPad;

  const x = (i: number) => (vals.length === 1 ? PADL + plotW / 2 : PADL + (i * plotW) / (vals.length - 1));
  const y = (v: number) => PADT + plotH - ((v - min) / (max - min)) * plotH;
  const baseY = y(min);
  const ticks = [0, 0.33, 0.66, 1].map((f) => min + f * (max - min));
  const pts = vals.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
  const maxIdx = vals.indexOf(Math.max(...vals));
  const minIdx = vals.indexOf(Math.min(...vals));
  const showDots = vals.length <= 42;
  const shortLabel = (s?: string) => {
    if (!s) return '';
    const d = new Date(s);
    if (!Number.isNaN(d.getTime())) {
      const sameDay = d.toDateString() === new Date().toDateString();
      return sameDay
        ? d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
        : d.toLocaleDateString([], { month: 'short', day: 'numeric' });
    }
    return s.length > 14 ? `${s.slice(0, 14)}…` : s;
  };

  return (
    <View>
      <Svg width="100%" height={H} viewBox={`0 0 ${W} ${H}`}>
        <Defs>
          <SvgLinearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={color} stopOpacity={0.45} />
            <Stop offset="1" stopColor={color} stopOpacity={0.02} />
          </SvgLinearGradient>
        </Defs>

        {/* grid + Y tick labels */}
        {ticks.map((t, i) => (
          <React.Fragment key={i}>
            <Line x1={PADL} x2={W - PADR} y1={y(t)} y2={y(t)} stroke="#334155" strokeWidth={0.6} opacity={0.55} />
            <SvgText x={PADL - 5} y={y(t) + 3} fill="#93a4c4" fontSize="9" textAnchor="end">{fmtTick(t)}{unit}</SvgText>
          </React.Fragment>
        ))}
        <Line x1={PADL} x2={W - PADR} y1={baseY} y2={baseY} stroke="#475569" strokeWidth={1} />

        {/* thresholds */}
        {warningLine !== undefined && (
          <>
            <Line x1={PADL} x2={W - PADR} y1={y(warningLine)} y2={y(warningLine)} stroke={WARN_COLOR} strokeWidth={1.2} strokeDasharray="6,4" />
            <SvgText x={W - PADR - 2} y={y(warningLine) - 4} fill={WARN_COLOR} fontSize="9" fontWeight="bold" textAnchor="end">{`Warning ${fmtTick(warningLine)}${unit}`}</SvgText>
          </>
        )}
        {criticalLine !== undefined && (
          <>
            <Line x1={PADL} x2={W - PADR} y1={y(criticalLine)} y2={y(criticalLine)} stroke={CRIT_COLOR} strokeWidth={1.2} strokeDasharray="6,4" />
            <SvgText x={W - PADR - 2} y={y(criticalLine) - 4} fill={CRIT_COLOR} fontSize="9" fontWeight="bold" textAnchor="end">{`Critical ${fmtTick(criticalLine)}${unit}`}</SvgText>
          </>
        )}

        {/* series by kind */}
        {(type === 'area') && vals.length > 1 && (
          <Polygon points={`${x(0)},${baseY} ${pts} ${x(vals.length - 1)},${baseY}`} fill={`url(#${gradId})`} stroke="none" />
        )}
        {type === 'bar' ? (
          vals.map((v, i) => {
            const bw = Math.max(3, Math.min(18, (plotW / vals.length) * 0.62));
            const top = y(v);
            const fill = thresholdFill(v, color, warningLine, criticalLine);
            const labelled = i === vals.length - 1 || i === maxIdx;
            return (
              <React.Fragment key={i}>
                <Rect x={x(i) - bw / 2} y={top} width={bw} height={Math.max(2, baseY - top)} rx={3} fill={fill} opacity={i === vals.length - 1 ? 1 : 0.82} />
                {labelled ? (
                  <SvgText x={x(i)} y={top - 4} fill={fill} fontSize="9" fontWeight="bold" textAnchor="middle">{fmtTick(v)}{unit}</SvgText>
                ) : null}
              </React.Fragment>
            );
          })
        ) : (
          <>
            {type === 'dots' && vals.length > 1 && (
              <Polyline points={pts} fill="none" stroke={color} strokeWidth={1} opacity={0.35} strokeDasharray="3,4" />
            )}
            {(type === 'line' || type === 'area' || type === 'dots') && vals.length > 1 && (
              <Polyline points={pts} fill="none" stroke={color} strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" />
            )}
            {vals.map((v, i) => {
              if (!showDots && i !== vals.length - 1 && i !== maxIdx && i !== minIdx) return null;
              const isLast = i === vals.length - 1;
              const fill = thresholdFill(v, color, warningLine, criticalLine);
              return (
                <React.Fragment key={i}>
                  {isLast ? <Circle cx={x(i)} cy={y(v)} r={8} fill={color} opacity={0.25} /> : null}
                  <Circle cx={x(i)} cy={y(v)} r={isLast ? 4.5 : 3} fill={fill} stroke="#0b1220" strokeWidth={1.2} />
                  {isLast ? (
                    <SvgText x={x(i)} y={y(v) - 10} fill={fill} fontSize="10" fontWeight="bold" textAnchor="middle">{fmtTick(v)}{unit}</SvgText>
                  ) : null}
                </React.Fragment>
              );
            })}
          </>
        )}

        {/* X labels: first · middle · last */}
        {labs && labs.length > 0 && (
          <>
            <SvgText x={PADL} y={H - 6} fill="#93a4c4" fontSize="9" textAnchor="start">{shortLabel(labs[0])}</SvgText>
            <SvgText x={PADL + plotW / 2} y={H - 6} fill="#93a4c4" fontSize="9" textAnchor="middle">{shortLabel(labs[Math.floor(labs.length / 2)])}</SvgText>
            <SvgText x={W - PADR} y={H - 6} fill="#93a4c4" fontSize="9" textAnchor="end">{shortLabel(labs[labs.length - 1])}</SvgText>
          </>
        )}
      </Svg>

      {/* legend */}
      <View style={styles.chartLegend}>
        <View style={styles.legendItem}><View style={[styles.legendDot, { backgroundColor: color }]} /><Text style={styles.legendText}>Reading</Text></View>
        {warningLine !== undefined ? <View style={styles.legendItem}><View style={[styles.legendDot, { backgroundColor: WARN_COLOR }]} /><Text style={styles.legendText}>{`Warning ≥ ${fmtTick(warningLine)}${unit}`}</Text></View> : null}
        {criticalLine !== undefined ? <View style={styles.legendItem}><View style={[styles.legendDot, { backgroundColor: CRIT_COLOR }]} /><Text style={styles.legendText}>{`Critical ≥ ${fmtTick(criticalLine)}${unit}`}</Text></View> : null}
        <Text style={styles.legendCount}>{`${values.length} pts`}</Text>
      </View>
    </View>
  );
}

/** Back-compat wrappers with richer rendering. */
export function BarChart({ values, labels, height = 190, warningLine, criticalLine, color = '#2f7bff', unit = '' }: {
  values: number[]; labels?: string[]; height?: number; warningLine?: number; criticalLine?: number; color?: string; unit?: string;
}) {
  return <PremiumChart type="bar" values={values} labels={labels} height={height} warningLine={warningLine} criticalLine={criticalLine} color={color} unit={unit} />;
}

export function LineChart({ values, labels, height = 190, warningLine, criticalLine, color = '#2f7bff', unit = '' }: {
  values: number[]; labels?: string[]; height?: number; warningLine?: number; criticalLine?: number; color?: string; unit?: string;
}) {
  return <PremiumChart type="line" values={values} labels={labels} height={height} warningLine={warningLine} criticalLine={criticalLine} color={color} unit={unit} />;
}

export function AreaChart(props: Omit<Parameters<typeof PremiumChart>[0], 'type'>) {
  return <PremiumChart {...props} type="area" />;
}

export function DotChart(props: Omit<Parameters<typeof PremiumChart>[0], 'type'>) {
  return <PremiumChart {...props} type="dots" />;
}

export function useAsync<T>(loader: () => Promise<T>, deps: unknown[] = []) {
  const [data, setData] = React.useState<T | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(true);
  const reload = React.useCallback(() => {
    setLoading(true);
    setError(null);
    loader()
      .then(setData)
      .catch((e: Error) => setError(e.message))
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  React.useEffect(reload, [reload]);
  return { data, error, loading, reload };
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: spacing.md, gap: spacing.md, paddingBottom: 48 },
  card: {
    backgroundColor: colors.card, borderColor: colors.cardBorder, borderWidth: 1,
    borderRadius: radius.md, padding: spacing.md, gap: spacing.xs,
  },
  pressed: { opacity: 0.75 },
  title: { color: colors.text, fontSize: 24, fontWeight: '700' },
  subtitle: { color: colors.textMuted, fontSize: 14 },
  muted: { color: colors.textMuted, fontSize: 13 },
  btn: { backgroundColor: colors.accent, borderRadius: radius.md, paddingVertical: 13, alignItems: 'center' },
  btnDisabled: { opacity: 0.45 },
  btnText: { color: '#fff', fontWeight: '700', fontSize: 16 },
  ghostBtn: { borderColor: colors.cardBorder, borderWidth: 1, borderRadius: radius.md, paddingVertical: 10, paddingHorizontal: 14, alignItems: 'center' },
  ghostDanger: { borderColor: colors.danger },
  ghostText: { color: colors.accent, fontWeight: '600' },
  chip: { borderColor: colors.cardBorder, borderWidth: 1, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 },
  chipActive: { backgroundColor: colors.accentDim, borderColor: colors.accent },
  chipText: { color: colors.textMuted, fontSize: 13 },
  chipTextActive: { color: colors.text, fontWeight: '700' },
  fieldWrap: { gap: 6 },
  label: { color: colors.textMuted, fontSize: 13, fontWeight: '600' },
  inputRow: {
    flexDirection: 'row', alignItems: 'center', gap: 9,
    backgroundColor: colors.inputBg, borderColor: colors.cardBorder, borderWidth: 1, borderRadius: radius.sm,
    paddingHorizontal: 12,
  },
  inputFlex: { flex: 1, color: colors.text, paddingVertical: 11, fontSize: 15 },
  input: {
    backgroundColor: colors.inputBg, borderColor: colors.cardBorder, borderWidth: 1, borderRadius: radius.sm,
    color: colors.text, paddingHorizontal: 12, paddingVertical: 11, fontSize: 15,
  },
  iconTile: { alignItems: 'center', justifyContent: 'center' },
  hero: {
    flexDirection: 'row', alignItems: 'center', gap: 14,
    borderRadius: 20, padding: 20,
    shadowColor: '#4f46e5', shadowOpacity: 0.35, shadowRadius: 18, shadowOffset: { width: 0, height: 10 }, elevation: 6,
  },
  heroIcon: {
    width: 52, height: 52, borderRadius: 15, alignItems: 'center', justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.20)',
  },
  heroTitle: { color: '#fff', fontSize: 21, fontWeight: '800' },
  heroSubtitle: { color: 'rgba(255,255,255,0.85)', fontSize: 13.5, marginTop: 2 },
  avatar: { alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: '#fff', fontWeight: '800' },
  statTile: { flex: 1, alignItems: 'flex-start', marginBottom: 0 },
  statValue: { color: colors.text, fontSize: 19, fontWeight: '800', marginTop: 8 },
  errorBox: { backgroundColor: '#3a1522', borderColor: colors.danger, borderWidth: 1, borderRadius: radius.sm, padding: spacing.sm },
  errorText: { color: '#ffb3b3', fontSize: 14 },
  okBox: { backgroundColor: '#123528', borderColor: colors.success, borderWidth: 1, borderRadius: radius.sm, padding: spacing.sm },
  okText: { color: '#a9f5d6', fontSize: 14 },
  center: { alignItems: 'center', gap: spacing.sm, paddingVertical: 32 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  badge: { fontSize: 11, fontWeight: '800' },
  chart: { flexDirection: 'row', alignItems: 'flex-end', gap: 3, paddingTop: 8 },
  barWrap: { flex: 1, justifyContent: 'flex-end', height: '100%' },
  bar: { backgroundColor: colors.accent, borderTopLeftRadius: 3, borderTopRightRadius: 3 },
  backBtn: { flexDirection: 'row', alignItems: 'center', gap: 9, alignSelf: 'flex-start' },
  backCircle: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  backLabel: { color: colors.text, fontSize: 16, fontWeight: '700' },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 4, borderRadius: 999, paddingHorizontal: 9, paddingVertical: 4 },
  pillText: { fontSize: 11, fontWeight: '800', letterSpacing: 0.3 },
  iconTabsRow: { gap: 8, paddingVertical: 2 },
  iconTab: { flexDirection: 'row', alignItems: 'center', gap: 7, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 10 },
  iconTabCompact: { paddingHorizontal: 11, paddingVertical: 8 },
  iconTabIdle: { backgroundColor: colors.card, borderColor: colors.cardBorder, borderWidth: 1 },
  iconTabText: { color: colors.textMuted, fontSize: 13.5, fontWeight: '700' },
  iconTabTextCompact: { fontSize: 12.5 },
  iconTabTextActive: { color: '#fff' },
  tabBadge: { minWidth: 19, height: 19, borderRadius: 10, paddingHorizontal: 5, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.danger },
  tabBadgeActive: { backgroundColor: '#fff' },
  tabBadgeText: { color: '#fff', fontSize: 10.5, fontWeight: '800' },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', gap: 11, marginBottom: 4 },
  sectionTitle: { color: colors.text, fontSize: 16.5, fontWeight: '800' },
  sectionSubtitle: { color: colors.textMuted, fontSize: 12.5, marginTop: 1 },
  chartEmpty: { alignItems: 'center', gap: 6, paddingVertical: 28 },
  chartEmptyText: { color: colors.text, fontSize: 15, fontWeight: '700' },
  chartLegend: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 14, marginTop: 6 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  legendDot: { width: 9, height: 9, borderRadius: 5 },
  legendText: { color: colors.textMuted, fontSize: 12, fontWeight: '600' },
  legendCount: { color: colors.textMuted, fontSize: 12, fontWeight: '700', marginLeft: 'auto' },
});
