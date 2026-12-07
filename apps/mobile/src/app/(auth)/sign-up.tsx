import { router, useLocalSearchParams } from 'expo-router';
import { Pressable, View } from 'react-native';
import { openWebPage } from '@/lib/openWebPage';
import { useEffect, useState } from 'react';
import { api as request, API_URL, ApiError, errorMessage } from '@/api/client';
import { AuthLink } from '@/components/AuthLink';
import { IntroTitle } from '@/components/game/introParts';
import { Button, Field, Icon, Notice, PasswordField, Row, Screen, T, Toggle } from '@/components/ui';
import { useAuth } from '@/stores/auth';
import { getLocale, useT } from '@/lib/i18n';
import { colors, space } from '@/theme';

const MIN_PASSWORD = 10;
const legalPage = (path: string) => `${API_URL}${path}${getLocale() === 'pt' ? '?lang=pt' : ''}`;

export default function SignUp() {
  const register = useAuth((s) => s.register);
  const { t } = useT();
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  // A creator's link can open sign-up with their code filled in: …://sign-up?code=MARIA
  const params = useLocalSearchParams<{ code?: string }>();
  const [referralCode, setReferralCode] = useState(() => (typeof params.code === 'string' ? params.code.toUpperCase() : ''));
  const code = referralCode.trim().toUpperCase();
  // Most people have no creator code: keep the field folded away unless a creator's link filled it in.
  const [showCode, setShowCode] = useState(() => !!referralCode);
  const passwordOk = password.length >= MIN_PASSWORD;
  const [codeCheck, setCodeCheck] = useState<{ code: string; valid: boolean; name: string | null; club: { name: string } | null } | null>(null);
  // Off until the person turns it on: joining shows their character name to the creator.
  const [joinClub, setJoinClub] = useState(false);

  // Say whose code it is (or that it is wrong) while it is typed, instead of only on submit.
  useEffect(() => {
    if (!/^[A-Z0-9]{3,20}$/.test(code)) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      void request<{ valid: boolean; code: string; name: string | null; club: { name: string } | null }>(`/creators/codes/${encodeURIComponent(code)}`, { anonymous: true })
        .then((result) => { if (!cancelled) setCodeCheck(result); })
        .catch(() => undefined);
    }, 400);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [code]);
  const checked = codeCheck?.code === code ? codeCheck : null;
  const codeFormatError = code && !/^[A-Z0-9]{3,20}$/.test(code) ? 'Creator codes are 3–20 letters and digits.' : undefined;

  const submit = async () => {
    if (!passwordOk || busy) return;
    setBusy(true);
    setError(null);
    try {
      await register({ displayName: displayName.trim(), email: email.trim(), password, ...(code ? { referralCode: code, joinCreatorClub: joinClub && !!checked?.club } : {}) });
    } catch (e) {
      setError(e);
      setBusy(false);
    }
  };

  const api = error instanceof ApiError ? error : null;
  const codeRejected = api?.code === 'REFERRAL_CODE_NOT_FOUND';
  const codeError = codeFormatError ?? (checked && !checked.valid ? 'That creator code was not found. Check it, or leave it empty.' : undefined) ?? (codeRejected ? errorMessage(error) : undefined) ?? api?.issueFor('referralCode');
  return (
    <Screen back>
      <View style={{ marginBottom: space.xl }}>
        <IntroTitle title="Create your account" body="Takes a minute. Your athlete profile comes next." />
      </View>
      {error && !api?.issues.length && !codeRejected ? <Notice tone="danger">{errorMessage(error)}</Notice> : null}
      <Field label="Your name" value={displayName} onChangeText={setDisplayName} autoComplete="name" textContentType="name" error={api?.issueFor('displayName')} returnKeyType="next" />
      <Field label="Email" value={email} onChangeText={setEmail} autoCapitalize="none" autoComplete="email" keyboardType="email-address" textContentType="emailAddress" error={api?.issueFor('email')} hint={t('auth.verifyEmail')} returnKeyType="next" />
      <PasswordField
        label="Password"
        value={password}
        onChangeText={setPassword}
        autoComplete="new-password"
        textContentType="newPassword"
        error={api?.issueFor('password')}
        onSubmitEditing={() => void submit()}
        returnKeyType="go"
        below={
          <Row gap={6} style={{ marginTop: space.xs }}>
            <Icon name={passwordOk ? 'check' : 'lock'} size={14} color={passwordOk ? colors.success : colors.textFaint} />
            <T variant="tiny" color={passwordOk ? colors.success : colors.textMuted}>{`At least ${MIN_PASSWORD} characters`}</T>
          </Row>
        }
      />

      {showCode ? (
        <>
          <Field label="Creator or invite code (optional)" value={referralCode} onChangeText={(v) => setReferralCode(v.toUpperCase())} autoCapitalize="characters" autoCorrect={false} autoComplete="off" error={codeError} hint={checked?.valid ? `Code from ${checked.name}. You get a "Joined with ${checked.name}" badge on your profile.` : 'Supports the creator and adds a badge to your profile. It can only be added in your first week.'} returnKeyType="go" onSubmitEditing={() => void submit()} />
          {checked?.valid && checked.club ? (
            <Toggle label={`Join ${checked.club.name}`} description={`Members-only challenges from ${checked.name}. ${checked.name} sees your character name; other members don’t.`} value={joinClub} onChange={setJoinClub} />
          ) : null}
        </>
      ) : (
        <Pressable accessibilityRole="button" hitSlop={8} onPress={() => setShowCode(true)} style={{ alignSelf: 'flex-start', marginTop: -space.sm, marginBottom: space.lg }}>
          <T variant="small" color={colors.gold}>Have a creator or invite code?</T>
        </Pressable>
      )}

      <Button label="Create account" onPress={() => void submit()} loading={busy} disabled={!displayName || !email || !passwordOk || !!codeFormatError || (!!checked && !checked.valid)} />
      <AuthLink lead="Already have an account?" action="Sign in" onPress={() => router.replace('/sign-in')} />

      <View style={{ marginTop: space.lg }}>
        <T variant="tiny" center>
          <T variant="tiny">By creating an account you agree to the</T>{' '}
          <T variant="tiny" color={colors.text} style={{ textDecorationLine: 'underline' }} onPress={() => void openWebPage(legalPage('/terms'))} accessibilityRole="link">Terms of use</T>{' '}
          <T variant="tiny">and the</T>{' '}
          <T variant="tiny" color={colors.text} style={{ textDecorationLine: 'underline' }} onPress={() => void openWebPage(legalPage('/privacy'))} accessibilityRole="link">Privacy policy</T>
          <T variant="tiny">.</T>
        </T>
        <T variant="tiny" center style={{ marginTop: space.sm }}>You can export or delete everything you log at any time from Settings.</T>
      </View>
    </Screen>
  );
}
