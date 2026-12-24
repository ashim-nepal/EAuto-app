import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, SafeAreaView, initialWindowMetrics } from 'react-native-safe-area-context';
import { AuthProvider, useAuth } from './hooks/useAuth';
import { isTabRoute, NavigatorProvider, useNav, type TabName } from './navigation/Navigator';
import { LoginScreen } from './features/auth/LoginScreen';
import { ChangePasswordScreen } from './features/auth/ChangePasswordScreen';
import { HomeScreen } from './features/home/HomeScreen';
import { ProjectsScreen } from './features/projects/ProjectsScreen';
import { ProjectDetailScreen } from './features/projects/ProjectDetailScreen';
import { DeviceDetailScreen } from './features/devices/DeviceDetailScreen';
import { TelemetryScreen } from './features/telemetry/TelemetryScreen';
import { ControlsScreen } from './features/controls/ControlsScreen';
import { LogsScreen } from './features/logs/LogsScreen';
import { AlertsScreen } from './features/alerts/AlertsScreen';
import { ProfileScreen } from './features/profile/ProfileScreen';
import { Loading, type IconName } from './components/ui';
import { Ionicons } from '@expo/vector-icons';
import { colors } from './theme';

const TABS: { name: TabName; label: string; icon: IconName }[] = [
  { name: 'Home', label: 'Home', icon: 'home' },
  { name: 'Projects', label: 'Projects', icon: 'folder' },
  { name: 'Alerts', label: 'Alerts', icon: 'notifications' },
  { name: 'Profile', label: 'Profile', icon: 'person' },
];

function Shell() {
  const { ready, user } = useAuth();
  const nav = useNav();

  if (!ready) {
    return (
      <SafeAreaView style={styles.root}>
        <StatusBar style="light" />
        <Loading label="Starting EAuto…" />
      </SafeAreaView>
    );
  }

  // Auth guard (spec §7.1): no protected content before sign-in.
  if (!user) {
    return (
      <SafeAreaView style={styles.root}>
        <StatusBar style="light" />
        <LoginScreen />
      </SafeAreaView>
    );
  }

  // Forced password change (bootstrap/reset credential): app is locked to this screen.
  if (user.must_change_password) {
    return (
      <SafeAreaView style={styles.root}>
        <StatusBar style="light" />
        <ChangePasswordScreen forced />
      </SafeAreaView>
    );
  }

  const route = nav.route;
  let content: React.ReactNode;
  switch (route.name) {
    case 'Home':
      content = <HomeScreen />;
      break;
    case 'Projects':
      content = <ProjectsScreen />;
      break;
    case 'Alerts':
      content = <AlertsScreen />;
      break;
    case 'Profile':
      content = <ProfileScreen />;
      break;
    case 'ProjectDetail':
      content = <ProjectDetailScreen projectId={route.projectId} />;
      break;
    case 'DeviceDetail':
      content = <DeviceDetailScreen projectId={route.projectId} deviceId={route.deviceId} />;
      break;
    case 'Telemetry':
      content = <TelemetryScreen projectId={route.projectId} deviceId={route.deviceId} />;
      break;
    case 'Controls':
      content = <ControlsScreen projectId={route.projectId} deviceId={route.deviceId} />;
      break;
    case 'Logs':
      content = <LogsScreen projectId={route.projectId} />;
      break;
    case 'ChangePassword':
      content = <ChangePasswordScreen />;
      break;
    default:
      content = <HomeScreen />;
  }

  const showTabs = isTabRoute(route);

  return (
    <SafeAreaView style={styles.root} edges={['top', 'left', 'right']}>
      <StatusBar style="light" />
      <View style={{ flex: 1 }}>{content}</View>
      {showTabs && (
        <View style={styles.tabBar}>
          {TABS.map((t) => {
            const active = nav.tab === t.name;
            return (
              <Pressable key={t.name} onPress={() => nav.goTab(t.name)} style={[styles.tab, active && styles.tabActive]}>
                <Ionicons name={t.icon} size={22} color={active ? colors.accent : colors.textMuted} />
                <Text style={[styles.tabText, active && styles.tabTextActive]}>{t.label}</Text>
              </Pressable>
            );
          })}
        </View>
      )}
    </SafeAreaView>
  );
}

export default function App() {
  // SafeAreaProvider is REQUIRED by react-native-safe-area-context in Expo Go;
  // without it SafeAreaView logs "No safe area value available" on device.
  return (
    <SafeAreaProvider initialMetrics={initialWindowMetrics}>
      <AuthProvider>
        <NavigatorProvider>
          <Shell />
        </NavigatorProvider>
      </AuthProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  tabBar: {
    flexDirection: 'row', borderTopWidth: 1, borderTopColor: colors.cardBorder,
    backgroundColor: colors.bgRaised, paddingBottom: 6, paddingTop: 8,
  },
  tab: { flex: 1, alignItems: 'center', paddingVertical: 6, gap: 3 },
  tabActive: { opacity: 1 },
  tabText: { color: colors.textMuted, fontSize: 11, fontWeight: '600' },
  tabTextActive: { color: colors.accent, fontWeight: '800' },
});
