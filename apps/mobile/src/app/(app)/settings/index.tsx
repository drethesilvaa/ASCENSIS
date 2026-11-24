import { ENGINE_VERSION } from '@ascensis/engine';
import { router } from 'expo-router';
import { useState } from 'react';
import { Linking, Platform, View } from 'react-native';
import { api, API_URL, errorMessage } from '@/api/client';
import { useApiMutation, useEntitlements, useMe } from '@/api/hooks';
import { Button, Card, Field, ListItem, Notice, Row, Screen, Section, Segmented, T } from '@/components/ui';
import { CreatorCodeCard } from '@/components/game/CreatorCodeCard';
import { manageSubscriptions, purchasesAvailable } from '@/services/purchases';
import { useAuth } from '@/stores/auth';
import { useOutbox } from '@/stores/outbox';
import { useTutorial } from '@/stores/tutorial';
import { colors, setThemePreference, space, themePreference, type ThemePreference } from '@/theme';

export default function Settings() {
  const me = useMe();
  const entitlements = useEntitlements();
  const subscribed = Object.values(entitlements.data?.features ?? {}).filter((f) => f.source === 'store' && f.active);
  const signOut = useAuth((s) => s.signOut);
  const outbox = useOutbox();
  const showTutorial = useTutorial((s) => s.show);
  const changePassword = useApiMutation<{ currentPassword: string; newPassword: string }>((body) => ({ path: '/auth/change-password', method: 'POST', body }));

  const [theme, setTheme] = useState<ThemePreference>(themePreference);
  const [deleting, setDeleting] = useState(false);
  const [password, setPassword] = useState('');
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [changing, setChanging] = useState(false);
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');

  const deleteAccount = async () => {
    setDeleteError(null);
    try {
      await api('/me', { method: 'DELETE', body: { password } });
      await signOut();
    } catch (e) {
      setDeleteError(errorMessage(e));
    }
  };

  return (
    <Screen title="Settings" back>
      <Section title="You" style={{ marginTop: 0 }}>
        <Card style={{ paddingVertical: space.xs }}>
          <ListItem icon="helm" title="Profile and disciplines" detail={me.data ? `${me.data.profile.displayName} · ${me.data.email}` : undefined} onPress={() => router.push('/profile/edit')} />
          <ListItem icon="ruler" title="Training preferences" detail="Units, rest days and pauses" onPress={() => router.push('/training-preferences')} />
          <ListItem icon="link" title="Health data" detail={Platform.OS === 'ios' ? 'Apple Health' : Platform.OS === 'android' ? 'Health Connect' : 'Apple Health and Health Connect'} onPress={() => router.push('/settings/integrations')} />
          <ListItem icon="bell" title="Notifications" detail="Push alerts and in-app updates" onPress={() => router.push('/settings/notifications')} />
          <ListItem icon="lock" title="Privacy" detail="Visibility and search settings" onPress={() => router.push('/settings/privacy')} />
          <ListItem icon="flag" title="Result reviews" detail="Held results and the proof you sent" onPress={() => router.push('/reviews')} />
          <ListItem icon="refresh" title="Import workout history" detail="From FitNotes, Hevy or Strong" onPress={() => router.push('/settings/import')} />
          <ListItem icon="scroll" title="Your data" detail="Import or export your Ascensis data" onPress={() => router.push('/settings/data')} />
          {subscribed.length > 0 && purchasesAvailable() ? (
            <ListItem
              icon="star"
              title="Subscriptions"
              detail={subscribed.map((f) => `${f.feature === 'coach' ? 'Coach' : 'Organisations'}${f.expiresAt ? ` · renews or ends ${new Date(f.expiresAt).toLocaleDateString()}` : ''}`).join('\n')}
              onPress={() => void manageSubscriptions()}
            />
          ) : null}
        </Card>
        <CreatorCodeCard />
      </Section>

      {me.data?.role === 'ADMIN' ? (
        <Section title="Staff">
          <Card style={{ paddingVertical: space.xs }}>
            <ListItem icon="warning" title="Review queue" detail="Review requests, proof and coach checks" onPress={() => router.push('/staff/reviews')} />
            <ListItem icon="check" title="Result verification" detail="Flagged results, activities and milestones" onPress={() => router.push('/staff/verification')} />
            <ListItem icon="scroll" title="World content" detail="Quests, lore, heroes and realms" onPress={() => router.push('/staff/content')} />
            <ListItem icon="trophy" title="Community challenge" detail="Create an event open to everyone" onPress={() => router.push('/staff/challenges')} />
            <ListItem icon="refresh" title="Scheduler" detail="Refresh all progression now" onPress={() => router.push('/staff/scheduler')} />
            <ListItem icon="star" title="Creators" detail="Influencer codes, results and report links" onPress={() => router.push('/staff/creators')} />
          </Card>
        </Section>
      ) : null}

      <Section title="Help">
        <Card style={{ paddingVertical: space.xs }}>
          <ListItem icon="info" title="App tutorial" detail="A quick tour of the app" onPress={showTutorial} />
          <ListItem icon="info" title="Help and support" detail="Common questions and how to contact us" onPress={() => void Linking.openURL(`${API_URL}/support`)} />
          <ListItem icon="scroll" title="Privacy policy" detail="What we collect and why" onPress={() => void Linking.openURL(`${API_URL}/privacy`)} />
          <ListItem icon="scroll" title="Terms of use" detail="The rules for using Ascensis" onPress={() => void Linking.openURL(`${API_URL}/terms`)} />
        </Card>
      </Section>

      <Section title="Appearance">
        <Card>
          <T variant="heading" style={{ marginBottom: space.sm }}>Theme</T>
          <Segmented<ThemePreference>
            value={theme}
            onChange={(value) => {
              setTheme(value);
              void setThemePreference(value);
            }}
            options={[{ value: 'system', label: 'System' }, { value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' }]}
          />
          <T variant="tiny" style={{ marginTop: space.sm }}>System follows your phone’s light or dark mode. The app redraws itself when the theme changes.</T>
        </Card>
      </Section>

      {outbox.items.length > 0 ? (
        <Section title="Waiting to sync">
          <Card>
            <T variant="small" style={{ marginBottom: space.sm }}>{outbox.items.length} {outbox.items.length === 1 ? 'change' : 'changes'} saved offline{outbox.items.some((i) => i.label) ? `: ${[...new Set(outbox.items.map((i) => i.label ?? 'New activity'))].join(', ')}` : ''}.</T>
            {outbox.items.filter((i) => i.rejection).map((i) => (
              <Notice key={i.localId} tone="danger" title={`Could not be recorded: ${i.label ?? String(i.body?.typeKey ?? "an activity")}`}>
                <View>
                  <T variant="small" color={colors.text}>{i.rejection}</T>
                  <Button label="Discard" variant="ghost" small onPress={() => void outbox.remove(i.localId)} style={{ alignSelf: 'flex-start' }} />
                </View>
              </Notice>
            ))}
            <Button label="Send now" variant="secondary" small loading={outbox.flushing} onPress={() => void outbox.flush()} style={{ alignSelf: 'flex-start' }} />
          </Card>
        </Section>
      ) : null}

      <Section title="Account">
        <Card>
          {changing ? (
            <>
              {changePassword.error ? <Notice tone="danger">{errorMessage(changePassword.error)}</Notice> : null}
              <Field label="Current password" value={current} onChangeText={setCurrent} secureTextEntry autoComplete="current-password" />
              <Field label="New password" value={next} onChangeText={setNext} secureTextEntry autoComplete="new-password" hint="At least 10 characters. Other devices are signed out." />
              <Row>
                <Button label="Cancel" variant="ghost" onPress={() => setChanging(false)} style={{ flex: 1 }} />
                <Button label="Change" loading={changePassword.isPending} disabled={!current || next.length < 10} onPress={() => changePassword.mutate({ currentPassword: current, newPassword: next }, { onSuccess: () => void signOut() })} style={{ flex: 1 }} />
              </Row>
            </>
          ) : (
            <>
              <ListItem icon="lock" title="Change password" onPress={() => setChanging(true)} />
              <ListItem icon="close" title="Sign out" onPress={() => void signOut()} />
            </>
          )}
        </Card>

        <Card style={{ marginTop: space.md }} accent={deleting ? colors.danger : undefined}>
          {deleting ? (
            <>
              <T variant="heading" color={colors.danger}>Delete account</T>
              <T variant="small" style={{ marginVertical: space.sm }}>This permanently deletes your account, your character and every activity, result and record attached to it. It cannot be undone. Export your data first if you want a copy.</T>
              {deleteError ? <Notice tone="danger">{deleteError}</Notice> : null}
              <Field label="Confirm with your password" value={password} onChangeText={setPassword} secureTextEntry autoComplete="current-password" />
              <Row>
                <Button label="Cancel" variant="ghost" onPress={() => { setDeleting(false); setPassword(''); }} style={{ flex: 1 }} />
                <Button label="Delete everything" variant="danger" disabled={!password} onPress={() => void deleteAccount()} style={{ flex: 1 }} />
              </Row>
            </>
          ) : (
            <ListItem icon="trash" title="Delete account" destructive onPress={() => setDeleting(true)} />
          )}
        </Card>
      </Section>

      <T variant="tiny" center style={{ marginTop: space.xl }}>Ascensis · rules v{ENGINE_VERSION}</T>
      <T variant="tiny" center>{API_URL}</T>
    </Screen>
  );
}
