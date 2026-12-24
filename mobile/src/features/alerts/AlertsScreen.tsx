import React, { useState } from 'react';
import { useAuth } from '../../hooks/useAuth';
import * as api from '../../services/api';
import { Card, Empty, ErrorBox, GhostButton, GradientHeader, Loading, Muted, Screen, SeverityBadge, Subtitle, Title, useAsync } from '../../components/ui';
import { formatTime, hasPermission } from '../../types';

export function AlertsScreen({ projectId }: { projectId?: string }) {
  const { info } = useAuth();
  const [notice, setNotice] = useState<string | null>(null);
  const alerts = useAsync(() => api.fetchAlerts(projectId), [projectId, info?.projects.length]);

  async function acknowledge(alertId: string) {
    try {
      await api.acknowledgeAlert(alertId);
      setNotice('Alert acknowledged.');
      alerts.reload();
    } catch (e) {
      setNotice(e instanceof Error ? e.message : 'Acknowledge failed');
    }
  }

  const canAckFor = (pid: string) => hasPermission(info?.projects.find((p) => p.id === pid) ?? null, 'alerts.acknowledge') || info?.user.platform_role === 'super_admin';

  return (
    <Screen>
      <GradientHeader icon="notifications" title="Alerts" subtitle={`${projectId ? 'This project' : 'All your projects'} · active first`} />
      <ErrorBox message={notice} />
      {alerts.loading ? (
        <Loading label="Loading alerts…" />
      ) : alerts.error ? (
        <ErrorBox message={alerts.error} />
      ) : !alerts.data?.length ? (
        <Empty message="No alerts. When a device reports an out-of-range reading, it will appear here." />
      ) : (
        alerts.data.map((a) => (
          <Card key={a.id}>
            <SeverityBadge severity={a.severity} />
            <Title>{a.title ?? 'Alert'}</Title>
            <Subtitle>{a.message ?? ''}</Subtitle>
            <Muted>{a.project_id} · {a.state ?? 'active'} · {formatTime(a.created_at)}</Muted>
            {a.state === 'active' && canAckFor(a.project_id) ? <GhostButton label="Acknowledge" onPress={() => acknowledge(a.id)} /> : null}
          </Card>
        ))
      )}
    </Screen>
  );
}
