import { ACTIVITY_TYPES, getActivityType } from '@ascensis/engine';
import { router } from 'expo-router';
import { Fragment, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { ApiError, errorMessage } from '@/api/client';
import { useLogBatch, type BatchItem, type BatchResponse } from '@/api/training';
import { EntryCard, EntryFooter, SheetGroup } from '@/components/session/EntryCard';
import { sessionKicker, SessionPage, SessionSection, SummaryRing } from '@/components/session/SessionKit';
import { activityIcon, Button, Chip, Notice, Row, T, Text } from '@/components/ui';
import { formatClock, formatNumber } from '@/lib/format';
import { parseDistance, parseSwim, useUnits } from '@/lib/units';
import { tr, useT } from '@/lib/i18n';
import { colors, space } from '@/theme';

const LEG_TYPES = ['swimming', 'cycling', 'running', 'rowing', 'walking', 'strength_training', 'wod'].filter((k) => ACTIVITY_TYPES.some((t) => t.key === k));
/** Legs that can be indoors (a pool for the swim). */
const INDOOR_TYPES = new Set(['swimming', 'cycling', 'running']);

interface Leg {
  id: number;
  typeKey: string;
  durationSec: number | null;
  distance: number | null;
  indoor: boolean;
}

/**
 * Brick / multi-sport session (A6, D08): the legs are saved as separate
 * activities (each keeps its own evidence) but share a session group, so a
 * swim-bike-run is paid as one session rather than three.
 */
export default function BrickSession() {
  const { t } = useT();
  const units = useUnits();
  const [legs, setLegs] = useState<Leg[]>([
    { id: 1, typeKey: 'swimming', durationSec: null, distance: null, indoor: false },
    { id: 2, typeKey: 'cycling', durationSec: null, distance: null, indoor: false },
    { id: 3, typeKey: 'running', durationSec: null, distance: null, indoor: false },
  ]);
  const [nextId, setNextId] = useState(4);
  const [endedMinutesAgo, setEndedMinutesAgo] = useState(10);
  const [result, setResult] = useState<BatchResponse | null>(null);
  const batch = useLogBatch();
  const apiError = batch.error instanceof ApiError ? batch.error : null;
  const badIndex = (apiError?.body as { itemIndex?: number } | undefined)?.itemIndex;

  const update = (id: number, patch: Partial<Leg>) => setLegs(legs.map((l) => (l.id === id ? { ...l, ...patch } : l)));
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
      const metrics: Record<string, unknown> = {};
      if (l.distance) metrics.distanceKm = l.typeKey === 'swimming' ? parseSwim(l.distance, units.swim) / 1000 : parseDistance(l.distance, units.distance);
      return { typeKey: l.typeKey, startedAt: startedAt.toISOString(), durationSec: Math.round(l.durationSec ?? 0), utcOffsetMinutes: -startedAt.getTimezoneOffset(), metrics, indoor: l.indoor };
    });
    batch.mutate({ items, brick: true }, { onSuccess: setResult });
  };

  if (result) {
    const xp = result.progress.xp.gained;
    const legsLine = t('a.brick.legs', { count: result.activities.length });
    return (
      <SessionPage
        header={{ typeKey: headerType, title: t('a.brick.done'), kicker: sessionKicker([legsLine]), pill: { label: tr('SAVED'), tone: colors.success }, onLeading: () => router.dismissAll() }}
        footer={<Button label={t('a.common.done')} onPress={() => router.dismissAll()} />}>
        <SummaryRing label={tr('XP EARNED')} value={`+${formatNumber(xp)}`} sub={legsLine} subTone={colors.success} tone={xp > 0 ? colors.success : colors.gold} />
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
          const swim = l.typeKey === 'swimming';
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
                  <SheetGroup label={tr('Sport')}>
                    {LEG_TYPES.map((k) => <Chip key={k} label={name(k)} icon={activityIcon(k)} selected={l.typeKey === k} onPress={() => update(l.id, { typeKey: k, distance: null, indoor: false })} />)}
                  </SheetGroup>
                }
                durationSec={l.durationSec}
                onDuration={(v) => update(l.id, { durationSec: v })}
                showSeconds
                distance={l.distance}
                distanceUnit={swim ? units.swim : units.distance}
                onDistance={getActivityType(l.typeKey)?.fields.includes('distance') ? (v) => update(l.id, { distance: v }) : undefined}
                onRemove={legs.length > 2 ? () => setLegs(legs.filter((x) => x.id !== l.id)) : undefined}
                removeLabel={tr('Remove leg {n}', { n: index + 1 })}
                error={badIndex === index}>
                {INDOOR_TYPES.has(l.typeKey) ? (
                  <Row gap={space.xs} style={{ marginTop: space.md }}>
                    <Chip label={swim ? tr('Open water') : tr('Outdoor')} selected={!l.indoor} onPress={() => update(l.id, { indoor: false })} />
                    <Chip label={swim ? t('a.common.pool') : t('a.common.indoor')} selected={l.indoor} onPress={() => update(l.id, { indoor: true })} />
                  </Row>
                ) : null}
              </EntryCard>
            </Fragment>
          );
        })}
      </SessionSection>
      {legs.length < 6 ? <Button label={t('a.brick.addLeg')} icon="plus" variant="secondary" onPress={() => { setLegs([...legs, { id: nextId, typeKey: 'running', durationSec: null, distance: null, indoor: false }]); setNextId(nextId + 1); }} /> : null}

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
