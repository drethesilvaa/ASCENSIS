import { WELLBEING_RESOURCE } from '@ascensis/engine';
import { router } from 'expo-router';
import { useEffect } from 'react';
import { Alert, Linking, Platform, View } from 'react-native';
import {
  forgetCycleQueries,
  useCycleCheckIn,
  useCycleSettings,
  useCycleSummary,
  useDismissCycleGap,
  type CycleSettings,
  type CycleSummary,
  type SettingsChange,
} from '@/api/cycle';
import { errorMessage } from '@/api/client';
import { Appear, Button, Card, Icon, Notice, Row, T } from '@/components/ui';
import { useT } from '@/lib/i18n';
import { cancelCycleReminders, syncCycleReminders } from '@/services/cycleReminders';
import { colors, space } from '@/theme';

/** On, with a consent that still holds: the data routes will answer. */
export const cycleUsable = (s: CycleSettings | undefined): boolean => !!s?.enabled && (s.consent.status === 'current' || s.consent.status === 'notice');

/** Keep the local reminder in step with the settings and the estimate. */
export function useCycleReminderSync(settings: CycleSettings | undefined, summary: CycleSummary | undefined) {
  const enabled = cycleUsable(settings);
  const remindersOn = settings?.remindersOn ?? false;
  const windowStart = summary?.estimate?.windowStart ?? null;
  const context = summary?.context ?? settings?.context;
  useEffect(() => {
    if (!settings) return;
    void syncCycleReminders({ enabled, remindersOn: remindersOn && context === 'none', summary });
    // Only these values decide the reminder.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, remindersOn, windowStart, context, !!settings, !!summary]);
}

/**
 * "Turn off and keep my history" / "Turn off and delete everything": as easy as
 * turning it on. Either way the local reminder is cancelled and the cycle data
 * leaves memory.
 */
export function confirmTurnOff(t: ReturnType<typeof useT>['t'], update: (change: SettingsChange, after: () => void) => void) {
  const done = () => {
    void cancelCycleReminders();
    forgetCycleQueries();
  };
  if (Platform.OS === 'web') {
    // Web has no three-button alert: keep is the safe default, deleting has its own button on the cycle screen.
    if (globalThis.confirm?.(`${t('c.off.title')}\n\n${t('c.off.body')}\n\n${t('c.off.keep')}?`)) update({ enabled: false, keepData: true }, done);
    return;
  }
  Alert.alert(t('c.off.title'), t('c.off.body'), [
    { text: t('c.off.keep'), onPress: () => update({ enabled: false, keepData: true }, done) },
    { text: t('c.off.delete'), style: 'destructive', onPress: () => update({ enabled: false, keepData: false }, done) },
    { text: t('c.cancel'), style: 'cancel' },
  ]);
}

/** "How are you feeling today?" on a symptom day. Ignoring it is the same as "Rest today". */
export function CheckInCard({ summary }: { summary: CycleSummary }) {
  const checkIn = useCycleCheckIn();
  const { t } = useT();
  if (!summary.checkIn.ask) return null;
  const choice = summary.checkIn.choice;
  return (
    <Appear>
      <Card accent={colors.lume} style={{ marginTop: space.md }} label={t('c.checkin.title')}>
        <Row align="flex-start">
          <Icon name="leaf" color={colors.lume} />
          <View style={{ flex: 1 }}>
            <T variant="heading">{t('c.checkin.title')}</T>
            {choice === 'gentle' ? (
              <T variant="small" style={{ marginTop: space.xs }}>{t('c.checkin.gentleDone')}</T>
            ) : choice === 'rest' ? (
              <T variant="small" style={{ marginTop: space.xs }}>{t('c.checkin.restDone')}</T>
            ) : (
              <T variant="small" style={{ marginTop: space.xs }}>{t('c.checkin.body')}</T>
            )}
            {checkIn.error ? <Notice tone="danger">{errorMessage(checkIn.error)}</Notice> : null}
            <Row gap={space.sm} style={{ marginTop: space.sm, flexWrap: 'wrap' }}>
              {choice !== 'gentle' ? <Button label={t('c.checkin.gentle')} variant="secondary" small onPress={() => checkIn.mutate('gentle')} loading={checkIn.isPending && checkIn.variables === 'gentle'} /> : null}
              {choice !== 'rest' ? <Button label={t('c.checkin.rest')} variant="secondary" small onPress={() => checkIn.mutate('rest')} loading={checkIn.isPending && checkIn.variables === 'rest'} /> : null}
              <Button label={t('c.checkin.none')} variant="ghost" small onPress={() => checkIn.mutate('none')} loading={checkIn.isPending && checkIn.variables === 'none'} />
            </Row>
          </View>
        </Row>
      </Card>
    </Appear>
  );
}

/** The private cycle-gap note (phase 6). Never a warning colour; dismissed once per gap. */
export function GapNoteCard({ summary }: { summary: CycleSummary }) {
  const dismiss = useDismissCycleGap();
  const { t } = useT();
  const note = summary.gapNote;
  if (!note) return null;
  return (
    <Appear>
      <Card accent={colors.lume} style={{ marginTop: space.md }} label={t('c.gap.title')}>
        <Row align="flex-start">
          <Icon name="heart" color={colors.lume} />
          <View style={{ flex: 1 }}>
            <T variant="heading">{t('c.gap.title')}</T>
            <T variant="small" style={{ marginTop: space.xs }}>{note.audience === 'under18' ? t('c.gap.under18') : t('c.gap.adult')}</T>
            <T variant="small" style={{ marginTop: space.xs }}>{t('c.gap.fuel')}</T>
            <Row gap={space.sm} style={{ marginTop: space.sm, flexWrap: 'wrap' }}>
              <Button label={WELLBEING_RESOURCE.label} variant="secondary" small icon="link" onPress={() => void Linking.openURL(WELLBEING_RESOURCE.url)} />
              <Button label={t('c.gap.dismiss')} variant="ghost" small onPress={() => dismiss.mutate()} loading={dismiss.isPending} />
            </Row>
          </View>
        </Row>
      </Card>
    </Appear>
  );
}

/**
 * The dashboard's cycle cards: the check-in on a symptom day and the gap note.
 * Nothing at all unless the athlete turned cycle tracking on.
 */
export function CycleTodayCard() {
  const settings = useCycleSettings();
  const usable = cycleUsable(settings.data);
  const summary = useCycleSummary(usable);
  useCycleReminderSync(settings.data, summary.data);
  if (!usable || !summary.data) return null;
  return (
    <>
      <CheckInCard summary={summary.data} />
      <GapNoteCard summary={summary.data} />
    </>
  );
}

/** Link from a card to the cycle screen. */
export const openCycle = () => router.push('/cycle');
