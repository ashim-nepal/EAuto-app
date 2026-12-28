import React, { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as api from '../services/api';
import { Muted, StatusPill, useAsync } from './ui';
import { colors } from '../theme';

/**
 * Activate/close the serial gateway from the backend. The gateway is the
 * COM3→API bridge; start/stop are backend admin operations
 * (POST /admin/gateway/start|stop), so this needs an admin/super_admin login.
 * Close the Arduino Serial Monitor first — only one app can own COM3.
 * Used on the Atmos landing page (alongside dashboard/logs) and the station page.
 */
export function GatewayControl() {
  const gw = useAsync(() => api.fetchGatewayStatus(), []);
  const [busy, setBusy] = useState<'start' | 'stop' | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const running = gw.data?.state === 'running';

  async function act(kind: 'start' | 'stop') {
    setBusy(kind);
    setErr(null);
    try {
      if (kind === 'start') await api.startGateway();
      else await api.stopGateway();
      setTimeout(() => gw.reload(), 1500);
    } catch (e) {
      setErr(e instanceof Error ? e.message : `${kind} failed`);
    } finally {
      setBusy(null);
    }
  }

  const ports = gw.data?.serial_ports?.length ? gw.data.serial_ports.join(', ') : 'none found';
  return (
    <View style={styles.gwBox}>
      <View style={styles.gwHead}>
        <Ionicons name="link" size={17} color={colors.accent} />
        <Text style={styles.gwTitle}>Serial gateway ({gw.data?.expected_port ?? 'COM3'} → backend)</Text>
        <StatusPill
          icon={running ? 'radio' : 'close-circle'}
          tone={running ? 'success' : 'danger'}
          label={running ? 'RUNNING' : gw.loading ? '…' : 'STOPPED'}
        />
      </View>
      <Muted>
        {running
          ? `pid ${gw.data?.pid ?? '-'}${gw.data?.managed_by_backend ? ' · started by backend' : ' · started manually'}`
          : `Ports: ${ports} · close the Arduino Serial Monitor before starting`}
      </Muted>
      {err ? <Text style={styles.gwErr}>{err}</Text> : null}
      {gw.error && !err ? <Text style={styles.gwErr}>Gateway control needs an admin login ({gw.error}).</Text> : null}
      <View style={styles.gwBtns}>
        <Pressable
          onPress={() => act('start')}
          disabled={running || !!busy}
          style={({ pressed }) => [styles.gwBtn, styles.gwStart, (running || !!busy) && styles.gwDim, pressed && styles.gwPressed]}
        >
          {busy === 'start' ? <ActivityIndicator color="#fff" size="small" /> : <Ionicons name="play" size={16} color="#fff" />}
          <Text style={styles.gwBtnText}>Start gateway</Text>
        </Pressable>
        <Pressable
          onPress={() => act('stop')}
          disabled={!running || !!busy}
          style={({ pressed }) => [styles.gwBtn, styles.gwStop, (!running || !!busy) && styles.gwDim, pressed && styles.gwPressed]}
        >
          {busy === 'stop' ? <ActivityIndicator color="#fff" size="small" /> : <Ionicons name="square" size={14} color="#fff" />}
          <Text style={styles.gwBtnText}>Stop gateway</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  gwBox: { backgroundColor: colors.bgRaised, borderColor: colors.cardBorder, borderWidth: 1, borderRadius: 14, padding: 12, gap: 8 },
  gwHead: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  gwTitle: { color: colors.text, fontSize: 14.5, fontWeight: '800', flex: 1 },
  gwErr: { color: colors.danger, fontSize: 12.5, fontWeight: '600' },
  gwBtns: { flexDirection: 'row', gap: 9 },
  gwBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, borderRadius: 11, paddingVertical: 11 },
  gwStart: { backgroundColor: '#047857' },
  gwStop: { backgroundColor: '#be123c' },
  gwBtnText: { color: '#fff', fontSize: 14, fontWeight: '800' },
  gwDim: { opacity: 0.4 },
  gwPressed: { opacity: 0.75 },
});
