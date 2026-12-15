import { WELLBEING_RESOURCE } from '@ascensis/engine';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Linking, Platform, View } from 'react-native';
import {
  EARLIER_KEY,
  forgetCycleQueries,
  hideCheckInFor,
  useCheckInHidden,
  useCycleCheckIn,
  useCycleSettings,
  useCycleSummary,
  useDismissCycleGap,
  type CycleSettings,
  type CycleSummary,
  type SettingsChange,
} from '@/api/cycle';
import { errorMessage } from '@/api/client';
import { useMe } from '@/api/hooks';
import { getSecret, setSecret } from '@/api/storage';
import { Appear, Button, Card, Icon, IconButton, Notice, Row, T } from '@/components/ui';
import { useT } from '@/lib/i18n';
import { cancelCycleReminders, syncCycleReminders } from '@/services/cycleReminders';
import { colors, space } from '@/theme';
import { Blossom, cyclePalette as P } from './Blossom';
import { dialog } from '@/lib/dialog';

/** On, with a consent that still holds: the data routes will answer. */
export const cycleUsable = (s: CycleSettings | undefined): boolean => !!s?.enabled && (s.consent.status === 'current' || s.consent.status === 'notice');

type Sex = 'male' | 'female' | 'unspecified';

/**
 * Cycle tracking is offered to every profile except one set to male: no invite,
 * no Home card, no + shortcut, no Settings entry. Unknown (still loading) counts
 * as not offered so nothing flashes in and out.
 */
export const cycleOffered = (sex: Sex | undefined): boolean => sex !== undefined && sex !== 'male';

/**
 * True when the cycle screens must not open: a male profile that never turned the
 * feature on (a stray link, an old shortcut). The API refuses to turn it on too.
 * A male profile that already has it on can still open it, to turn it off or delete it.
 */
export function useCycleBlocked(): boolean {
  const sex = useMe().data?.profile.sex;
  const settings = useCycleSettings().data;
  return sex === 'male' && !!settings && !settings.enabled;
}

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
  dialog.alert(t('c.off.title'), t('c.off.body'), [
    { text: t('c.off.keep'), onPress: () => update({ enabled: false, keepData: true }, done) },
    { text: t('c.off.delete'), style: 'destructive', onPress: () => update({ enabled: false, keepData: false }, done) },
    { text: t('c.cancel'), style: 'cancel' },
  ]);
}

/**
 * "How are you feeling today?" on a symptom day. Ignoring it is the same as "Rest today".
 * `rose` inside the cycle screens; Home keeps the neutral look so a glance at the phone says nothing.
 */
export function CheckInCard({ summary, tone = 'neutral' }: { summary: CycleSummary; tone?: 'neutral' | 'rose' }) {
  const checkIn = useCycleCheckIn();
  const { t } = useT();
  const hidden = useCheckInHidden(summary.today);
  if (!summary.checkIn.ask || hidden) return null;
  const choice = summary.checkIn.choice;
  const rose = tone === 'rose';
  const soft = rose ? { backgroundColor: P.roseSoft } : undefined;
  return (
    <Appear>
      <Card accent={rose ? P.rose : colors.lume} style={{ marginTop: rose ? 0 : space.md }} label={t('c.checkin.title')}>
        <Row align="flex-start">
          {rose ? <Blossom size={24} /> : <Icon name="leaf" color={colors.lume} />}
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
              {choice !== 'gentle' ? <Button label={t('c.checkin.gentle')} variant="secondary" small style={soft} onPress={() => checkIn.mutate('gentle')} loading={checkIn.isPending && checkIn.variables === 'gentle'} /> : null}
              {choice !== 'rest' ? <Button label={t('c.checkin.rest')} variant="secondary" small style={soft} onPress={() => checkIn.mutate('rest')} loading={checkIn.isPending && checkIn.variables === 'rest'} /> : null}
              <Button label={t('c.checkin.none')} variant="ghost" small onPress={() => checkIn.mutate('none')} loading={checkIn.isPending && checkIn.variables === 'none'} />
            </Row>
          </View>
          <IconButton name="close" label={t('c.dismiss')} onPress={() => hideCheckInFor(summary.today)} />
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
export function CycleTodayCard({ sex }: { sex?: Sex }) {
  const settings = useCycleSettings();
  const usable = cycleUsable(settings.data);
  const summary = useCycleSummary(usable);
  useCycleReminderSync(settings.data, summary.data);
  if (!cycleOffered(sex)) return null;
  if (settings.data && !settings.data.enabled) return <CycleInviteCard />;
  if (!usable || !summary.data) return null;
  return (
    <>
      <CheckInCard summary={summary.data} />
      <GapNoteCard summary={summary.data} />
    </>
  );
}

const INVITE_KEY = 'ascensis.cycle-invite-dismissed.v1';

/**
 * Discovery: a one-time, dismissible invitation on Home for athletes who have not
 * turned cycle tracking on. Only reached for profiles the feature is offered to
 * (see `cycleOffered`).
 * It names the feature only, never anything about the athlete.
 */
function CycleInviteCard() {
  const { t } = useT();
  const [dismissed, setDismissed] = useState<boolean | null>(null);
  useEffect(() => {
    void getSecret(INVITE_KEY).then((v) => setDismissed(!!v)).catch(() => setDismissed(true));
  }, []);
  if (dismissed !== false) return null;
  const close = () => {
    setDismissed(true);
    void setSecret(INVITE_KEY, new Date().toISOString()).catch(() => undefined);
  };
  return (
    <Appear>
      <Card accent={P.rose} style={{ marginTop: space.md, backgroundColor: P.blush }}>
        <Row align="flex-start">
          <Blossom size={24} />
          <View style={{ flex: 1 }}>
            <T variant="bodyStrong" color={P.title}>{t('c.invite.title')}</T>
            <T variant="small" style={{ marginTop: 2 }}>{t('c.invite.body')}</T>
            <Row gap={space.sm} style={{ marginTop: space.sm, flexWrap: 'wrap' }}>
              <Button label={t('c.invite.go')} small style={{ backgroundColor: P.rose }} onPress={() => { close(); router.push('/cycle/consent'); }} />
              <Button label={t('c.invite.later')} variant="ghost" small onPress={close} />
            </Row>
          </View>
        </Row>
      </Card>
    </Appear>
  );
}

/** Link from a card to the cycle screen. */
export const openCycle = () => router.push('/cycle');

/** A closed "add your periods" prompt returns after this long, if there are still too few periods. */
const EARLIER_RETURNS_AFTER_DAYS = 14;

/**
 * The "when was your last period?" prompt: close it with its X and it stays away for two weeks,
 * then comes back while the estimate still needs periods. Only the date it was closed is stored
 * on the device, never anything about the cycle. "Log a period" under the calendar always works.
 */
export function useEarlierPeriodsPrompt(): { hidden: boolean; dismiss: () => void } {
  // Hidden while loading so it does not flash and vanish.
  const [hidden, setHidden] = useState(true);
  useEffect(() => {
    void getSecret(EARLIER_KEY)
      .then((v) => setHidden(!!v && Date.now() - new Date(v).getTime() < EARLIER_RETURNS_AFTER_DAYS * 86_400_000))
      .catch(() => setHidden(false));
  }, []);
  return {
    hidden,
    dismiss: () => {
      setHidden(true);
      void setSecret(EARLIER_KEY, new Date().toISOString()).catch(() => undefined);
    },
  };
}
