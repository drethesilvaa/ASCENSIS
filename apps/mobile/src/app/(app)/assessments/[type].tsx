import { getAssessmentType, XP_RULES } from '@ascensis/engine';
import type { AgeGraded } from '@/api/training';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { ApiError, errorMessage } from '@/api/client';
import { useApiMutation, useAssessmentCatalog, useMe } from '@/api/hooks';
import type { Assessment, Progress } from '@/api/types';
import { Button, Card, Chip, DurationField, EmptyState, Icon, Notice, NumberField, Row, Screen, Section, Segmented, T } from '@/components/ui';
import { formatAssessmentValue, formatDate, formatNumber } from '@/lib/format';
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
  const units = useUnits();
  const { type: typeKey } = useLocalSearchParams<{ type: string }>();
  const def = getAssessmentType(typeKey);
  const catalog = useAssessmentCatalog();
  const me = useMe();
  const [value, setValue] = useState<number | null>(null);
  const [source, setSource] = useState<'standardized_test' | 'self_reported'>('standardized_test');
  const [result, setResult] = useState<Result | null>(null);
  const record = useApiMutation<Record<string, unknown>, Result>((body) => ({ path: '/assessments', method: 'POST', body }));

  if (!def) return <Screen title="Assessment" back><EmptyState icon="warning" title="Unknown test" /></Screen>;
  const latest = catalog.data?.types.find((t) => t.key === def.key)?.latest ?? null;
  const needsBodyweight = def.normalize === 'per_bodyweight' && me.data && !me.data.profile.bodyweightKg;
  const derivedOnly = !def.standardized && def.inputKind !== 'rating' && def.inputKind !== 'load';
  const apiError = record.error instanceof ApiError ? record.error : null;
  // kg and km results are entered in the athlete's own unit and stored metric.
  const entryUnit = def.unit === 'kg' ? units.weight : def.unit === 'km' ? units.distance : null;
  const toStored = (v: number | null) => (v === null ? null : def.unit === 'kg' ? parseWeight(v, units.weight) : def.unit === 'km' ? parseDistance(v, units.distance) : v);
  const shownBound = (v: number) => (def.unit === 'kg' ? weightIn(v, units.weight, 0) : def.unit === 'km' ? distanceIn(v, units.distance, 1) : v);

  if (result) {
    return (
      <Screen title="Recorded" back>
        <Card accent={colors.gold} style={{ alignItems: 'center', paddingVertical: space.xl }}>
          <T variant="label">{def.name}</T>
          <T variant="title" style={{ marginTop: space.xs }}>{formatAssessmentValue(result.assessment.rawValue, result.assessment.unit, units)}</T>
          <T variant="number" color={colors.gold} style={{ marginTop: space.sm, fontSize: 48, lineHeight: 56 }}>{Math.round(result.score)}</T>
          <T variant="label">Score</T>
          {result.ageGraded ? (
            <T variant="small" style={{ marginTop: space.sm }} accessibilityLabel={`Age-graded score ${Math.round(result.ageGraded.gradedScore)} for ages ${result.ageGraded.bracket.label}`}>
              Age-graded ({result.ageGraded.bracket.label}): <T variant="bodyStrong" color={colors.gold}>{Math.round(result.ageGraded.gradedScore)}</T>
            </T>
          ) : null}
          {result.xpAwarded > 0 ? <T variant="small" color={colors.gold} style={{ marginTop: space.sm }}>+{result.xpAwarded} XP</T> : <T variant="tiny" style={{ marginTop: space.sm }}>XP for this test is paid once every {XP_RULES.assessment.cooldownDays} days.</T>}
        </Card>
        {result.capped ? <Notice tone="warning" title="Capped as self-reported">A self-reported result counts up to a ceiling. Take it as a standardized test, or have it verified, to lift the cap.</Notice> : null}
        {result.assessment.status === 'flagged' ? <Notice tone="warning" title="Held for review">This is at or beyond world-class level. It is recorded and counts at reduced confidence until reviewed — it does not yet count toward your peak or rank.</Notice> : null}
        {result.progress.power.after !== result.progress.power.before ? (
          <Notice tone="success">Overall power {formatNumber(result.progress.power.before)} → {formatNumber(result.progress.power.after)}</Notice>
        ) : null}
        <T variant="small" center style={{ marginVertical: space.md }}>Repeat this test in a few weeks. A second result makes it established — and shows whether you have moved.</T>
        <Button label="Done" onPress={() => router.back()} />
      </Screen>
    );
  }

  return (
    <Screen title={def.name} back footer={derivedOnly ? undefined : <Button label="Record result" onPress={() => record.mutate({ typeKey: def.key, rawValue: toStored(value), source: def.standardized ? source : 'self_reported' }, { onSuccess: setResult })} loading={record.isPending} disabled={value === null || !!needsBodyweight} />}>
      <Card>
        <Row gap={space.sm} style={{ marginBottom: space.sm }}>
          <Icon name={def.standardized ? 'ruler' : 'edit'} size={18} color={colors.gold} />
          <T variant="label" color={colors.gold}>{def.standardized ? 'Standardized test' : def.inputKind === 'rating' ? 'Rating' : 'Measured from activities'}</T>
        </Row>
        <T variant="body">{def.protocol}</T>
        <T variant="tiny" style={{ marginTop: space.sm }}>Retest no sooner than every {def.retestDays} days.</T>
      </Card>

      {latest ? (
        <Section title="Your last result">
          <Card>
            <Row style={{ justifyContent: 'space-between' }}>
              <View><T variant="heading">{formatAssessmentValue(latest.rawValue, latest.unit, units)}</T><T variant="tiny">{formatDate(latest.measuredAt)}</T></View>
              <T variant="numberSmall" color={colors.gold}>{Math.round(latest.score)}</T>
            </Row>
          </Card>
        </Section>
      ) : null}

      {derivedOnly ? (
        <View style={{ marginTop: space.lg }}>
          <Notice title="No form needed">This is measured automatically from the activities you log — nothing to enter here.</Notice>
          <Button label="Log an activity" variant="secondary" onPress={() => router.push('/log')} />
        </View>
      ) : (
        <Section title="Your result">
          {needsBodyweight ? (
            <Notice tone="warning" title="Bodyweight needed">
              <View>
                <T variant="small" color={colors.text}>Lifts are scored relative to bodyweight. Add yours to record this.</T>
                <Button label="Open profile" variant="secondary" small onPress={() => router.push('/profile/edit')} style={{ marginTop: space.sm, alignSelf: 'flex-start' }} />
              </View>
            </Notice>
          ) : null}
          {record.error ? <Notice tone="danger" title={errorMessage(record.error)}>{apiError?.issues.length ? apiError.issues.map((i) => i.message).join(' ') : 'Nothing was recorded.'}</Notice> : null}

          {def.inputKind === 'duration' ? (
            <DurationField label="Time" seconds={value} onChange={setValue} showHours={def.bounds.max >= 3600} />
          ) : def.inputKind === 'rating' ? (
            <View style={{ marginBottom: space.lg }}>
              <Row gap={space.xs} style={{ flexWrap: 'wrap' }}>{[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((v) => <Chip key={v} label={String(v)} selected={value === v} onPress={() => setValue(v)} />)}</Row>
              <T variant="tiny" style={{ marginTop: space.sm }}>1 = just learning · 10 = competition standard</T>
            </View>
          ) : (
            <NumberField label={def.inputKind === 'load' ? 'One-rep max (or best estimate)' : 'Result'} unit={entryUnit ?? UNIT_LABEL[def.unit] ?? def.unit} value={value} onChange={setValue} hint={`Between ${shownBound(def.bounds.min)} and ${shownBound(def.bounds.max)}.`} />
          )}

          {def.standardized ? (
            <>
              <T variant="label" style={{ marginBottom: space.xs }}>How was it measured?</T>
              <Segmented value={source} onChange={setSource} options={[{ value: 'standardized_test', label: 'I followed the protocol' }, { value: 'self_reported', label: 'An estimate' }]} />
              <T variant="tiny" style={{ marginTop: space.xs }}>{source === 'standardized_test' ? 'Counts as a standardized test. Be honest — the ledger is only useful if it is true.' : `Counts at lower confidence, and is capped at a score of ${def.selfReportCap ?? 70}.`}</T>
            </>
          ) : (
            <Notice>
              {def.inputKind === 'load'
                ? `A max you enter here counts as self-reported: lower confidence, capped at ${def.selfReportCap ?? 70}. Logging the lift with its sets counts for more.`
                : `Ratings you give yourself count as self-reported: lower confidence, capped at ${def.selfReportCap ?? 65}. A coach-verified rating counts in full.`}
            </Notice>
          )}
        </Section>
      )}
    </Screen>
  );
}
