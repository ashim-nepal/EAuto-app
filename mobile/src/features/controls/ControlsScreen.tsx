import React, { useState } from 'react';
import { View } from 'react-native';
import { projectById, useAuth } from '../../hooks/useAuth';
import { useNav } from '../../navigation/Navigator';
import * as api from '../../services/api';
import { Card, ErrorBox, Field, GhostButton, Loading, Muted, PrimaryButton, Screen, Subtitle, Title, useAsync } from '../../components/ui';
import { hasPermission, type Command } from '../../types';

const PARAM_HINTS: Record<string, string> = {
  'led.green.set': 'on (true/false)',
  'buzzer.set': 'on (true/false)',
  'servo.angle.set': 'angle_degrees (0-180)',
  'relay.channel1.set': 'on (true/false)',
};

function buildParams(action: string, raw: string): Record<string, unknown> {
  const hint = PARAM_HINTS[action] ?? '';
  if (hint.includes('angle_degrees')) {
    const n = Number(raw);
    return { angle_degrees: Number.isFinite(n) ? n : 90 };
  }
  if (raw.trim() === '' || hint.includes('true/false')) {
    const on = raw.trim().toLowerCase();
    return { on: on === '' ? true : on === 'true' || on === '1' || on === 'on' };
  }
  return { value: raw };
}

export function ControlsScreen({ projectId, deviceId }: { projectId: string; deviceId: string }) {
  const { info } = useAuth();
  const nav = useNav();
  const project = projectById(info, projectId);
  const device = useAsync(() => api.fetchDevice(deviceId), [deviceId]);
  const [values, setValues] = useState<Record<string, string>>({});
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [lastCommand, setLastCommand] = useState<Command | null>(null);
  const [poll, setPoll] = useState(0);

  const canRemote = hasPermission(project, 'device.control.remote');
  const caps = (device.data?.capabilities ?? []).filter((c) => !c.endsWith('.read'));

  async function send(action: string) {
    setError(null);
    setBusyAction(action);
    try {
      const cmd = await api.createCommand(deviceId, action, buildParams(action, values[action] ?? ''));
      setLastCommand(cmd);
      setPoll((p) => p + 1);
      // Poll briefly for a device acknowledgement (spec §13.2: pending != executed).
      let current = cmd;
      for (let i = 0; i < 5 && (current.status === 'pending' || current.status === 'published'); i++) {
        await new Promise((r) => setTimeout(r, 1200));
        current = await api.fetchCommand(cmd.id);
        setLastCommand(current);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Command failed');
    } finally {
      setBusyAction(null);
    }
  }

  return (
    <Screen>
      <GhostButton label="‹ Back" onPress={() => nav.back()} />
      <Title>Remote controls</Title>
      <Subtitle>Commands go through the EAuto API. “Pending” means accepted, not executed — wait for the device acknowledgement.</Subtitle>

      {device.loading ? (
        <Loading />
      ) : device.error ? (
        <ErrorBox message={device.error} />
      ) : (
        <>
          <Card>
            <Muted>Mode: Remote (via API) · Permission: {canRemote ? 'device.control.remote granted' : 'missing — commands disabled'}</Muted>
            <Muted>Device: {device.data?.name} ({device.data?.status ?? 'unknown'})</Muted>
          </Card>

          <ErrorBox message={error} />

          {caps.length === 0 ? (
            <Card><Muted>This device exposes no control capabilities (only .read sensor capabilities).</Muted></Card>
          ) : (
            caps.map((cap) => (
              <Card key={cap}>
                <Title>{cap}</Title>
                <Muted>Parameter: {PARAM_HINTS[cap] ?? 'value'}</Muted>
                <Field
                  label="Value"
                  value={values[cap] ?? ''}
                  onChangeText={(t) => setValues((v) => ({ ...v, [cap]: t }))}
                  placeholder={PARAM_HINTS[cap] ?? 'value'}
                  keyboardType={PARAM_HINTS[cap]?.includes('angle') ? 'numeric' : 'default'}
                />
                <PrimaryButton label={`Send ${cap}`} onPress={() => send(cap)} disabled={!canRemote} loading={busyAction === cap} />
              </Card>
            ))
          )}

          {lastCommand && (
            <Card>
              <Title>Last command</Title>
              <Muted>{lastCommand.action} → {lastCommand.status}{lastCommand.error_code ? ` (${lastCommand.error_code})` : ''}</Muted>
              <Muted>Poll #{poll} · id {lastCommand.id.slice(0, 8)}…</Muted>
              {lastCommand.status === 'pending' ? <Muted>Waiting for device acknowledgement… (no MQTT broker connected in dev demo)</Muted> : null}
            </Card>
          )}
          <View>
            <GhostButton label="View command history in logs" onPress={() => nav.go({ name: 'Logs', projectId })} />
          </View>
        </>
      )}
    </Screen>
  );
}
