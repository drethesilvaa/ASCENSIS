import { XP_RULES } from '@ascensis/engine';
import { router } from 'expo-router';
import { useEffect, useId } from 'react';
import { Pressable } from 'react-native';
import { useAssessmentCatalog, useDaily, useMe, useOverview } from '@/api/hooks';
import { Button, Card, Icon, Row, T } from '@/components/ui';
import { BASELINE_UNTIL, baselineHref, trackPromptTap, usePromptSeen, useStandardizedCore } from '@/lib/assessmentLinks';
import { canResume, cardHidden, daysSince, dismissCard, totals } from '@/lib/baselineProgress';
import { useT } from '@/lib/i18n';
import { useBaseline } from '@/stores/baseline';
import { colors, space } from '@/theme';

/**
 * The first-week pushes toward the 10-minute baseline (R5): a Home card for
 * the first 14 days, and one line under the first session recap.
 */

/** Days after setup during which Home offers the baseline. */
const OFFER_DAYS = 14;

/** Loads this account's saved baseline state and returns it with the athlete's account age in days. */
function useBaselineState() {
  const me = useMe().data;
  const load = useBaseline((s) => s.load);
  const state = useBaseline();
  useEffect(() => { if (me?.id) load(me.id); }, [me?.id, load]);
  const ready = !!me && state.userId === me.id;
  const age = daysSince(me?.profile.onboardedAt ?? null, new Date());
  return { ready, age, state };
}

/**
 * Home: "Find your baseline" (or "Resume your baseline"). Shown while fewer
 * than 3 core attributes have standardized evidence, in the first 14 days or
 * while a started baseline is open, unless dismissed, and never on a day a
 * session was logged, so it does not compete with that session's recap.
 */
export function BaselineCard() {
  const { t } = useT();
  const { ready, age, state } = useBaselineState();
  const standardized = useStandardizedCore();
  const overview = useOverview().data;
  const daily = useDaily().data;
  // Same flag as the baseline screen: only the first baseline day pays all six tests (older APIs omit it).
  const xpOpen = useAssessmentCatalog().data?.baselineXpOpen ?? true;
  const now = new Date();
  const resumable = canResume(state.progress) ? state.progress : null;
  const trainedToday = (daily?.days.find((d) => d.date === overview?.today)?.sessions ?? 0) > 0;
  const show = ready && standardized !== null && standardized < BASELINE_UNTIL && !trainedToday && !cardHidden(state.card, now)
    && (!!resumable || (age !== null && age <= OFFER_DAYS));
  usePromptSeen('home_card', null, show);
  if (!show) return null;

  const open = () => { trackPromptTap('home_card', 'baseline'); router.push(baselineHref('home_card')); };
  const dismiss = () => state.setCard(dismissCard(state.card, new Date()));
  // One line, like Home's next-goal row: the same weight as what sits around it.
  return (
    <Card accent={colors.gold} style={{ marginTop: space.sm, paddingVertical: 10 }}>
      <Row gap={space.sm}>
        <Icon name="ruler" size={18} color={colors.gold} />
        <Pressable accessibilityRole="button" onPress={open} style={{ flex: 1 }}>
          <T variant="bodyStrong" numberOfLines={1}>{resumable ? t('a.base.cardResume') : t('a.base.cardTitle')}</T>
          <T variant="tiny" numberOfLines={1}>
            {resumable ? t('a.base.cardResumeShort', { done: totals(resumable).done, count: resumable.battery.length }) : xpOpen ? t('a.base.cardShortXp', { xp: XP_RULES.assessment.xp * XP_RULES.assessment.baselineMaxPerDay }) : t('a.base.cardShort')}
          </T>
        </Pressable>
        <Button label={resumable ? t('a.base.resumeShort') : t('a.base.startShort')} small onPress={open} />
        <Pressable accessibilityRole="button" accessibilityLabel={t('a.base.notNow')} hitSlop={10} onPress={dismiss}>
          <Icon name="close" size={16} color={colors.textFaint} />
        </Pressable>
      </Row>
    </Card>
  );
}

/**
 * Under a new session's recap: "Unlock the rest of your profile: 10-minute
 * baseline". Once per account and device, in the first 14 days, while the
 * profile still lacks standardized results.
 */
export function BaselineNudge() {
  const { t } = useT();
  const { ready, age, state } = useBaselineState();
  const standardized = useStandardizedCore();
  const id = useId();
  const markLogNudge = useBaseline((s) => s.markLogNudge);
  const eligible = ready && standardized !== null && standardized < BASELINE_UNTIL && age !== null && age <= OFFER_DAYS;
  // Shown once: this nudge claims it, and stays up while on screen even though it is now marked as seen.
  const visible = eligible && (!state.logNudgeShown || state.nudgeOwner === id);
  useEffect(() => {
    if (eligible && !state.logNudgeShown) markLogNudge(id);
  }, [eligible, state.logNudgeShown, markLogNudge, id]);
  usePromptSeen('activity_nudge', null, visible);
  if (!visible) return null;
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => { trackPromptTap('activity_nudge', 'baseline'); router.push(baselineHref('activity_nudge')); }}
      style={({ pressed }) => [{ marginBottom: space.md, opacity: pressed ? 0.7 : 1 }]}
    >
      <Row gap={space.sm} style={{ justifyContent: 'center' }}>
        <Icon name="lock" size={16} color={colors.gold} />
        <T variant="small" color={colors.gold}>{t('a.base.logNudge')}</T>
        <Icon name="chevronRight" size={14} color={colors.gold} />
      </Row>
    </Pressable>
  );
}
