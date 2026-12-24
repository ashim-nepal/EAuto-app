import React from 'react';
import { useAuth } from '../../hooks/useAuth';
import { useNav } from '../../navigation/Navigator';
import { Ionicons } from '@expo/vector-icons';
import { View } from 'react-native';
import { Card, Empty, GradientHeader, IconTile, Muted, Screen, Title } from '../../components/ui';
import { hasPermission } from '../../types';
import { colors } from '../../theme';

export function ProjectsScreen() {
  const { info } = useAuth();
  const nav = useNav();
  const projects = info?.projects ?? [];

  return (
    <Screen>
      <GradientHeader icon="folder" title="My Projects" subtitle="Only projects explicitly granted to your account are shown." />
      {!projects.length ? (
        <Empty message="No project access yet. An administrator must assign you to a project." />
      ) : (
        projects.map((p) => (
          <Card key={p.id} onPress={() => nav.go({ name: 'ProjectDetail', projectId: p.id })}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <IconTile icon="folder" tone="violet" />
              <View style={{ flex: 1 }}>
                <Title>{p.name}</Title>
                <Muted>{p.module_id ?? 'generic'} v{p.module_version ?? '1.0'}</Muted>
              </View>
              <Ionicons name="chevron-forward" size={20} color={colors.textMuted} />
            </View>
            <Muted>
              {[
                hasPermission(p, 'telemetry.view') && 'telemetry',
                hasPermission(p, 'device.control.remote') && 'remote control',
                hasPermission(p, 'logs.delete') && 'log delete',
              ].filter(Boolean).join(' · ') || 'view only'}
            </Muted>
          </Card>
        ))
      )}
    </Screen>
  );
}
