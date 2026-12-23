import React, { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, Text, View } from 'react-native';
import { Screen, Field, Button, ErrorNote } from '../src/components/ui';
import { useTheme } from '../src/theme/tokens';
import { useAuth } from '../src/store/auth';

export default function Login() {
  const t = useTheme();
  const { login, register } = useAuth();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      if (mode === 'login') await login(email.trim(), password);
      else await register({ name: name.trim(), email: email.trim(), password });
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={{ marginTop: 60, alignItems: 'center', marginBottom: 32 }}>
          <View style={{ width: 64, height: 64, borderRadius: 20, backgroundColor: t.primary, alignItems: 'center', justifyContent: 'center' }}>
            <Text style={{ color: t.onPrimary, fontSize: 28, fontWeight: '800' }}>₹</Text>
          </View>
          <Text style={{ fontSize: 24, fontWeight: '700', color: t.text, marginTop: 14 }}>PaisaLog</Text>
          <Text style={{ color: t.muted, fontSize: 13, marginTop: 4 }}>Record · Understand · Manage your money</Text>
        </View>

        {mode === 'register' && (
          <Field label="Full name" value={name} onChangeText={setName} autoCapitalize="words" />
        )}
        <Field label="Email" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" />
        <Field label="Password" value={password} onChangeText={setPassword} secure />
        {mode === 'register' && (
          <Text style={{ color: t.muted, fontSize: 12, marginTop: -6, marginBottom: 12 }}>
            8+ characters with upper, lower and a digit
          </Text>
        )}

        <ErrorNote error={error} />
        <Button title={mode === 'login' ? 'Log in' : 'Create account'} onPress={submit} loading={busy} />
        <Button
          variant="ghost"
          title={mode === 'login' ? 'New here? Create an account' : 'Have an account? Log in'}
          onPress={() => setMode(mode === 'login' ? 'register' : 'login')}
        />
      </KeyboardAvoidingView>
    </Screen>
  );
}
