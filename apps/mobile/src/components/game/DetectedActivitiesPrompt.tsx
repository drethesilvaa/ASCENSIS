import { getActivityType } from '@ascensis/engine';
import { router, usePathname } from 'expo-router';
import { useState } from 'react';
import { Modal, Platform, StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { errorMessage } from '@/api/client';
import { useConfirmAllDetected, useConfirmDetected, useDetectedActivities } from '@/api/hooks';
import { activityIcon, Button, Icon, motion, Row, T, useLinger } from '@/components/ui';
import { useT } from '@/lib/i18n';
import { formatDate, formatDuration } from '@/lib/format';
import { formatDistance, useUnits } from '@/lib/units';
import { healthProvider } from '@/services/health/provider';
import { useTutorial } from '@/stores/tutorial';
import { colors, radius, space } from '@/theme';

/** Cards already announced in this app session: "Later" means later, not on the next foreground. */
const announced = new Set<string>();

/** The review screen marks what it showed, so leaving it does not announce the same cards again. */
export function markDetectedSeen(ids: readonly string[]): void {
  for (const id of ids) announced.add(id);
}
const SHOWN_ROWS = 3;

/**
 * "We found 2 new activities", like Strava: after a health sync holds new watch
 * sessions for review (see DetectedActivitiesService on the server), this sheet
 * offers to review them, add them all as they came, or leave them for later.
 * Mounted once inside the signed-in app; the sync refreshes the query it reads.
 */
export function DetectedActivitiesPrompt() {
  const { t, tr } = useT();
  const units = useUnits();
  const pathname = usePathname();
  const tutorialDone = useTutorial((s) => s.settled && !s.open);
  const list = useDetectedActivities(Platform.OS !== 'web' && !!healthProvider.key);
  const addAll = useConfirmAllDetected();
  const addOne = useConfirmDetected();
  const adding = addAll.isPending || addOne.isPending;
  // Bumped when the athlete answers, so the render below re-reads `announced`.
  const [, setAnswered] = useState(0);
  const items = list.data?.items ?? [];
  const onReviewScreen = pathname === '/activities/detected';
  const visible = tutorialDone && !onReviewScreen && items.some((i) => !announced.has(i.id));
  const mounted = useLinger(visible);
  if (!mounted) return null;

  const close = () => {
    markDetectedSeen(items.map((i) => i.id));
    setAnswered((n) => n + 1);
  };
  const review = (problem?: string) => {
    close();
    router.push(problem ? { pathname: '/activities/detected', params: { problem } } : '/activities/detected');
  };
  // Whatever was not added is said on the review screen, where it can be fixed. Not in a dialog:
  // iOS can drop a second modal presented while this one is still closing.
  const failed = (message: string) => {
    void list.refetch();
    review(message);
  };
  const add = () => {
    const only = items.length === 1 ? items[0] : undefined;
    if (only) {
      addOne.mutate({ id: only.id }, {
        onSuccess: (res) => { close(); if (res.activityId) router.push(`/activities/${res.activityId}`); },
        onError: (e) => failed(errorMessage(e)),
      });
    } else {
      addAll.mutate(undefined, {
        onSuccess: (res) => (res.skipped > 0 ? failed(t('a.detected.skipped')) : close()),
        onError: (e) => failed(errorMessage(e)),
      });
    }
  };

  return (
    <Modal transparent animationType="fade" visible={visible} onRequestClose={close} statusBarTranslucent>
      <View style={styles.overlay}>
        <Animated.View entering={motion.pop} style={styles.sheet}>
          <Icon name="sparkle" color={colors.gold} size={28} />
          <T variant="title" style={{ marginTop: space.sm }}>{items.length === 1 ? t('a.detected.promptOne') : t('a.detected.promptMany', { count: items.length })}</T>
          <T variant="small" style={{ marginTop: space.xs }}>{t('a.detected.promptBody')}</T>

          <View style={{ marginTop: space.md }}>
            {items.slice(0, SHOWN_ROWS).map((i) => {
              const type = getActivityType(i.typeKey);
              const name = i.title ?? (type ? tr(type.name) : i.typeKey);
              const facts = [formatDate(i.startedAt, false), formatDuration(i.durationSec), i.distanceKm ? formatDistance(i.distanceKm, units.distance) : null].filter(Boolean).join(' · ');
              return (
                <Row key={i.id} style={{ paddingVertical: space.sm }}>
                  <Icon name={activityIcon(i.typeKey)} size={20} color={colors.textMuted} />
                  <View style={{ flex: 1 }}>
                    <T variant="bodyStrong" numberOfLines={1}>{name}</T>
                    <T variant="tiny" numberOfLines={1}>{[facts, i.sourceApp].filter(Boolean).join(' · ')}</T>
                  </View>
                </Row>
              );
            })}
            {items.length > SHOWN_ROWS ? <T variant="tiny">+{items.length - SHOWN_ROWS}</T> : null}
          </View>

          <Button label={t('a.detected.review')} disabled={adding} onPress={() => review()} style={{ marginTop: space.lg }} />
          <Button
            label={items.length === 1 ? t('a.detected.addIt') : t('a.detected.addAll')}
            variant="secondary"
            loading={adding}
            onPress={add}
            style={{ marginTop: space.sm }}
          />
          <Button label={t('a.detected.later')} variant="ghost" disabled={adding} onPress={close} style={{ marginTop: space.xs }} />
        </Animated.View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'center', padding: space.lg },
  sheet: { backgroundColor: colors.surface, borderRadius: radius.lg, padding: space.xl, borderWidth: 1, borderColor: colors.line },
});
