import { getAssessmentType, XP_RULES } from '@ascensis/engine';
import { useT } from '@/lib/i18n';
import type { AgeGraded } from '@/api/training';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import { ApiError, errorMessage } from '@/api/client';
import { useApiMutation, useAssessmentCatalog, useMe, useOverview } from '@/api/hooks';
import type { Assessment, Overview, Progress } from '@/api/types';
import { TestChanges, WhatYouGet } from '@/components/game/TestReward';
import { Button, Card, Chip, DurationField, EmptyState, Icon, Notice, NumberField, Pill, Row, Screen, Section, Segmented, T } from '@/components/ui';
import { surfaceOf } from '@/lib/assessmentLinks';
import { formatAssessmentValue, formatDate, retestIn } from '@/lib/format';
import { track } from '@/services/monitoring';
import { distanceIn, parseDistance, parseWeight, useUnits, weightIn } from '@/lib/units';
import { colors, space } from '@/theme';

interface Result {
  assessment: Assessment;
  score: number;
  ageGraded?: AgeGraded | null;
  capped: boolean;
  issues: { code?: string; message: string }[];
  xpAwarded: number;
  progress: Progress;
}

const UNIT_LABEL: Record<string, string> = { m: 'metres', km: 'km', cm: 'cm', kg: 'kg', reps: 'reps', bpm: 'bpm', ms: 'ms', w_per_kg: 'W/kg', pct: '%', ratio: '' };

export default function RecordAssessment() {
  const { t } = useT();
  const units = useUnits();
  const { type: typeKey, from: fromParam } = useLocalSearchParams<{ type: string; from?: string }>();
  const from = surfaceOf(fromParam);
  const def = getAssessmentType(typeKey);
  const catalog = useAssessmentCatalog();
  const me = useMe();
  const [value, setValue] = useState<number | null>(null);
  const [source, setSource] = useState<'standardized_test' | 'self_reported'>('standardized_test');
  const [result, setResult] = useState<Result | null>(null);
  // Attributes as they were when Record was pressed, for the "Mobility ? → 46" headline.
  const [before, setBefore] = useState<Overview['attributes'] | null>(null);
  const overview = useOverview();
  const [protocolOpen, setProtocolOpen] = useState<boolean | null>(null);
  const record = useApiMutation<Record<string, unknown>, Result>((body) => ({ path: '/assessments', method: 'POST', body }));
  const funnel = useTestFunnel(def?.key ?? typeKey, from, catalog.data ? !catalog.data.types.find((x) => x.key === def?.key)?.latest : null, value !== null, !!result);

  if (!def) return <Screen title={t('a.asm.assessment')} back><EmptyState icon="warning" title={t('a.asm.unknown')} /></Screen>;
  const latest = catalog.data?.types.find((t) => t.key === def.key)?.latest ?? null;
  const wait = retestIn(latest, def.retestDays);
  const showProtocol = protocolOpen ?? !latest;
  const needsBodyweight = def.normalize === 'per_bodyweight' && me.data && !me.data.profile.bodyweightKg;
  const derivedOnly = !def.standardized && def.inputKind !== 'rating' && def.inputKind !== 'load';
  const apiError = record.error instanceof ApiError ? record.error : null;
  // kg and km results are entered in the athlete's own unit and stored metric.
  const entryUnit = def.unit === 'kg' ? units.weight : def.unit === 'km' ? units.distance : null;
  const toStored = (v: number | null) => (v === null ? null : def.unit === 'kg' ? parseWeight(v, units.weight) : def.unit === 'km' ? parseDistance(v, units.distance) : v);
  const shownBound = (v: number) => (def.unit === 'kg' ? weightIn(v, units.weight, 0) : def.unit === 'km' ? distanceIn(v, units.distance, 1) : v);

  if (result) {
    return (
      <Screen title={t('a.asm.recorded')} back>
        <Card accent={colors.gold} style={{ alignItems: 'center', paddingVertical: space.xl }}>
          <T variant="label">{def.name}</T>
          <T variant="title" style={{ marginTop: space.xs }}>{formatAssessmentValue(result.assessment.rawValue, result.assessment.unit, units)}</T>
          <T variant="number" color={colors.gold} style={{ marginTop: space.sm, fontSize: 48, lineHeight: 56 }}>{Math.round(result.score)}</T>
          <T variant="label">{t('a.asm.score')}</T>
          {result.ageGraded ? (
            <T variant="small" style={{ marginTop: space.sm }} accessibilityLabel={t('a.asm.agLabel', { score: Math.round(result.ageGraded.gradedScore), bracket: result.ageGraded.bracket.label })}>
              {t('a.asm.ag', { bracket: result.ageGraded.bracket.label })}<T variant="bodyStrong" color={colors.gold}>{Math.round(result.ageGraded.gradedScore)}</T>
            </T>
          ) : null}
          {result.xpAwarded > 0 ? <T variant="small" color={colors.gold} style={{ marginTop: space.sm }}>+{result.xpAwarded} XP</T> : <T variant="tiny" style={{ marginTop: space.sm }}>{t('a.asm.xpCooldown', { days: XP_RULES.assessment.cooldownDays })}</T>}
        </Card>
        {result.capped ? <Notice tone="warning" title={t('a.asm.cappedTitle')}>{t('a.asm.cappedBody')}</Notice> : null}
        {result.assessment.status === 'flagged' ? (
          <>
            <Notice tone="warning" title={t('a.asm.heldTitle')}>{t('a.asm.heldBody')}</Notice>
            <Button label={t('a.asm.askReview')} icon="flag" variant="secondary" small onPress={() => router.push({ pathname: '/reviews/new', params: { assessmentId: result.assessment.id, label: `${def.name} · ${formatDate(result.assessment.measuredAt, false)}` } })} style={{ alignSelf: 'flex-start', marginBottom: space.md }} />
          </>
        ) : null}
        <TestChanges typeKey={def.key} before={before} progress={result.progress} />
        <T variant="small" center style={{ marginVertical: space.md }}>{t('a.asm.repeat')}</T>
        <Button label={t('a.common.done')} onPress={() => router.back()} />
      </Screen>
    );
  }

  return (
    <Screen title={def.name} back footer={derivedOnly ? undefined : <Button label={t('a.asm.record')} onPress={() => { setBefore(overview.data?.attributes ?? null); record.mutate({ typeKey: def.key, rawValue: toStored(value), source: def.standardized ? source : 'self_reported', from, firstTime: funnel.firstTime }, { onSuccess: setResult }); }} loading={record.isPending} disabled={value === null || !!needsBodyweight} />}>
      {/* Where you stand on this test, first: last result and when it is worth repeating. */}
      <Card>
        <Row gap={space.sm}>
          <Icon name={def.standardized ? 'ruler' : 'edit'} size={16} color={colors.gold} />
          <T variant="label" color={colors.gold} style={{ flex: 1 }}>{def.standardized ? t('a.asm.standardized') : def.inputKind === 'rating' ? t('a.asm.rating') : t('a.asm.derived')}</T>
          {wait === 0 ? <Pill label={t('a.asm.due')} color={colors.success} icon="refresh" /> : wait !== null ? <T variant="tiny">{t('a.asm.nextIn', { days: wait })}</T> : null}
        </Row>
        {latest ? (
          <Row style={{ justifyContent: 'space-between', marginTop: space.md }}>
            <View style={{ flex: 1 }}>
              <T variant="tiny">{t('a.asm.last')}</T>
              <T variant="heading">{formatAssessmentValue(latest.rawValue, latest.unit, units)}</T>
              <T variant="tiny">{formatDate(latest.measuredAt)}</T>
            </View>
            <View style={{ alignItems: 'flex-end' }}>
              <T variant="number" color={colors.gold} style={{ fontSize: 34, lineHeight: 40 }}>{Math.round(latest.score)}</T>
              <T variant="label">{t('a.asm.score')}</T>
            </View>
          </Row>
        ) : (
          <T variant="small" style={{ marginTop: space.sm }}>{def.standardized ? t('a.asm.notTaken') : t('a.asm.notRated')}</T>
        )}
      </Card>

      {derivedOnly ? null : <WhatYouGet typeKey={def.key} />}

      {derivedOnly ? (
        <View style={{ marginTop: space.lg }}>
          <Notice title={t('a.asm.noForm')}>{t('a.asm.noFormBody')}</Notice>
          <Button label={t('a.asm.logActivity')} variant="secondary" onPress={() => router.push('/log')} />
        </View>
      ) : (
        <Section title={t('a.asm.yourResult')} style={{ marginTop: space.lg }}>
          {needsBodyweight ? (
            <Notice tone="warning" title={t('a.asm.bwNeeded')}>
              <View>
                <T variant="small" color={colors.text}>{t('a.asm.bwNeededBody')}</T>
                <Button label={t('a.asm.openProfile')} variant="secondary" small onPress={() => router.push('/profile/edit')} style={{ marginTop: space.sm, alignSelf: 'flex-start' }} />
              </View>
            </Notice>
          ) : null}
          {record.error ? <Notice tone="danger" title={errorMessage(record.error)}>{apiError?.issues.length ? apiError.issues.map((i) => i.message).join(' ') : t('a.asm.nothingRecorded')}</Notice> : null}

          {def.inputKind === 'duration' ? (
            <DurationField label={t('a.asm.time')} seconds={value} onChange={setValue} showHours={def.bounds.max >= 3600} maxSeconds={def.bounds.max} fraction={def.better === 'lower' && def.bounds.min < 60} />
          ) : def.inputKind === 'rating' ? (
            <View style={{ marginBottom: space.lg }}>
              <Row gap={space.xs} style={{ flexWrap: 'wrap' }}>{[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((v) => <Chip key={v} label={String(v)} selected={value === v} onPress={() => setValue(v)} />)}</Row>
              <T variant="tiny" style={{ marginTop: space.sm }}>{t('a.asm.ratingScale')}</T>
            </View>
          ) : (
            <NumberField label={def.inputKind === 'load' ? t('a.asm.oneRm') : t('a.asm.result')} unit={entryUnit ?? UNIT_LABEL[def.unit] ?? def.unit} value={value} onChange={setValue} allowNegative={def.bounds.min < 0} hint={t('a.asm.between', { min: shownBound(def.bounds.min), max: shownBound(def.bounds.max) })} />
          )}

          {def.standardized ? (
            <>
              <T variant="label" style={{ marginBottom: space.xs }}>{t('a.asm.how')}</T>
              <T variant="tiny" style={{ marginBottom: space.sm }}>{t('a.asm.capBefore', { cap: def.selfReportCap ?? 70 })}</T>
              <Segmented value={source} onChange={setSource} options={[{ value: 'standardized_test', label: t('a.asm.protocol') }, { value: 'self_reported', label: t('a.asm.estimate') }]} />
              <T variant="tiny" style={{ marginTop: space.xs }}>{source === 'standardized_test' ? t('a.asm.protocolNote') : t('a.asm.estimateNote', { cap: def.selfReportCap ?? 70 })}</T>
            </>
          ) : (
            <Notice>
              {def.inputKind === 'load'
                ? t('a.asm.loadNote', { cap: def.selfReportCap ?? 70 })
                : t('a.asm.ratingNote', { cap: def.selfReportCap ?? 65 })}
            </Notice>
          )}
        </Section>
      )}

      {/* The protocol: open until you have done the test once, then one tap away. */}
      <Card style={{ marginTop: space.lg }}>
        <Pressable accessibilityRole="button" accessibilityState={{ expanded: showProtocol }} hitSlop={8} onPress={() => setProtocolOpen(!showProtocol)}>
          <Row gap={space.sm}>
            <Icon name="book" size={16} color={colors.textMuted} />
            <T variant="bodyStrong" style={{ flex: 1 }}>{t('a.asm.protocolTitle')}</T>
            <Icon name={showProtocol ? 'chevronDown' : 'chevronRight'} size={16} color={colors.textMuted} />
          </Row>
        </Pressable>
        {showProtocol ? (
          <>
            <T variant="body" style={{ marginTop: space.md }}>{def.protocol}</T>
            <T variant="tiny" style={{ marginTop: space.sm }}>{t('a.asm.retestEvery', { days: def.retestDays })}</T>
          </>
        ) : null}
      </Card>
    </Screen>
  );
}

/**
 * The test screen's part of the assessment funnel: `assessment_opened` once the
 * catalogue says whether this is a first attempt, and `assessment_abandoned`
 * when the screen closes without a recorded result. The `from` and
 * `firstTime` it returns go into the record request, where monitoring turns
 * them into `assessment_recorded` properties (the API ignores them).
 */
function useTestFunnel(typeKey: string, from: string, firstTime: boolean | null, hasValue: boolean, recorded: boolean) {
  const opened = useRef(false);
  const state = useRef({ typeKey, from, hasValue, recorded });
  useEffect(() => {
    state.current = { typeKey, from, hasValue, recorded };
  }, [typeKey, from, hasValue, recorded]);

  useEffect(() => {
    if (opened.current || firstTime === null) return;
    opened.current = true;
    track('assessment_opened', { typeKey, from, firstTime });
  }, [typeKey, from, firstTime]);

  useEffect(() => () => {
    const s = state.current;
    if (opened.current && !s.recorded) track('assessment_abandoned', { typeKey: s.typeKey, from: s.from, hadValue: s.hasValue });
  }, []);

  return { firstTime: firstTime ?? undefined };
}
