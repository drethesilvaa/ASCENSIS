import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { useApiMutation, useNotificationPrefs } from '@/api/hooks';
import { Async, Button, Card, ListItem, Notice, Row, Screen, Section, T, Toggle } from '@/components/ui';
import { registerForPush, type PushState } from '@/services/push';
import { colors, space } from '@/theme';
import { copy } from '@/edition';

const CATEGORY: Record<string, { label: string; description: string }> = {
  quest: { label: 'Quests', description: 'A quest is complete and ready to claim.' },
  reminder: { label: 'Reminders', description: `At most one in the evening: XP waiting to be claimed, a ${copy.questsTab.toLowerCase().replace(/s$/, '')} nearly done, or your puzzle streak. Plus a short recap on Monday mornings.` },
  challenge: { label: 'Challenges', description: 'Invitations and completed challenges.' },
  social: { label: 'Friends and guild mates', description: 'Friend requests, workout tags, kudos, guild join requests and group sessions.' },
  guild: { label: 'Guild news', description: 'Guild goals, weekly results, leagues and duels.' },
  cheer: { label: 'Cheers', description: 'A guild mate cheering you on. At most one per guild each week.' },
  rivalry: { label: 'Rivalries', description: 'A challenge from a rival, when they pull ahead, and results.' },
  achievement: { label: 'Achievements', description: 'An achievement was unlocked.' },
  milestone: { label: 'Milestones', description: copy.milestoneNotice },
  organisation: { label: 'Organisations', description: 'Invitations to join a club, team or organisation.' },
  staff: { label: 'Staff tasks', description: 'Coaches to verify, review requests, coach results, user reports and newly flagged results. Only staff see this.' },
};

export default function NotificationSettings() {
  const prefs = useNotificationPrefs();
  const savePrefs = useApiMutation<{ category: string; inApp: boolean; push: boolean }>((p) => ({ path: '/notifications/preferences', method: 'PUT', body: { preferences: [p] } }));
  const [push, setPush] = useState<PushState | null>(null);
  const [pushBusy, setPushBusy] = useState(false);

  const enablePush = async () => {
    setPushBusy(true);
    setPush(await registerForPush());
    setPushBusy(false);
  };

  return (
    <Screen title="Notification settings" back right={<Button label="Inbox" variant="ghost" small onPress={() => router.push('/notifications')} />}>
      <Section title="Stay informed" style={{ marginTop: 0 }}>
        <Card>
          <T variant="small" style={{ marginBottom: space.sm }}>Ascensis tells you when something has happened, and sends a gentle reminder when there is something to gain today. Never about a day you missed, and never to train on a rest day.</T>
          <T variant="tiny" style={{ marginBottom: space.sm }}>Nothing reaches your lock screen between 22:00 and 08:00. What happens overnight waits in the inbox and arrives in the morning.</T>
          {push?.status === 'registered' ? <Notice tone="success">This device will receive push notifications.</Notice> : push?.status === 'denied' ? <Notice tone="warning">Notifications are turned off for Ascensis in your device settings.</Notice> : push?.status === 'unavailable' ? <Notice tone="warning">{push.reason}</Notice> : null}
          {push?.status !== 'registered' ? <Button label="Turn on push for this device" variant="secondary" small loading={pushBusy} onPress={() => void enablePush()} style={{ alignSelf: 'flex-start' }} /> : null}
        </Card>
      </Section>

      <Section title="What you receive">
        <Card>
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

      <ListItem icon="bell" title="Open notification inbox" detail="See your recent updates" onPress={() => router.push('/notifications')} />
    </Screen>
  );
}
