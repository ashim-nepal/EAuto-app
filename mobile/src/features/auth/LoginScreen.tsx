import React, { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import { API_BASE_URL } from '../../config';
import { useAuth } from '../../hooks/useAuth';
import { fetchServiceStatus } from '../../services/api';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { Card, ErrorBox, Field, GhostButton, IconTile, Muted, PrimaryButton, Screen, StatusDot, Subtitle, Title } from '../../components/ui';
import type { ServiceStatusState } from '../../types';

export function LoginScreen() {
  const { login } = useAuth();
  const [email, setEmail] = useState('demo@eauto.local');
  const [password, setPassword] = useState('DemoUser123!');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [statusState, setStatusState] = useState<ServiceStatusState>('checking');
  const [statusMessage, setStatusMessage] = useState('Checking service…');
  const [rememberHint, setRememberHint] = useState<string | null>(null);

  const checkStatus = useCallback(async () => {
    setStatusState('checking');
    setStatusMessage('Checking service…');
    try {
      const s = await fetchServiceStatus();
      if (s.status === 'available') {
        setStatusState('available');
        setStatusMessage('Sign-in service is available');
      } else {
        setStatusState('unavailable');
        setStatusMessage('Sign-in is temporarily unavailable');
      }
    } catch {
      setStatusState('unknown');
      setStatusMessage('Could not check service availability');
    }
  }, []);

  useEffect(() => { checkStatus(); }, [checkStatus]);

  async function onLogin() {
    setError(null);
    setBusy(true);
    try {
      await login(email, password);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Sign-in failed');
      setRememberHint('If this keeps failing, tap "Check service availability" and confirm the API address in app.json.');
    } finally {
      setBusy(false);
    }
  }

  const dotStatus = statusState === 'available' ? 'available' : statusState === 'checking' ? 'checking' : 'unavailable';

  return (
    <Screen>
      <View style={{ alignItems: 'center', gap: 12, marginTop: 24 }}>
        <LinearGradient colors={['#2563eb', '#7c3aed']} style={{ width: 76, height: 76, borderRadius: 22, alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name="cube" size={38} color="#fff" />
        </LinearGradient>
        <View style={{ alignItems: 'center', gap: 3 }}>
          <Title>EAuto</Title>
          <Subtitle>Embedded Automation</Subtitle>
          <Muted>One platform. Multiple projects. One secure sign-in.</Muted>
        </View>
      </View>

      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <IconTile icon="pulse" tone="emerald" size={38} iconSize={19} />
          <View style={{ flex: 1 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <StatusDot status={dotStatus} />
              <Muted>{statusMessage}</Muted>
            </View>
            <Muted>API: {API_BASE_URL}</Muted>
          </View>
        </View>
        <GhostButton label="Check service availability" onPress={checkStatus} />
      </Card>

      <Field label="Email" icon="mail" value={email} onChangeText={setEmail} placeholder="you@example.com" keyboardType="email-address" textContentType="username" />
      <Field label="Password" icon="lock-closed" value={password} onChangeText={setPassword} placeholder="Your password" secureTextEntry textContentType="password" />

      <ErrorBox message={error} />
      {rememberHint && error ? <Muted>{rememberHint}</Muted> : null}

      <PrimaryButton label="Sign in" onPress={onLogin} loading={busy} disabled={!email || !password} />
      <View style={{ alignItems: 'center' }}>
        <Muted>Dev:</Muted>
        <Muted>demo@eauto.local / DemoUser123!</Muted>
        <Muted>superadmin@eauto.local / Superadmin@123 (must set a new password at first sign-in)</Muted>
      </View>
    </Screen>
  );
}
