import { router, type Href } from 'expo-router';
import { useEffect } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useApiMutation, useNotifications } from '@/api/hooks';
import type { NotificationItem } from '@/api/types';
import { Async, Button, Card, EmptyState, Icon, Row, Screen, T, type IconName } from '@/components/ui';
import { relativeTime } from '@/lib/format';
import { colors, space } from '@/theme';

const ICON: Record<string, IconName> = { quest: 'scroll', challenge: 'flag', guild: 'banner', organisation: 'banner', rivalry: 'swords', achievement: 'trophy', milestone: 'crest' };

/** Where a notification leads. Unknown targets simply stay in the inbox. */
function target(n: NotificationItem): Href | null {
  const d = n.data ?? {};
  switch (d.screen) {
    case 'quests': return '/quests';
    case 'power': return '/power';
    case 'evolution': return '/evolution';
    case 'achievements': return '/achievements';
    case 'friends': return '/friends';
    case 'rivalry': return typeof d.rivalryId === 'string' ? `/rivalries/${d.rivalryId}` : '/rivalries';
    case 'challenge': return typeof d.challengeId === 'string' ? `/challenges/${d.challengeId}` : '/challenges';
    case 'organisation-invitations': return '/organisation-invitations';
    case 'guild': return typeof d.guildId === 'string' ? `/guilds/${d.guildId}` : '/guilds';
    default: return null;
  }
}

export default function NotificationsInbox() {
  const notifications = useNotifications();
  const readAll = useApiMutation<void>(() => ({ path: '/notifications/read-all', method: 'POST' }));
  const read = useApiMutation<string>((id) => ({ path: `/notifications/${id}/read`, method: 'POST' }));
  const unread = notifications.data?.unread ?? 0;

  // Opening the inbox is reading it — but only after a moment, so new items are visibly new.
  useEffect(() => {
    if (unread === 0) return;
    const timer = setTimeout(() => readAll.mutate(), 2500);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [unread]);

  return (
    <Screen title="Notifications" back refreshing={notifications.isRefetching} onRefresh={() => void notifications.refetch()} right={<Button label="Settings" variant="ghost" small onPress={() => router.push('/settings/notifications')} />}>
      <Async query={notifications}>
        {({ items }) =>
          items.length === 0 ? (
            <EmptyState icon="bell" title="Nothing new" body="Quest completions, challenge invitations, rivalry results and milestones appear here. Ascensis only notifies you about things that happened — never to nag." />
          ) : (
            <Card style={{ paddingVertical: space.xs }}>
              {items.map((n, i) => {
                const href = target(n);
                return (
                  <Pressable
                    key={n.id}
                    accessibilityRole="button"
                    accessibilityLabel={`${n.title}. ${n.body}`}
                    onPress={() => {
                      if (!n.readAt) read.mutate(n.id);
                      if (href) router.push(href);
                    }}
                    style={[styles.item, i > 0 ? { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line } : null]}>
                    <Icon name={ICON[n.category] ?? 'bell'} size={20} color={n.readAt ? colors.textFaint : colors.gold} />
                    <View style={{ flex: 1 }}>
                      <Row style={{ justifyContent: 'space-between' }}>
                        <T variant="bodyStrong" color={n.readAt ? colors.textMuted : colors.text} style={{ flex: 1 }} numberOfLines={1}>{n.title}</T>
                        <T variant="tiny">{relativeTime(n.createdAt)}</T>
                      </Row>
                      <T variant="small">{n.body}</T>
                    </View>
                    {!n.readAt ? <View style={styles.dot} /> : null}
                  </Pressable>
                );
              })}
            </Card>
          )
        }
      </Async>
    </Screen>
  );
}

const styles = StyleSheet.create({
  item: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md, paddingVertical: space.md },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.gold, marginTop: 6 },
});
