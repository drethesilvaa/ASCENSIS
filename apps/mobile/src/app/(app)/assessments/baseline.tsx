import { attributesForAssessment, baselineBattery, getAssessmentType, POTENTIAL_CONFIG, testLogistics, XP_RULES } from '@ascensis/engine';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { ApiError, errorMessage } from '@/api/client';
import { useApiMutation, useAssessmentCatalog, useMe, useOverview, usePlayer } from '@/api/hooks';
import { useTrainingPreferences } from '@/api/training';
import type { Overview } from '@/api/types';
import { AttributeRing } from '@/components/game';
import { AssessmentInput, useResultUnits, type ResultSource } from '@/components/game/AssessmentInput';
import { hasTestTimer, TestTimer } from '@/components/game/TestTimer';
import { Button, Card, Icon, Notice, Pill, Row, Screen, Section, T } from '@/components/ui';
import { ShareActivitySheet, shareDataFromBaseline, type ShareCardData } from '@/components/game/ShareCard';
import { rankName } from '@/lib/names';
import { canShareImages } from '@/services/shareImage';
import { surfaceOf } from '@/lib/assessmentLinks';
import {
  canResume, currentStep, isComplete, laterStep, recordStep, reopenOpenSteps, skipStep, startProgress, totals, type BaselineProgress, type StepResult,
} from '@/lib/baselineProgress';
import { relativeTime } from '@/lib/format';
import { useT } from '@/lib/i18n';
import { remindLocallyAt } from '@/services/push';
import { track } from '@/services/monitoring';
import { useBaseline } from '@/stores/baseline';
import { colors, space } from '@/theme';

/**
 * The 10-minute baseline (R2 in docs/ASSESSMENT_ENGAGEMENT_AUDIT.md): six
 * no-equipment tests in a row, one per screen, each posted as it is saved.
 * Progress lives on the device (stores/baseline.ts), so the flow can be left
 * and resumed; the summary shows what the tests filled in.
 */

const WEARABLE_FRESH_DAYS = 7;

type View3 = 'intro' | 'step' | 'summary';

export default function Baseline() {
  const { t } = useT();
  const from = surfaceOf(useLocalSearchParams<{ from?: string }>().from);
  const me = useMe();
  const userId = me.data?.id ?? null;
  const store = useBaseline();
  const load = useBaseline((s) => s.load);
  useEffect(() => { if (userId) load(userId); }, [userId, load]);
  const prefs = useTrainingPreferences();
  const overview = useOverview();
  const catalog = useAssessmentCatalog();
  const progress = userId && store.userId === userId ? store.progress : null;
  const [chosen, setChosen] = useState<View3 | null>(null);

  const battery = baselineBattery({ adaptive: prefs.data?.adaptiveAthlete ?? false, notApplicable: prefs.data?.notApplicableAttributes ?? [] });
  const view: View3 = chosen ?? (progress && isComplete(progress) && !progress.finishedAt ? 'summary' : 'intro');

  const save = (p: BaselineProgress) => {
    store.setProgress(p);
    if (isComplete(p)) setChosen('summary');
  };

  const begin = () => {
    const before = Object.fromEntries((overview.data?.attributes ?? []).filter((a) => a.layer === 'core').map((a) => [a.key, a.current]));
    const p = startProgress(battery, new Date().toISOString(), before);
    track('baseline_started', { from, count: battery.length });
    store.setProgress(p);
    setChosen('step');
  };

  if (view === 'summary' && progress) {
    return <Summary progress={progress} overview={overview.data} onMore={() => { store.setProgress(reopenOpenSteps(progress)); setChosen('step'); }} onDone={(goProfile) => {
      const { done } = totals(progress);
      track('baseline_completed', { count: progress.battery.length, done, skipped: progress.skipped.length + progress.later.length });
      store.setProgress({ ...progress, finishedAt: new Date().toISOString() });
      if (goProfile) router.replace('/character');
      else router.back();
    }} />;
  }

  if (view === 'step' && progress) {
    const index = currentStep(progress);
    const typeKey = index >= 0 ? progress.battery[index]! : null;
    if (!typeKey) {
      return <Screen title={t('a.base.title')} back><Button label={t('a.base.seeSummary')} onPress={() => setChosen('summary')} /></Screen>;
    }
    return (
      <Step
        key={typeKey}
        typeKey={typeKey}
        index={index}
        count={progress.battery.length}
        onSaved={(r) => { track('baseline_step', { step: index + 1, typeKey, skipped: false }); save(recordStep(progress, typeKey, r)); }}
        onSkip={() => { track('baseline_step', { step: index + 1, typeKey, skipped: true }); save(skipStep(progress, typeKey)); }}
        onLater={() => { track('baseline_step', { step: index + 1, typeKey, skipped: true }); save(laterStep(progress, typeKey)); }}
      />
    );
  }

  // Intro: what it is, what it is worth, the tests.
  const xpOpen = catalog.data?.baselineXpOpen ?? true;
  const paying = xpOpen ? battery.length : Math.min(battery.length, XP_RULES.assessment.maxPerDay);
  const resumable = canResume(progress) ? progress : null;
  const onRecord = new Set(catalog.data?.types.filter((x) => x.standardizedOnRecord).map((x) => x.key) ?? []);
  return (
    <Screen
      title={t('a.base.title')}
      back
      footer={
        <View style={{ gap: space.sm }}>
          {resumable ? (
            <>
              <Button label={t('a.base.resume', { done: totals(resumable).done, count: resumable.battery.length })} icon="ruler" onPress={() => setChosen('step')} />
              <Button label={t('a.base.restart')} variant="ghost" small onPress={begin} />
            </>
          ) : (
            <Button label={t('a.base.start')} icon="ruler" onPress={begin} disabled={!userId || battery.length === 0} />
          )}
        </View>
      }
    >
      <Card accent={colors.gold}>
        <T variant="label" color={colors.gold}>{t('a.base.meta', { count: battery.length })}</T>
        <T variant="small" style={{ marginTop: space.sm }}>{t('a.base.intro')}</T>
        <Row gap={space.sm} style={{ marginTop: space.md }}>
          <Icon name="star" size={16} color={colors.gold} />
          <T variant="small" color={colors.gold} style={{ flex: 1 }}>
            {xpOpen ? t('a.base.xp', { xp: paying * XP_RULES.assessment.xp }) : t('a.base.xpNormal', { xp: paying * XP_RULES.assessment.xp, max: XP_RULES.assessment.maxPerDay })}
          </T>
        </Row>
      </Card>

      <Section title={t('a.base.tests')} style={{ marginTop: space.lg }}>
        <Card style={{ paddingVertical: space.xs }}>
          {battery.map((key, i) => {
            const def = getAssessmentType(key);
            const state = resumable ? (key in resumable.results ? 'done' : resumable.skipped.includes(key) ? 'skipped' : resumable.later.includes(key) ? 'later' : null) : null;
            return (
              <Row key={key} gap={space.sm} style={{ paddingVertical: space.sm, borderTopWidth: i ? 1 : 0, borderTopColor: colors.line }}>
                <T variant="numberSmall" color={colors.textFaint} style={{ width: 20 }}>{i + 1}</T>
                <View style={{ flex: 1 }}>
                  <T variant="bodyStrong">{def?.name ?? key}</T>
                  <T variant="tiny">
                    {attributesForAssessment(key).filter((a) => a.layer === 'core').map((a) => a.name).join(' · ')}
                    {` · ${t('a.asm.minutes', { min: testLogistics(key)?.minutes ?? 2 })}`}
                    {onRecord.has(key) ? ` · ${t('a.base.onRecord')}` : ''}
                  </T>
                </View>
                {state === 'done' ? <Icon name="check" size={16} color={colors.success} /> : state === 'skipped' ? <Pill label={t('a.base.skipped')} /> : state === 'later' ? <Pill label={t('a.base.later')} /> : null}
              </Row>
            );
          })}
        </Card>
      </Section>
    </Screen>
  );
}

/** One test: where you are, the protocol (always open), a timer where it helps, the result, Skip / Save. */
function Step({ typeKey, index, count, onSaved, onSkip, onLater }: {
  typeKey: string;
  index: number;
  count: number;
  onSaved: (r: StepResult) => void;
  onSkip: () => void;
  onLater: () => void;
}) {
  const { t } = useT();
  const def = getAssessmentType(typeKey)!;
  const catalog = useAssessmentCatalog();
  const { toStored } = useResultUnits(def);
  const entry = catalog.data?.types.find((x) => x.key === typeKey);
  // Resting heart rate: a recent reading from the health app is offered as the result.
  const [openedAt] = useState(() => Date.now());
  const wearable = typeKey === 'resting_hr' && entry?.latest?.source === 'wearable_import'
    && openedAt - Date.parse(entry.latest.measuredAt) < WEARABLE_FRESH_DAYS * 86_400_000 ? entry.latest : null;
  const [value, setValue] = useState<number | null>(wearable ? wearable.rawValue : null);
  // A watch reading is not the counted-pulse protocol, so it goes in as an estimate unless the athlete says otherwise.
  const [source, setSource] = useState<ResultSource>(wearable ? 'self_reported' : 'standardized_test');
  const record = useApiMutation<Record<string, unknown>, { score: number; xpAwarded: number }>((body) => ({ path: '/assessments', method: 'POST', body }));
  const apiError = record.error instanceof ApiError ? record.error : null;
  const last = index === count - 1;

  const later = async () => {
    const at = new Date();
    at.setDate(at.getDate() + 1);
    at.setHours(7, 30, 0, 0);
    // Best effort: without notifications the summary still says to come back tomorrow.
    await remindLocallyAt(at, t('a.base.reminderTitle'), t('a.base.reminderBody'), { screen: 'baseline' });
    onLater();
  };

  return (
    <Screen
      title={def.name}
      back
      footer={
        <Row gap={space.sm}>
          <View style={{ flex: 1 }}><Button label={t('a.base.skip')} variant="secondary" onPress={onSkip} disabled={record.isPending} /></View>
          <View style={{ flex: 2 }}>
            <Button
              label={last ? t('a.base.finish') : t('a.base.next')}
              loading={record.isPending}
              disabled={value === null}
              onPress={() => record.mutate(
                { typeKey, rawValue: toStored(value), source: def.standardized ? source : 'self_reported', from: 'baseline', inBaseline: true, firstTime: !entry?.latest },
                { onSuccess: (r) => onSaved({ score: r.score, xp: r.xpAwarded }) },
              )}
            />
          </View>
        </Row>
      }
    >
      <Row gap={space.sm} style={{ marginBottom: space.md }}>
        <Pill label={t('a.base.step', { n: index + 1, count })} color={colors.gold} />
        <T variant="tiny" style={{ flex: 1 }}>{attributesForAssessment(typeKey).filter((a) => a.layer === 'core').map((a) => a.name).join(' · ')}</T>
      </Row>

      <Card style={{ marginBottom: space.lg }}>
        <Row gap={space.sm}>
          <Icon name="book" size={16} color={colors.textMuted} />
          <T variant="bodyStrong" style={{ flex: 1 }}>{t('a.asm.protocolTitle')}</T>
        </Row>
        <T variant="body" style={{ marginTop: space.md }}>{def.protocol}</T>
      </Card>

      {hasTestTimer(typeKey) ? <TestTimer typeKey={typeKey} onTime={setValue} /> : null}

      {typeKey === 'resting_hr' ? (
        <Card style={{ marginBottom: space.lg }}>
          {wearable ? (
            <T variant="small">{t('a.base.healthPrefill', { when: relativeTime(wearable.measuredAt) })}</T>
          ) : (
            <>
              <T variant="small">{t('a.base.hrHint')}</T>
              <Button label={t('a.base.laterHr')} icon="clock" variant="secondary" small onPress={() => void later()} style={{ marginTop: space.sm, alignSelf: 'flex-start' }} />
            </>
          )}
        </Card>
      ) : null}

      {record.error ? <Notice tone="danger" title={errorMessage(record.error)}>{apiError?.issues.length ? apiError.issues.map((i) => i.message).join(' ') : t('a.asm.nothingRecorded')}</Notice> : null}
      <AssessmentInput def={def} value={value} onChange={setValue} source={source} onSource={setSource} />
    </Screen>
  );
}

/** What the baseline filled in: each attribute ? → value, potential, XP, and what is still open. */
function Summary({ progress, overview, onMore, onDone }: {
  progress: BaselineProgress;
  overview: Overview | undefined;
  onMore: () => void;
  onDone: (goProfile: boolean) => void;
}) {
  const { t } = useT();
  const { done, xp } = totals(progress);
  const keys = [...new Set(Object.keys(progress.results).flatMap((k) => attributesForAssessment(k).filter((a) => a.layer === 'core').map((a) => a.key)))];
  const attrs = (overview?.attributes ?? []).filter((a) => keys.includes(a.key));
  const unlocked = attrs.filter((a) => a.current !== null && (progress.before?.[a.key] ?? null) === null).length;
  const assessedBefore = Object.values(progress.before ?? {}).filter((v) => v !== null).length;
  const potentialRevealed = assessedBefore < POTENTIAL_CONFIG.minAssessedForBand && overview?.potential.band !== 'uncharted';
  const open = progress.skipped.length + progress.later.length;
  const me = useMe().data;
  const player = usePlayer(me?.id).data?.player;
  const [sharing, setSharing] = useState<ShareCardData | null>(null);
  const share = () => setSharing(shareDataFromBaseline(
    Object.entries(progress.results).map(([key, r]) => ({ name: getAssessmentType(key)?.name ?? key, score: r.score })),
    xp, progress.startedAt, player ? { name: player.name, rank: `${rankName(player.rankKey, player.rankName)} · Lv ${player.level}` } : null,
  ));

  return (
    <Screen title={t('a.base.doneTitle')} back="close" footer={
      <View style={{ gap: space.sm }}>
        <ShareActivitySheet data={sharing} onClose={() => setSharing(null)} />
        {canShareImages && done > 0 ? <Button label={t('a.share.result')} icon="share" variant="secondary" onPress={share} /> : null}
        <Button label={t('a.base.seeProfile')} onPress={() => onDone(true)} />
        <Button label={t('a.common.done')} variant="ghost" onPress={() => onDone(false)} />
      </View>
    }>
      <Card accent={colors.gold} style={{ alignItems: 'center', paddingVertical: space.xl }}>
        <Icon name="crest" size={32} color={colors.gold} />
        <T variant="heading" center style={{ marginTop: space.sm }}>
          {unlocked === 1 ? t('a.base.unlockedOne') : t('a.base.unlocked', { count: unlocked })}
        </T>
        <T variant="small" center style={{ marginTop: space.xs }}>{t('a.base.doneCount', { done, count: progress.battery.length })}</T>
        {xp > 0 ? <T variant="numberSmall" color={colors.gold} style={{ marginTop: space.sm }}>+{xp} XP</T> : null}
      </Card>

      {attrs.length ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: space.sm, marginTop: space.lg }}>
            {attrs.map((a) => {
              const was = progress.before?.[a.key] ?? null;
              return (
                <View key={a.key} style={{ alignItems: 'center' }}>
                  <AttributeRing attribute={a} />
                  <T variant="tiny" center color={colors.gold}>{`${was === null ? '?' : Math.round(was)} → ${a.current === null ? '?' : Math.round(a.current)}`}</T>
                </View>
              );
            })}
          </View>
      ) : null}

      {potentialRevealed ? (
        <Card accent={colors.lume} onPress={() => router.push('/power')} style={{ marginTop: space.lg }}>
          <Row gap={space.sm}>
            <Icon name="sparkle" color={colors.lume} />
            <View style={{ flex: 1 }}>
              <T variant="heading" color={colors.lume}>{t('a.base.potential')}</T>
              {overview ? <T variant="small">{t('a.base.potentialScore', { score: overview.potential.score })}</T> : null}
            </View>
            <Icon name="chevronRight" size={16} color={colors.textFaint} />
          </Row>
        </Card>
      ) : null}

      {open > 0 ? (
        <Card style={{ marginTop: space.lg }}>
          <T variant="small">{open === 1 ? t('a.base.openOne') : t('a.base.open', { count: open })}</T>
          {progress.later.includes('resting_hr') ? <T variant="tiny" style={{ marginTop: space.xs }}>{t('a.base.laterNote')}</T> : null}
          <Button label={t('a.base.doRest')} variant="secondary" small onPress={onMore} style={{ marginTop: space.sm, alignSelf: 'flex-start' }} />
        </Card>
      ) : null}
    </Screen>
  );
}
