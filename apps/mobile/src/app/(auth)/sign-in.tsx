import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { ApiError, errorMessage } from '@/api/client';
import { Button, Field, Notice, PasswordField, Screen, T } from '@/components/ui';
import { AuthLink } from '@/components/AuthLink';
import { useAuth } from '@/stores/auth';
import { colors, space } from '@/theme';

export default function SignIn() {
  const signIn = useAuth((s) => s.signIn);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const submit = async () => {
    if (!email || !password || busy) return;
    setBusy(true);
    setError(null);
    try {
      await signIn(email.trim(), password);
      // The root layout swaps to the app as soon as the session exists.
    } catch (e) {
      setError(e);
      setBusy(false);
    }
  };

  const api = error instanceof ApiError ? error : null;
  return (
    <Screen title="Welcome back" back>
      <T variant="small" style={{ marginBottom: space.xl }}>Sign in to pick up where you left off.</T>
      {error && !api?.issues.length ? <Notice tone="danger">{errorMessage(error)}</Notice> : null}
      <Field label="Email" value={email} onChangeText={setEmail} autoCapitalize="none" autoComplete="email" keyboardType="email-address" textContentType="emailAddress" error={api?.issueFor('email')} returnKeyType="next" />
      <PasswordField
        label="Password"
        value={password}
        onChangeText={setPassword}
        autoComplete="current-password"
        textContentType="password"
        error={api?.issueFor('password')}
        onSubmitEditing={() => void submit()}
        returnKeyType="go"
        below={
          <View style={{ alignItems: 'flex-end', marginTop: space.xs }}>
            <Pressable accessibilityRole="button" hitSlop={10} onPress={() => router.push('/forgot-password')}>
              <T variant="small" color={colors.gold}>Forgot password?</T>
            </Pressable>
          </View>
        }
      />
      <Button label="Sign in" onPress={() => void submit()} loading={busy} disabled={!email || !password} />
      <AuthLink lead="New to Ascensis?" action="Create an account" onPress={() => router.replace('/sign-up')} />
    </Screen>
  );
}
