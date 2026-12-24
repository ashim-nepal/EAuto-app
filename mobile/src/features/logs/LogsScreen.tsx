import React, { useState } from 'react';
import { View } from 'react-native';
import { projectById, useAuth } from '../../hooks/useAuth';
import { useNav } from '../../navigation/Navigator';
import * as api from '../../services/api';
import { Card, Chip, Empty, ErrorBox, GhostButton, Loading, Muted, Screen, SeverityBadge, Subtitle, Title, useAsync } from '../../components/ui';
import { formatTime, hasPermission } from '../../types';

const SEVERITIES = ['all', 'info', 'warning', 'error'];

export function LogsScreen({ projectId }: { projectId: string }) {
  const { info } = useAuth();
  const nav = useNav();
  const project = projectById(info, projectId);
  const [severity, setSeverity] = useState('all');
  const [confirmClear, setConfirmClear] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const logs = useAsync(() => api.fetchLogs(projectId, severity), [projectId, severity]);
  const canDelete = hasPermission(project, 'logs.delete');

  async function onDelete(logId: string) {
    try {
      await api.deleteLog(projectId, logId);
      setNotice('Log deleted (soft-delete). Telemetry and audit history are untouched.');
      logs.reload();
    } catch (e) {
      setNotice(e instanceof Error ? e.message : 'Delete failed');
    }
  }

  async function onClear() {
    try {
      const res = await api.clearLogs(projectId);
      setNotice(`Cleared ${res.cleared} project log(s). Telemetry, commands and audit logs were NOT deleted.`);
      setConfirmClear(false);
      logs.reload();
    } catch (e) {
      setNotice(e instanceof Error ? e.message : 'Clear failed');
    }
  }

  return (
    <Screen>
      <GhostButton label="‹ Back" onPress={() => nav.back()} />
      <Title>Project logs</Title>
      <Subtitle>Remote commands, alerts and device events. Local joystick movement is intentionally NOT logged here.</Subtitle>

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
        {SEVERITIES.map((s) => (
          <Chip key={s} label={s} active={severity === s} onPress={() => setSeverity(s)} />
        ))}
      </View>

      <ErrorBox message={notice} />
      {logs.error ? <ErrorBox message={logs.error} /> : null}

      {canDelete && (
        <Card>
          <Muted>You have logs.delete permission.</Muted>
          {!confirmClear ? (
            <GhostButton label="Clear all project logs…" danger onPress={() => setConfirmClear(true)} />
          ) : (
            <>
              <Muted>Clear ALL visible project logs? Telemetry/commands/audit stay intact.</Muted>
              <GhostButton label="Confirm clear" danger onPress={onClear} />
              <GhostButton label="Cancel" onPress={() => setConfirmClear(false)} />
            </>
          )}
        </Card>
      )}

      {logs.loading ? (
        <Loading label="Loading logs…" />
      ) : !logs.data?.items.length ? (
        <Empty message="No project logs match this filter yet." />
      ) : (
        logs.data.items.map((log) => (
          <Card key={log.id}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <SeverityBadge severity={log.severity} />
              <Muted>{log.category}</Muted>
            </View>
            <Muted>{formatTime(log.created_at)}</Muted>
            <Subtitle>{log.message}</Subtitle>
            {canDelete ? <GhostButton label="Delete this log" danger onPress={() => onDelete(log.id)} /> : null}
          </Card>
        ))
      )}
    </Screen>
  );
}
