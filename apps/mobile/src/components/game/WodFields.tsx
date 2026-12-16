import { formatAmrap, amrapValue, benchmarkBlocks, WOD_BENCHMARKS, WOD_DIVISIONS, WOD_FORMATS, WOD_LIMITS, type WodBenchmark, type WodDivision, type WodResult } from '@ascensis/engine';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { useMe } from '@/api/hooks';
import type { HybridBlock } from '@/api/coachWorkouts';
import { BlocksEditor } from '@/components/coach/WorkoutEditor';
import { describeBlock } from '@/components/coach/WorkoutView';
import { WodTimer } from '@/components/game/WodTimer';
import { Chip, DurationField, Field, NumberField, Row, T, Toggle } from '@/components/ui';
import { formatAssessmentValue } from '@/lib/format';
import { useT } from '@/lib/i18n';
import type { TrackAKey } from '@/locales/track-a';
import { parseWeight, useUnits, weightIn } from '@/lib/units';
import { space } from '@/theme';

/** A score being filled in: nothing is sent until a format is chosen. */
export type WodDraft = Partial<WodResult>;

const DIVISION_KEY: Record<WodDivision, TrackAKey> = { rx_plus: 'a.wod.rxPlus', rx: 'a.wod.rx', scaled: 'a.wod.scaled' };

/** WOD format, Rx or scaled, and the score that format asks for. Time and full rounds have their own fields above. */
export function WodFields({ value, onChange, onBenchmark }: { value: WodDraft; onChange: (v: WodDraft) => void; onBenchmark: (name: string) => void }) {
  const { t } = useT();
  const units = useUnits();
  const patch = (p: WodDraft) => onChange({ ...value, ...p });
  const { format } = value;
  const sex = useMe().data?.profile.sex;
  const [panel, setPanel] = useState<'benchmarks' | 'movements' | 'timer' | null>(null);
  const toggle = (p: NonNullable<typeof panel>) => setPanel(panel === p ? null : p);
  const blocks = (value.blocks ?? []) as HybridBlock[];
  const pick = (b: WodBenchmark) => {
    onBenchmark(b.name);
    patch({ format: b.format, blocks: benchmarkBlocks(b, sex) });
    setPanel(null);
  };
  const reps = format === 'emom' || format === 'tabata' || format === 'intervals' || format === 'other' || (format === 'for_time' && value.capped);
  return (
    <View style={{ gap: space.md, marginBottom: space.lg }}>
      <Row gap={space.sm} style={{ flexWrap: 'wrap' }}>
        <Chip label={t('a.wod.benchmarks')} icon="book" selected={panel === 'benchmarks'} onPress={() => toggle('benchmarks')} />
        <Chip label={t('a.wod.movements')} icon="dumbbell" selected={panel === 'movements'} onPress={() => toggle('movements')} />
        <Chip label={t('a.wod.timer')} icon="clock" selected={panel === 'timer'} onPress={() => toggle('timer')} />
      </Row>
      {panel === 'benchmarks' ? (
        <View style={{ gap: space.sm }}>
          {WOD_BENCHMARKS.map((b) => (
            <Pressable key={b.name} accessibilityRole="button" accessibilityLabel={`${b.name}. ${b.scheme}`} onPress={() => pick(b)}>
              <T variant="bodyStrong">{b.name}</T>
              <T variant="small">{b.scheme}</T>
            </Pressable>
          ))}
        </View>
      ) : null}
      {panel === 'movements' ? <BlocksEditor blocks={blocks} min={0} onChange={(next) => patch({ blocks: next })} /> : null}
      {panel !== 'movements' && blocks.length ? <View>{blocks.map((b, i) => <T key={i} variant="small">{describeBlock(b, units)}</T>)}</View> : null}
      {blocks.length ? <T variant="tiny">{t('a.wod.countsNote')}</T> : null}
      {/* Kept mounted while closed, so shutting the panel does not stop the clock. */}
      <View style={panel === 'timer' ? null : { display: 'none' }}><WodTimer format={format} onTime={(timeSec) => patch({ timeSec })} /></View>
      <T variant="label">{t('a.wod.format')}</T>
      <Row gap={space.sm} style={{ flexWrap: 'wrap' }}>
        {WOD_FORMATS.map((f) => <Chip key={f} label={t(`a.wod.f.${f}`)} selected={format === f} onPress={() => patch({ format: format === f ? undefined : f })} />)}
      </Row>
      {format ? (
        <>
          <Row gap={space.sm} style={{ flexWrap: 'wrap' }}>
            {WOD_DIVISIONS.map((d) => <Chip key={d} label={t(DIVISION_KEY[d])} selected={value.division === d} onPress={() => patch({ division: value.division === d ? null : d })} />)}
          </Row>
          {format === 'for_time' && !value.capped ? <DurationField label={t('a.wod.time')} seconds={value.timeSec ?? null} onChange={(timeSec) => patch({ timeSec })} /> : null}
          {format === 'for_time' ? <Toggle label={t('a.wod.capped')} value={!!value.capped} onChange={(capped) => patch({ capped })} /> : null}
          {format === 'amrap' ? <NumberField label={t('a.wod.extraReps')} value={value.extraReps ?? null} onChange={(extraReps) => patch({ extraReps })} decimals={false} hint={t('a.wod.extraRepsHint')} /> : null}
          {reps ? <NumberField label={t('a.wod.totalReps')} value={value.totalReps ?? null} onChange={(totalReps) => patch({ totalReps })} decimals={false} /> : null}
          {format === 'max_load' ? <NumberField label={t('a.wod.load')} unit={units.weight} value={value.loadKg ? weightIn(value.loadKg, units.weight, 2) : null} onChange={(v) => patch({ loadKg: v ? parseWeight(v, units.weight) : null })} /> : null}
          {value.division === 'scaled' || value.division === 'rx_plus' ? <Field label={t('a.wod.note')} value={value.scalingNote ?? ''} onChangeText={(scalingNote) => patch({ scalingNote })} maxLength={WOD_LIMITS.noteMax} placeholder={t('a.wod.notePlaceholder')} /> : null}
        </>
      ) : null}
    </View>
  );
}

/** What a form sends: the draft once it has a format, otherwise null. The API drops fields the format does not use. */
export function wodFromDraft(draft: WodDraft): WodResult | null {
  // Half-written movements (no name or no amount) are not worth refusing the whole session for.
  const blocks = draft.blocks?.filter((b) => (b.kind === 'run' ? b.distanceM || b.durationSec : (b.name?.trim() || b.exerciseKey) && (b.reps || b.distanceM || b.durationSec || b.calories))).map((b) => ({ ...b, ...(b.name !== undefined ? { name: b.name.trim() || undefined } : {}) }));
  // Movements written without picking a format are still kept.
  const format = draft.format ?? (blocks?.length ? ('other' as const) : null);
  return format ? { ...draft, blocks: blocks?.length ? blocks : null, format, scalingNote: draft.scalingNote?.trim() || null } : null;
}

/** One line for a logged score: "AMRAP · Scaled · 18 + 5 · banded pull-ups". */
export function useWodSummary() {
  const { t } = useT();
  const units = useUnits();
  return (wod: WodResult, rounds?: number | null): string => [
    t(`a.wod.f.${wod.format}`),
    wod.division ? t(DIVISION_KEY[wod.division]) : null,
    wod.format === 'amrap' && rounds != null ? formatAmrap(amrapValue(rounds, wod.extraReps ?? 0)) : null,
    wod.capped ? t('a.wod.capped') : null,
    wod.totalReps ? formatAssessmentValue(wod.totalReps, 'reps') : null,
    wod.loadKg ? formatAssessmentValue(wod.loadKg, 'kg', units) : null,
    wod.timeSec ? formatAssessmentValue(wod.timeSec, 'sec') : null,
    wod.scalingNote,
  ].filter(Boolean).join(' · ');
}
