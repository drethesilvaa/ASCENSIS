import { router, type Href } from 'expo-router';
import { useEffect } from 'react';
import Animated from 'react-native-reanimated';
import { Pressable, StyleSheet, View } from 'react-native';
import { useActivityTags, useApiMutation, useMe, useNotifications, useOverview, useReviewDecision, useReviewQueue } from '@/api/hooks';
import { useCoachVerificationQueue } from '@/api/community';
import { errorMessage } from '@/api/client';
import { type StaffKind, useRejectCoach, useReportDecision, useStaffReports } from '@/api/staff';
import { confirmReject, SnoozeButton } from '@/components/staff/actions';
import type { NotificationItem } from '@/api/types';
import { Async, Button, Card, EmptyState, Icon, type IconName, motion, Row, Screen, T } from '@/components/ui';
import { relativeTime } from '@/lib/format';
import { notificationTarget } from '@/lib/notificationTarget';
import { useT, trMaybe } from '@/lib/i18n';
import { colors, space } from '@/theme';
import { POTENTIAL_CONFIG } from '@ascensis/engine';
import { testHref, trackPromptTap, useNextUnlock, usePromptSeen } from '@/lib/assessmentLinks';

const ICON: Record<string, IconName> = { quest: 'scroll', reminder: 'bell', challenge: 'flag', social: 'heart', cheer: 'heart', guild: 'banner', organisation: 'banner', rivalry: 'swords', achievement: 'trophy', milestone: 'crest', staff: 'warning' };

/** Where a notification leads. Unknown targets simply stay in the inbox. */
const target = (n: NotificationItem): Href | null => notificationTarget(n.data);

/**
 * Ongoing states rather than events: a rekindling XP bonus and a suggested reassessment.
 * They stay pinned above the inbox for as long as they apply.
 */
function RightNow() {
  const { t } = useT();
  const overview = useOverview();
  const tags = useActivityTags();
  const o = overview.data;
  const waiting = tags.data?.items.length ?? 0;
  const rekindle = o?.rediscovery[0];
  const prompt = o?.reassessments.find((r) => r.priority <= 2);
  // Until enough is measured for a potential band, the inbox keeps one way into the next test.
  const next = useNextUnlock();
  const assessed = o?.attributes.filter((a) => a.layer === 'core' && a.current !== null).length ?? 0;
  const unlock = o && next && assessed < POTENTIAL_CONFIG.minAssessedForBand ? next : null;
  usePromptSeen('notification', unlock?.attributeKey, !!unlock);
  if (!rekindle && !prompt && !unlock && waiting === 0) return null;
  return (
    <View style={{ marginBottom: space.lg }}>
      {waiting > 0 ? (
        <Card accent={colors.gold} onPress={() => router.push('/activity-tags')} style={{ marginBottom: space.md }}>
          <Row>
            <Icon name="users" color={colors.gold} />
            <View style={{ flex: 1 }}>
              <T variant="heading">{waiting === 1 ? 'A tagged workout' : `${waiting} tagged workouts`}</T>
              <T variant="small">{waiting === 1 ? 'A friend trained with you. Add it to your log?' : 'Friends trained with you. Add them to your log?'}</T>
            </View>
            <Icon name="chevronRight" size={16} color={colors.textFaint} />
          </Row>
        </Card>
      ) : null}
      {rekindle ? (
        <Card accent={colors.warning} style={{ marginBottom: space.md }}>
          <Row><Icon name="ember" color={colors.warning} /><View style={{ flex: 1 }}><T variant="heading" color={colors.warning}>{t('a.dash.rekindling')}</T><T variant="small">{t('a.dash.rekindlingBody', { pct: Math.round((rekindle.xpMultiplier - 1) * 100), until: rekindle.endsAt ?? '' })}</T></View></Row>
        </Card>
      ) : null}
      {unlock ? (
        <Card
          accent={colors.lume}
          label={t('a.unlock.profileTitle')}
          onPress={() => { trackPromptTap('notification', 'test', unlock.attributeKey); router.push(testHref(unlock.typeKey, 'notification')); }}
          style={{ marginBottom: prompt ? space.md : 0 }}
        >
          <Row><Icon name="lock" color={colors.lume} /><View style={{ flex: 1 }}><T variant="heading">{t('a.unlock.profileTitle')}</T><T variant="small">{t('a.unlock.profileBody', { count: unlock.untested, min: unlock.minutes })}</T></View><Icon name="chevronRight" size={16} color={colors.textFaint} /></Row>
        </Card>
      ) : null}
      {prompt ? (
        <Card onPress={() => router.push(`/attributes/${prompt.attributeKey}`)}>
          <Row><Icon name="refresh" color={colors.warning} /><View style={{ flex: 1 }}><T variant="heading">{t('a.dash.reassess')}</T><T variant="small">{prompt.message}</T></View><Icon name="chevronRight" size={16} color={colors.textFaint} /></Row>
        </Card>
      ) : null}
    </View>
  );
}

/** The staff item a notification is about ("coach:<id>"), when staff can act on it from here. */
function staffItem(n: NotificationItem): { kind: StaffKind; itemId: string } | null {
  const raw = n.category === 'staff' ? n.data?.staffItem : null;
  if (typeof raw !== 'string') return null;
  const [kind, itemId] = raw.split(':');
  return (kind === 'coach' || kind === 'review' || kind === 'report') && itemId ? { kind, itemId } : null;
}

/**
 * Snooze and Reject (Dismiss for a report) under a staff notification, shown
 * only while the item still waits in its queue. Approving stays on the queue
 * screen, where the proof is.
 */
function useStaffActions(enabled: boolean) {
  const coaches = useCoachVerificationQueue(enabled);
  const reviews = useReviewQueue(enabled);
  const reports = useStaffReports('open', enabled);
  const rejectCoach = useRejectCoach();
  const decideReview = useReviewDecision();
  const decideReport = useReportDecision();
  const open = new Set<string>([
    ...(coaches.data ?? []).map((r) => `coach:${r.id}`),
    ...(reviews.data ?? []).map((r) => `review:${r.id}`),
    ...(reports.data ?? []).map((r) => `report:${r.id}`),
  ]);
  const error = rejectCoach.error ?? decideReview.error ?? decideReport.error;
  const reject = ({ kind, itemId }: { kind: StaffKind; itemId: string }) => {
    if (kind === 'coach') confirmReject('Reject this coach?', 'The coach and the athlete are told it could not be verified. The coach can invite again.', (note) => rejectCoach.mutate({ id: itemId, note }));
    else if (kind === 'review') confirmReject('Reject this result?', 'It stays on the athlete’s record but does not count.', (note) => decideReview.mutate({ id: itemId, status: 'rejected', note }));
    else confirmReject('Dismiss this report?', 'Use this when nothing breaks the rules.', (note) => decideReport.mutate({ id: itemId, status: 'dismissed', note }));
  };
  const busy = (itemId: string) => (rejectCoach.isPending && rejectCoach.variables?.id === itemId) || (decideReview.isPending && decideReview.variables?.id === itemId) || (decideReport.isPending && decideReport.variables?.id === itemId);
  return { isOpen: (item: { kind: StaffKind; itemId: string }) => open.has(`${item.kind}:${item.itemId}`), reject, busy, error };
}

export default function NotificationsInbox() {
  const notifications = useNotifications();
  const readAll = useApiMutation<void>(() => ({ path: '/notifications/read-all', method: 'POST' }));
  const read = useApiMutation<string>((id) => ({ path: `/notifications/${id}/read`, method: 'POST' }));
  const unread = notifications.data?.unread ?? 0;
  const me = useMe();
  const staff = useStaffActions(me.data?.role === 'ADMIN');

  // Opening the inbox is reading it, but only after a moment, so new items are visibly new.
  useEffect(() => {
    if (unread === 0) return;
    const timer = setTimeout(() => readAll.mutate(), 2500);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [unread]);

  return (
    <Screen title="Notifications" back refreshing={notifications.isRefetching} onRefresh={() => void notifications.refetch()} right={<Button label="Settings" variant="ghost" small onPress={() => router.push('/settings/notifications')} />}>
      <RightNow />
      {staff.error ? <View style={{ marginBottom: space.md }}><T variant="small" color={colors.danger}>{errorMessage(staff.error)}</T></View> : null}
      <Async query={notifications}>
        {({ items }) =>
          items.length === 0 ? (
            <EmptyState icon="bell" title="Nothing new" body="Quest completions, challenge invitations, rivalry results and milestones appear here. Ascensis only notifies you about things that happened, never to nag." />
          ) : (
            <Card style={{ paddingVertical: space.xs }}>
              {items.map((n, i) => {
                const href = target(n);
                const item = staffItem(n);
                const act = item && staff.isOpen(item) ? item : null;
                return (
                  <Pressable
                    key={n.id}
                    accessibilityRole="button"
                    accessibilityLabel={trMaybe(`${n.title}. ${n.body}`)}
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
                      {act ? (
                        <Row style={{ marginTop: space.sm }} gap={space.sm}>
                          <Button label={act.kind === 'report' ? 'Dismiss' : 'Reject'} variant="danger" small loading={staff.busy(act.itemId)} onPress={() => staff.reject(act)} style={{ flex: 1 }} />
                          <SnoozeButton kind={act.kind} itemId={act.itemId} style={{ flex: 1 }} />
                        </Row>
                      ) : null}
                    </View>
                    {!n.readAt ? <Animated.View exiting={motion.exit} style={styles.dot} /> : null}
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
