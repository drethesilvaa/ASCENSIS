import type { AssessmentTypeDef } from '@ascensis/engine';
import { View } from 'react-native';
import { Chip, DurationField, Notice, NumberField, Row, Segmented, T } from '@/components/ui';
import { useT } from '@/lib/i18n';
import { distanceIn, parseDistance, parseWeight, useUnits, weightIn } from '@/lib/units';
import { space } from '@/theme';

/**
 * The result entry for one test, shared by the test screen and the baseline
 * flow: the field that fits the test (time, 1–10 rating, number in the
 * athlete's units) and, for standardized tests, "protocol or estimate".
 */

export type ResultSource = 'standardized_test' | 'self_reported';

const UNIT_LABEL: Record<string, string> = { m: 'metres', km: 'km', cm: 'cm', kg: 'kg', reps: 'reps', bpm: 'bpm', ms: 'ms', w_per_kg: 'W/kg', pct: '%', ratio: '' };

/** kg and km results are entered in the athlete's own unit and stored metric. */
export function useResultUnits(def: AssessmentTypeDef) {
  const units = useUnits();
  const entryUnit = def.unit === 'kg' ? units.weight : def.unit === 'km' ? units.distance : null;
  const toStored = (v: number | null) => (v === null ? null : def.unit === 'kg' ? parseWeight(v, units.weight) : def.unit === 'km' ? parseDistance(v, units.distance) : v);
  const shownBound = (v: number) => (def.unit === 'kg' ? weightIn(v, units.weight, 0) : def.unit === 'km' ? distanceIn(v, units.distance, 1) : v);
  return { entryUnit, toStored, shownBound };
}

export function AssessmentInput({ def, value, onChange, source, onSource }: {
  def: AssessmentTypeDef;
  value: number | null;
  onChange: (v: number | null) => void;
  source: ResultSource;
  onSource: (s: ResultSource) => void;
}) {
  const { t } = useT();
  const { entryUnit, shownBound } = useResultUnits(def);
  return (
    <>
      {def.inputKind === 'duration' ? (
        <DurationField label={t('a.asm.time')} seconds={value} onChange={onChange} showHours={def.bounds.max >= 3600} maxSeconds={def.bounds.max} fraction={def.better === 'lower' && def.bounds.min < 60} />
      ) : def.inputKind === 'rating' ? (
        <View style={{ marginBottom: space.lg }}>
          <Row gap={space.xs} style={{ flexWrap: 'wrap' }}>{[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((v) => <Chip key={v} label={String(v)} selected={value === v} onPress={() => onChange(v)} />)}</Row>
          <T variant="tiny" style={{ marginTop: space.sm }}>{t('a.asm.ratingScale')}</T>
        </View>
      ) : (
        <NumberField label={def.inputKind === 'load' ? t('a.asm.oneRm') : t('a.asm.result')} unit={entryUnit ?? UNIT_LABEL[def.unit] ?? def.unit} value={value} onChange={onChange} allowNegative={def.bounds.min < 0} hint={t('a.asm.between', { min: shownBound(def.bounds.min), max: shownBound(def.bounds.max) })} />
      )}

      {def.standardized ? (
        <>
          <T variant="label" style={{ marginBottom: space.xs }}>{t('a.asm.how')}</T>
          <T variant="tiny" style={{ marginBottom: space.sm }}>{t('a.asm.capBefore', { cap: def.selfReportCap ?? 70 })}</T>
          {/* Coach and gym protocols are always self-reported here: the server refuses anything else until staff verify it. */}
          {def.administration === 'coach_gym' ? null : <Segmented value={source} onChange={onSource} options={[{ value: 'standardized_test', label: t('a.asm.protocol') }, { value: 'self_reported', label: t('a.asm.estimate') }]} />}
          <T variant="tiny" style={{ marginTop: space.xs }}>{source === 'standardized_test' ? t('a.asm.protocolNote') : t('a.asm.estimateNote', { cap: def.selfReportCap ?? 70 })}</T>
        </>
      ) : (
        <Notice>
          {def.inputKind === 'load'
            ? t('a.asm.loadNote', { cap: def.selfReportCap ?? 70 })
            : t('a.asm.ratingNote', { cap: def.selfReportCap ?? 65 })}
        </Notice>
      )}
    </>
  );
}
