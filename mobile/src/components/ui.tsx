import React from 'react';
import {
  ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View, type TextInputProps,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Circle, Line, Polyline, Text as SvgText } from 'react-native-svg';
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

/** Simple bar chart (no native chart library needed in Expo Go). */
export function BarChart({ values, height = 120 }: { values: number[]; height?: number }) {
  if (!values.length) return <Muted>No numeric data yet</Muted>;
  const max = Math.max(...values, 1);
  return (
    <View style={[styles.chart, { height }]}>
      {values.map((v, i) => (
        <View key={i} style={[styles.barWrap]}>
          <View style={[styles.bar, { height: Math.max(4, (Math.abs(v) / max) * (height - 16)) }]} />
        </View>
      ))}
    </View>
  );
}

/** Line chart with optional warning/critical threshold lines (react-native-svg, bundled in Expo Go). */
export function LineChart({ values, labels, height = 160, warningLine, criticalLine, color = '#2f7bff' }: {
  values: number[];
  labels?: string[];
  height?: number;
  warningLine?: number;
  criticalLine?: number;
  color?: string;
}) {
  const W = 320;
  const H = height;
  const PAD = 10;
  if (!values.length) return <Muted>No numeric data yet</Muted>;
  const all = [...values, ...(warningLine !== undefined ? [warningLine] : []), ...(criticalLine !== undefined ? [criticalLine] : [])];
  let min = Math.min(...all);
  let max = Math.max(...all);
  if (min === max) { min -= 1; max += 1; }
  const spanPad = (max - min) * 0.15;
  min -= spanPad;
  max += spanPad;
  const x = (i: number) => (values.length === 1 ? W / 2 : PAD + (i * (W - PAD * 2)) / (values.length - 1));
  const y = (v: number) => H - PAD - ((v - min) / (max - min)) * (H - PAD * 2);
  const pts = values.map((v, i) => `${x(i)},${y(v)}`).join(' ');
  return (
    <View>
      <Svg width="100%" height={H} viewBox={`0 0 ${W} ${H}`}>
        {[0.25, 0.5, 0.75].map((f) => (
          <Line key={String(f)} x1={PAD} x2={W - PAD} y1={H * f} y2={H * f} stroke="#334155" strokeWidth={0.5} opacity={0.5} />
        ))}
        {warningLine !== undefined && (
          <>
            <Line x1={PAD} x2={W - PAD} y1={y(warningLine)} y2={y(warningLine)} stroke="#f59e0b" strokeWidth={1} strokeDasharray="5,4" />
            <SvgText x={W - PAD - 2} y={y(warningLine) - 3} fill="#f59e0b" fontSize="9" textAnchor="end">{`warn ${warningLine}`}</SvgText>
          </>
        )}
        {criticalLine !== undefined && (
          <>
            <Line x1={PAD} x2={W - PAD} y1={y(criticalLine)} y2={y(criticalLine)} stroke="#f43f5e" strokeWidth={1} strokeDasharray="5,4" />
            <SvgText x={W - PAD - 2} y={y(criticalLine) - 3} fill="#f43f5e" fontSize="9" textAnchor="end">{`critical ${criticalLine}`}</SvgText>
          </>
        )}
        <Polyline points={pts} fill="none" stroke={color} strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" />
        <Circle cx={x(values.length - 1)} cy={y(values[values.length - 1])} r={3.5} fill={color} />
      </Svg>
      {labels && labels.length ? <Muted>{labels[0]} to {labels[labels.length - 1]}</Muted> : null}
    </View>
  );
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
});
