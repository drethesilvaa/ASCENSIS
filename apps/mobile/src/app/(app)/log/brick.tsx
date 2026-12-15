import { ACTIVITY_TYPES, getActivityType } from '@ascensis/engine';
import { router } from 'expo-router';
import { Fragment, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { ApiError, errorMessage } from '@/api/client';
import { useLogBatch, type BatchItem, type BatchResponse } from '@/api/training';
import { BrickRecap } from '@/components/game/GroupRecap';
import { matchFromDraft } from '@/components/game/MatchFields';
import { ActivityFieldsEditor, distanceDraftToKm, type ActivityMetricsDraft } from '@/components/session/ActivityFields';
import { EntryCard, EntryFooter, SheetGroup } from '@/components/session/EntryCard';
import { sessionKicker, SessionPage, SessionSection, SummaryRing } from '@/components/session/SessionKit';
import { activityIcon, Button, Chip, Field, Notice, Row, T, Text } from '@/components/ui';
import { formatClock, formatNumber } from '@/lib/format';
import { useUnits } from '@/lib/units';
import { tr, useT } from '@/lib/i18n';
import { colors, space } from '@/theme';
import { ACTIVITY_GROUPS, matchesQuery } from '@/lib/activityPicker';

/** Every sport the API will accept as a brick leg (matches activities.service.ts's createBatch check): any real sport or workout, never a lifestyle entry (sleep, meals, water, habits, steps). */
const LEG_TYPES = new Set(ACTIVITY_TYPES.filter((t) => t.xpPerMinute > 0).map((t) => t.key));
/** Legs that can be indoors (a pool for the swim). */
const INDOOR_TYPES = new Set(['swimming', 'cycling', 'running']);

interface Leg {
  id: number;
  typeKey: string;
  durationSec: number | null;
  distance: number | null;
  indoor: boolean;
  metrics: ActivityMetricsDraft;
}

const newLeg = (id: number, typeKey: string): Leg => ({ id, typeKey, durationSec: null, distance: null, indoor: false, metrics: {} });

/**
 * Brick / multi-sport session (A6, D08): the legs are saved as separate
 * activities (each keeps its own evidence) but share a session group, so a
 * swim-bike-run is paid as one session rather than three. Every sport can be
 * a leg, with the same per-type fields (sets, BJJ, heart rate, effort…) the
 * single-event screen offers, via the shared `ActivityFieldsEditor`.
 */
export default function BrickSession() {
  const { t } = useT();
  const units = useUnits();
  const [legs, setLegs] = useState<Leg[]>([newLeg(1, 'swimming'), newLeg(2, 'cycling'), newLeg(3, 'running')]);
  const [nextId, setNextId] = useState(4);
  const [query, setQuery] = useState('');
  const needle = query.trim().toLowerCase();
  const matches = (name: string, key: string) => matchesQuery(needle, name, key);
  const [endedMinutesAgo, setEndedMinutesAgo] = useState(10);
  const [result, setResult] = useState<BatchResponse | null>(null);
  const batch = useLogBatch();
  const apiError = batch.error instanceof ApiError ? batch.error : null;
  const badIndex = (apiError?.body as { itemIndex?: number } | undefined)?.itemIndex;

  const update = (id: number, patch: Partial<Leg>) => setLegs(legs.map((l) => (l.id === id ? { ...l, ...patch } : l)));
  const changeType = (leg: Leg, typeKey: string) => update(leg.id, { typeKey, distance: null, indoor: false, metrics: {} });
  const total = legs.reduce((s, l) => s + (l.durationSec ?? 0), 0);
  const timed = legs.filter((l) => (l.durationSec ?? 0) > 0).length;
  const ready = legs.length >= 2 && timed === legs.length;
  const headerType = legs[0]?.typeKey ?? 'running';
  const name = (k: string) => tr(getActivityType(k)?.name ?? k);

  const submit = () => {
    // Legs run back to back, ending `endedMinutesAgo` minutes ago, with a minute for each transition.
    let cursor = Date.now() - endedMinutesAgo * 60_000 - total * 1000 - (legs.length - 1) * 60_000;
    const items: BatchItem[] = legs.map((l) => {
      const startedAt = new Date(cursor);
      cursor += (l.durationSec ?? 0) * 1000 + 60_000;
      const { sets, bjj, meals, label, match, ...rest } = l.metrics;
      const metrics: Record<string, unknown> = { ...rest };
      const distanceKm = distanceDraftToKm(l.typeKey, l.distance, units);
      if (distanceKm != null) metrics.distanceKm = distanceKm;
      const cleanedMatch = matchFromDraft(match);
      if (cleanedMatch) metrics.match = cleanedMatch;
      if (sets?.length) metrics.sets = sets;
      if (bjj) metrics.bjj = bjj;
      if (meals?.length) metrics.meals = meals.filter((x) => x.name.trim());
      if (label?.trim()) metrics.label = label.trim();
      return { typeKey: l.typeKey, startedAt: startedAt.toISOString(), durationSec: Math.round(l.durationSec ?? 0), utcOffsetMinutes: -startedAt.getTimezoneOffset(), metrics, indoor: l.indoor };
    });
    batch.mutate({ items, brick: true }, { onSuccess: setResult });
  };

  if (result) {
    const xp = result.progress.xp.gained;
    const legsLine = t('a.brick.legs', { count: result.activities.length });
    const held = result.activities.some((a) => a.status !== 'accepted');
    return (
      <SessionPage
        header={{ typeKey: headerType, title: t('a.brick.done'), kicker: sessionKicker([legsLine]), pill: { label: tr('SAVED'), tone: colors.success }, onLeading: () => router.dismissAll() }}
        footer={<Button label={t('a.common.done')} onPress={() => router.dismissAll()} />}>
        <SummaryRing label={tr('XP EARNED')} value={xp > 0 ? `+${formatNumber(xp)}` : formatNumber(xp)} sub={legsLine} subTone={colors.success} tone={xp > 0 ? colors.success : colors.gold} />
        {/* One card for the whole session. A held leg is not shared until it is reviewed, as with a single session. */}
        {held ? <Notice tone="warning" title={t('a.form.heldTitle')}>{t('a.form.heldBody')}</Notice> : <BrickRecap activityIds={result.activities.map((a) => a.id)} xp={xp} />}
        <T variant="small" color={colors.textMuted} center>{t('a.brick.legsNote')}</T>
      </SessionPage>
    );
  }

  return (
    <SessionPage
      header={{
        typeKey: headerType,
        title: t('a.brick.title'),
        kicker: sessionKicker([t('a.brick.legs', { count: legs.length })]),
        pill: ready ? { label: tr('READY'), tone: colors.success } : { label: tr('{count} TO TIME', { count: legs.length - timed }), tone: colors.gold },
      }}
      footer={
        <EntryFooter missing={ready ? null : tr('Set a time for every leg to log the session.')}>
          <Button label={t('a.brick.submit')} icon="check" onPress={submit} loading={batch.isPending} disabled={!ready} />
        </EntryFooter>
      }>
      {batch.error ? <Notice tone="danger" title={errorMessage(batch.error)}>{apiError?.issues.length ? apiError.issues.map((i) => i.message).join(' ') : t('a.common.nothingSaved')}</Notice> : null}

      <SummaryRing
        size={200}
        label={tr('TOTAL TIME')}
        value={formatClock(total)}
        progress={legs.length ? timed / legs.length : 0}
        sub={legs.map((l) => name(l.typeKey)).join(' → ')}
        subTone={ready ? colors.success : colors.textMuted}
        tone={ready ? colors.success : colors.gold}
      />
      <T variant="tiny" color={colors.textMuted} center>{t('a.brick.subtitle')}</T>

      <SessionSection label={tr('Legs')}>
        {legs.map((l, index) => {
          const type = getActivityType(l.typeKey)!;
          const swim = l.typeKey === 'swimming' || l.typeKey === 'para_swimming';
          return (
            <Fragment key={l.id}>
              {index > 0 ? (
                <View style={styles.transition} accessible accessibilityLabel={tr('Transition, one minute')}>
                  <View style={styles.rule} />
                  <Text style={styles.transitionText}>{tr('TRANSITION · 1 MIN')}</Text>
                  <View style={styles.rule} />
                </View>
              ) : null}
              <EntryCard
                typeKey={l.typeKey}
                badge={index + 1}
                line={tr('Leg {n}', { n: index + 1 })}
                sheetTitle={tr('Leg {n}', { n: index + 1 })}
                sheet={
                  <>
                    <Field label={t('a.log.search')} value={query} onChangeText={setQuery} placeholder={t('a.log.searchPlaceholder')} autoCorrect={false} returnKeyType="search" style={{ marginBottom: space.md }} />
                    {ACTIVITY_GROUPS.filter((g) => g.category !== 'lifestyle').map((g) => {
                      const typesInGroup = ACTIVITY_TYPES.filter((t) => t.category === g.category && LEG_TYPES.has(t.key) && matches(t.name, t.key));
                      return typesInGroup.length ? (
                        <SheetGroup key={g.category} label={t(g.title)}>
                          {typesInGroup.map((t) => <Chip key={t.key} label={name(t.key)} icon={activityIcon(t.key)} selected={l.typeKey === t.key} onPress={() => changeType(l, t.key)} />)}
                        </SheetGroup>
                      ) : null;
                    })}
                  </>
                }
                durationSec={l.durationSec}
                onDuration={(v) => update(l.id, { durationSec: v })}
                showSeconds
                distance={l.distance}
                distanceUnit={swim ? units.swim : units.distance}
                onDistance={type.fields.includes('distance') ? (v) => update(l.id, { distance: v }) : undefined}
                onRemove={legs.length > 2 ? () => setLegs(legs.filter((x) => x.id !== l.id)) : undefined}
                removeLabel={tr('Remove leg {n}', { n: index + 1 })}
                error={badIndex === index}>
                {INDOOR_TYPES.has(l.typeKey) ? (
                  <Row gap={space.xs} style={{ marginTop: space.md }}>
                    <Chip label={swim ? tr('Open water') : tr('Outdoor')} selected={!l.indoor} onPress={() => update(l.id, { indoor: false })} />
                    <Chip label={swim ? t('a.common.pool') : t('a.common.indoor')} selected={l.indoor} onPress={() => update(l.id, { indoor: true })} />
                  </Row>
                ) : null}
                <View style={{ marginTop: space.md }}>
                  <ActivityFieldsEditor
                    typeKey={l.typeKey}
                    units={units}
                    // Distance is already the leg's own tile/sheet above; skip the editor's duplicate field.
                    metrics={l.metrics}
                    onMetricsChange={(m) => update(l.id, { metrics: m })}
                  />
                </View>
              </EntryCard>
            </Fragment>
          );
        })}
      </SessionSection>
      {legs.length < 6 ? <Button label={t('a.brick.addLeg')} icon="plus" variant="secondary" onPress={() => { setLegs([...legs, newLeg(nextId, 'running')]); setNextId(nextId + 1); }} /> : null}

      <SessionSection label={t('a.brick.finished')}>
        <Row gap={space.xs} style={{ flexWrap: 'wrap', paddingHorizontal: space.sm }}>
          {([[10, 'a.brick.justNow'], [60, 'a.brick.hourAgo'], [180, 'a.brick.earlier']] as const).map(([m, label]) => <Chip key={m} label={t(label)} selected={endedMinutesAgo === m} onPress={() => setEndedMinutesAgo(m)} />)}
        </Row>
      </SessionSection>
    </SessionPage>
  );
}

const styles = StyleSheet.create({
  transition: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingVertical: space.sm, paddingHorizontal: space.lg },
  rule: { flex: 1, height: StyleSheet.hairlineWidth, backgroundColor: colors.lineStrong },
  transitionText: { fontSize: 10, fontWeight: '600', letterSpacing: 1.5, color: colors.textFaint },
});
