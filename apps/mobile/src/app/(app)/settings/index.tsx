import { ENGINE_VERSION } from '@ascensis/engine';
import { router } from 'expo-router';
import { useState } from 'react';
import { Platform, Share, View } from 'react-native';
import { api, API_URL, errorMessage } from '@/api/client';
import { useApiMutation, useMe, useNotificationPrefs } from '@/api/hooks';
import { Async, Button, Card, Field, ListItem, Notice, Row, Screen, Section, T, Toggle } from '@/components/ui';
import { registerForPush, type PushState } from '@/services/push';
import { useAuth } from '@/stores/auth';
import { useOutbox } from '@/stores/outbox';
import { colors, space } from '@/theme';

const CATEGORY: Record<string, { label: string; description: string }> = {
  quest: { label: 'Quests', description: 'A quest is complete and ready to claim.' },
  challenge: { label: 'Challenges', description: 'Invitations and completed challenges.' },
  guild: { label: 'Guild and friends', description: 'New members and friend requests.' },
  rivalry: { label: 'Rivalries', description: 'A challenge from a rival, and results.' },
  achievement: { label: 'Achievements', description: 'An achievement was unlocked.' },
  milestone: { label: 'Milestones', description: 'Rank earned, evolution available.' },
};

export default function Settings() {
  const me = useMe();
  const prefs = useNotificationPrefs();
  const signOut = useAuth((s) => s.signOut);
  const outbox = useOutbox();
  const savePrefs = useApiMutation<{ category: string; inApp: boolean; push: boolean }>((p) => ({ path: '/notifications/preferences', method: 'PUT', body: { preferences: [p] } }));
  const saveProfile = useApiMutation<Record<string, unknown>>((body) => ({ path: '/me/profile', method: 'PATCH', body }));
  const changePassword = useApiMutation<{ currentPassword: string; newPassword: string }>((body) => ({ path: '/auth/change-password', method: 'POST', body }));

  const [push, setPush] = useState<PushState | null>(null);
  const [pushBusy, setPushBusy] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [password, setPassword] = useState('');
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [changing, setChanging] = useState(false);
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');

  const enablePush = async () => {
    setPushBusy(true);
    setPush(await registerForPush());
    setPushBusy(false);
  };

  const exportData = async () => {
    setExporting(true);
    setExportError(null);
    try {
      const data = await api<Record<string, unknown>>('/me/export');
      const json = JSON.stringify(data, null, 2);
      if (Platform.OS === 'web') {
        const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
        const a = document.createElement('a');
        a.href = url;
        a.download = 'ascensis-export.json';
        a.click();
        URL.revokeObjectURL(url);
      } else {
        await Share.share({ title: 'Ascensis data export', message: json });
      }
    } catch (e) {
      setExportError(errorMessage(e));
    }
    setExporting(false);
  };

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
          <ListItem icon="helm" title="Profile and disciplines" detail={me.data ? `${me.data.profile.displayName} · ${me.data.email}` : undefined} onPress={() => router.push('/profile')} />
          <ListItem icon="edit" title="Character appearance and title" onPress={() => router.push('/appearance')} />
          <ListItem icon="link" title="Health data" detail={Platform.OS === 'ios' ? 'Apple Health' : Platform.OS === 'android' ? 'Health Connect' : 'Apple Health and Health Connect'} onPress={() => router.push('/settings/integrations')} />
        </Card>
      </Section>

      <Section title="Privacy">
        <Card>
          <Async query={me}>
            {(m) => (
              <Toggle
                label="Appear on leaderboards and in search"
                description="When off, other athletes cannot find you or see you ranked. Friends and guild mates still can."
                value={m.profile.leaderboardVisible}
                onChange={(v) => saveProfile.mutate({ leaderboardVisible: v })}
              />
            )}
          </Async>
          <T variant="tiny">Other athletes only ever see your character: name, form, rank, level and — once it is well evidenced — overall power. Your body measurements, activities and health data are never shown to anyone.</T>
        </Card>
      </Section>

      <Section title="Notifications">
        <Card>
          <T variant="small" style={{ marginBottom: space.sm }}>Ascensis notifies you when something has happened — never to pull you back in, and never about a day you missed.</T>
          {push?.status === 'registered' ? <Notice tone="success">This device will receive push notifications.</Notice> : push?.status === 'denied' ? <Notice tone="warning">Notifications are turned off for Ascensis in your device settings.</Notice> : push?.status === 'unavailable' ? <Notice tone="warning">{push.reason}</Notice> : null}
          {push?.status !== 'registered' ? <Button label="Turn on push for this device" variant="secondary" small loading={pushBusy} onPress={() => void enablePush()} style={{ alignSelf: 'flex-start', marginBottom: space.sm }} /> : null}
          <Async query={prefs}>
            {({ preferences }) => (
              <>
                {preferences.map((p) => (
                  <View key={p.category} style={{ borderTopWidth: 1, borderTopColor: colors.line, paddingTop: space.sm, marginTop: space.sm }}>
                    <T variant="bodyStrong">{CATEGORY[p.category]?.label ?? p.category}</T>
                    <T variant="tiny">{CATEGORY[p.category]?.description}</T>
                    <Row>
                      <View style={{ flex: 1 }}><Toggle label="In the app" value={p.inApp} onChange={(v) => savePrefs.mutate({ ...p, inApp: v })} /></View>
                      <View style={{ flex: 1 }}><Toggle label="Push" value={p.push} onChange={(v) => savePrefs.mutate({ ...p, push: v })} /></View>
                    </Row>
                  </View>
                ))}
              </>
            )}
          </Async>
        </Card>
      </Section>

      {outbox.items.length > 0 ? (
        <Section title="Waiting to sync">
          <Card>
            <T variant="small" style={{ marginBottom: space.sm }}>{outbox.items.length} {outbox.items.length === 1 ? 'activity' : 'activities'} logged offline.</T>
            {outbox.items.filter((i) => i.rejection).map((i) => (
              <Notice key={i.localId} tone="danger" title={`Could not be recorded: ${String(i.body.typeKey)}`}>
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

      <Section title="Your data">
        <Card>
          {exportError ? <Notice tone="danger">{exportError}</Notice> : null}
          <T variant="small" style={{ marginBottom: space.md }}>Everything Ascensis holds about you — profile, activities, results, XP ledger and calculation history — as one JSON file.</T>
          <Button label="Export my data" variant="secondary" small loading={exporting} onPress={() => void exportData()} style={{ alignSelf: 'flex-start' }} />
        </Card>
      </Section>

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
