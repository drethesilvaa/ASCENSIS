import { ACTIVITY_TYPES, getActivityType } from '@ascensis/engine';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { ApiError, errorMessage } from '@/api/client';
import { useActivities } from '@/api/hooks';
import { useLogBatch, type BatchItem, type BatchResponse } from '@/api/training';
import { cleanBjj } from '@/components/game/BjjEditor';
import { WeekRecap } from '@/components/game/GroupRecap';
import { unlockedTrophies } from '@/components/share/group';
import { matchFromDraft } from '@/components/game/MatchFields';
import { ActivityFieldsEditor, distanceDraftToKm, metricsHaveContent, type ActivityMetricsDraft } from '@/components/session/ActivityFields';
import { EntryCard, EntryFooter, SheetGroup } from '@/components/session/EntryCard';
import { sessionKicker, SessionPage, SessionSection, SummaryRing } from '@/components/session/SessionKit';
import { activityIcon, Button, Chip, DurationField, Field, Notice, T } from '@/components/ui';
import { ACTIVITY_GROUPS, matchesQuery } from '@/lib/activityPicker';
import { formatDate, formatNumber } from '@/lib/format';
import { useUnits } from '@/lib/units';
import { tr, useT } from '@/lib/i18n';
import { colors, space } from '@/theme';

const SLOTS = ['07:00', '12:00', '18:00'] as const;
/** Matches batchActivitiesSchema.items.max(21) in activities.schemas.ts. */
const MAX_ROWS = 21;

interface WeekRow {
  id: number;
  daysAgo: number;
  typeKey: string;
  time: string;
  durationSec: number | null;
  distance: number | null;
  metrics: ActivityMetricsDraft;
}

const pad = (n: number) => String(n).padStart(2, '0');
const dateFor = (daysAgo: number) => {
  const d = new Date(Date.now() - daysAgo * 86_400_000);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

/** Whether this row has enough to be logged: a duration for timed types, the type's own minimum otherwise. */
const rowReady = (row: WeekRow): boolean => {
  const type = getActivityType(row.typeKey);
  if (!type) return false;
  if (type.requiresDuration) return (row.durationSec ?? 0) > 0;
  return metricsHaveContent(row.typeKey, row.metrics);
};

/** Same sport, day and time-of-day: the cheap, exact pre-check for what the server's 36h duplicate window would also catch. */
const duplicateKey = (row: WeekRow) => `${row.typeKey}|${dateFor(row.daysAgo)}|${row.time}`;

/**
 * "Log the week" (A6, H02/D09): several past sessions in one sheet, each a
 * day, a type and the same fields the single-event screen offers for that
 * type. "Same again" copies a row to the previous day. Everything here is
 * inside the 7-day XP window. Left out on purpose: splits, photos, live GPS
 * recording, friend tagging and coach workouts — the batch endpoint doesn't
 * take them, and none fit a sheet of past sessions.
 */
export default function LogTheWeek() {
  const units = useUnits();
  const { t } = useT();
  const recent = useActivities();
  const [query, setQuery] = useState('');
  const needle = query.trim().toLowerCase();
  const recentTypes = useMemo(() => {
    const keys = [...new Set((recent.data?.items ?? []).map((a) => a.typeKey))].filter((k) => ACTIVITY_TYPES.some((t) => t.key === k));
    return keys.length ? keys.slice(0, 6) : ['running', 'strength_training', 'cycling', 'walking'];
  }, [recent.data]);
  // The sport picker's sections, filtered by the search field once (not per row): only `selected`/`onPress` differ between rows.
  const typeGroups = useMemo(
    () => ACTIVITY_GROUPS.map((g) => ({ ...g, types: ACTIVITY_TYPES.filter((t) => t.category === g.category && matchesQuery(needle, t.name, t.key)) })).filter((g) => g.types.length),
    [needle],
  );
  const recentMatches = useMemo(() => recentTypes.filter((k) => matchesQuery(needle, getActivityType(k)?.name ?? k, k)), [needle, recentTypes]);
  const [rows, setRows] = useState<WeekRow[]>([{ id: 1, daysAgo: 1, typeKey: recentTypes[0] ?? 'running', time: '18:00', durationSec: null, distance: null, metrics: {} }]);
  const [nextId, setNextId] = useState(2);
  const [result, setResult] = useState<BatchResponse | null>(null);
  /** What was sent, in the order the response lists it: the week card is built from it. */
  const [sent, setSent] = useState<BatchItem[]>([]);
  const [dupWarning, setDupWarning] = useState(false);
  const batch = useLogBatch();
  const apiError = batch.error instanceof ApiError ? batch.error : null;
  const badIndex = (apiError?.body as { itemIndex?: number } | undefined)?.itemIndex;
  const atCap = rows.length >= MAX_ROWS;

  const update = (id: number, patch: Partial<WeekRow>) => setRows(rows.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  const add = (from?: WeekRow) => {
    if (atCap) return;
    const daysAgo = from ? Math.min(6, from.daysAgo + 1) : Math.min(6, (rows[rows.length - 1]?.daysAgo ?? 0) + 1);
    setRows([...rows, { ...(from ?? { typeKey: recentTypes[0] ?? 'running', time: '18:00', durationSec: null, distance: null, metrics: {} }), id: nextId, daysAgo }]);
    setNextId(nextId + 1);
  };
  const changeType = (row: WeekRow, typeKey: string) => {
    // A new type starts its fields fresh: a sets list or meals from the old sport rarely apply to the new one.
    update(row.id, { typeKey, metrics: {}, distance: null });
  };

  const dayLabel = (d: number) => (d === 0 ? t('a.common.today') : d === 1 ? t('a.common.yesterday') : formatDate(dateFor(d)));
  const slotLabel = (slot: string) => (slot === '07:00' ? t('a.week.morning') : slot === '12:00' ? t('a.week.midday') : t('a.week.evening'));
  const ready = rows.length > 0 && rows.every(rowReady);
  const readyCount = rows.filter(rowReady).length;
  const headerType = recentTypes[0] ?? 'running';

  const dupIndices = useMemo(() => {
    const byKey = new Map<string, number[]>();
    rows.forEach((r, i) => {
      const k = duplicateKey(r);
      byKey.set(k, [...(byKey.get(k) ?? []), i]);
    });
    const dupes = new Set<number>();
    for (const indices of byKey.values()) if (indices.length > 1) indices.forEach((i) => dupes.add(i));
    return dupes;
  }, [rows]);

  const submit = () => {
    if (dupIndices.size > 0) return setDupWarning(true);
    setDupWarning(false);
    const items: BatchItem[] = rows.map((r) => {
      const [h, m] = r.time.split(':').map(Number);
      const day = new Date(`${dateFor(r.daysAgo)}T12:00:00`);
      const startedAt = new Date(day.getFullYear(), day.getMonth(), day.getDate(), h ?? 18, m ?? 0);
      const { sets, bjj, meals, label, rounds, match, ...rest } = r.metrics;
      const metrics: Record<string, unknown> = { ...rest };
      const distanceKm = distanceDraftToKm(r.typeKey, r.distance, units);
      if (distanceKm != null) metrics.distanceKm = distanceKm;
      const cleanedMatch = matchFromDraft(match);
      if (cleanedMatch) metrics.match = cleanedMatch;
      if (sets?.length) metrics.sets = sets;
      if (bjj) {
        // A roll count the athlete never types: it always matches the rolls logged, the same way the single-event form and a later roll edit (activities.service.ts's setBjj) derive it.
        const cleaned = cleanBjj(bjj);
        metrics.bjj = cleaned;
        metrics.rounds = cleaned.rolls?.length || rounds || undefined;
      } else if (rounds != null) metrics.rounds = rounds;
      if (meals?.length) metrics.meals = meals.filter((x) => x.name.trim());
      if (label?.trim()) metrics.label = label.trim();
      return { typeKey: r.typeKey, startedAt: startedAt.toISOString(), durationSec: Math.round(r.durationSec ?? 0), utcOffsetMinutes: -startedAt.getTimezoneOffset(), metrics };
    });
    batch.mutate({ items }, { onSuccess: (r) => { setSent(items); setResult(r); } });
  };

  if (result) {
    const xp = result.progress.xp.gained;
    const recorded = t('a.week.recorded', { count: result.activities.length });
    const trophies = unlockedTrophies(result.progress.events);
    // Held sessions stay off the card until they are reviewed. The response lists the activities in the order they were sent.
    const sessions = sent.flatMap((item, i) => (result.activities[i]?.status === 'accepted' ? [{ typeKey: item.typeKey, startedAt: item.startedAt, durationSec: item.durationSec, distanceKm: item.metrics.distanceKm as number | undefined, caloriesKcal: item.metrics.caloriesKcal as number | undefined }] : []));
    return (
      <SessionPage
        header={{ typeKey: headerType, title: t('a.week.done'), kicker: sessionKicker([recorded]), pill: { label: tr('SAVED'), tone: colors.success }, onLeading: () => router.dismissAll() }}
        footer={<Button label={t('a.common.done')} onPress={() => router.dismissAll()} />}>
        <SummaryRing label={tr('XP EARNED')} value={xp > 0 ? `+${formatNumber(xp)}` : formatNumber(xp)} sub={recorded} subTone={colors.success} tone={xp > 0 ? colors.success : colors.gold} />
        {result.activities.some((a) => a.status === 'flagged') ? <Notice tone="warning">{t('a.week.flagged')}</Notice> : null}
        {sessions.length ? <WeekRecap sessions={sessions} trophies={trophies} xp={xp} /> : null}
      </SessionPage>
    );
  }

  const ringSub = ready ? (rows.length === 1 ? tr('1 session') : tr('{count} sessions', { count: rows.length })) : tr('{ready} of {count} ready', { ready: readyCount, count: rows.length });

  return (
    <SessionPage
      header={{
        typeKey: headerType,
        title: t('a.week.title'),
        kicker: sessionKicker([tr('Last 7 days'), tr('Earns XP')]),
        pill: ready ? { label: tr('READY'), tone: colors.success } : { label: tr('{count} TO GO', { count: rows.length - readyCount }), tone: colors.gold },
      }}
      footer={
        <EntryFooter missing={ready ? null : tr('Finish every session to log them.')}>
          <Button label={rows.length === 1 ? tr('Log 1 session') : tr('Log {count} sessions', { count: rows.length })} icon="check" onPress={submit} loading={batch.isPending} disabled={!ready} />
        </EntryFooter>
      }>
      {batch.error ? (
        <Notice tone="danger" title={errorMessage(batch.error)}>
          {apiError?.issues.length ? apiError.issues.map((i) => i.message).join(' ') : t('a.week.fixEntry')}
        </Notice>
      ) : null}
      {dupWarning && dupIndices.size > 0 ? <Notice tone="danger">{t('a.week.duplicateRows')}</Notice> : null}

      <SummaryRing size={200} label={tr('SESSIONS')} value={String(readyCount)} progress={rows.length ? readyCount / rows.length : 0} sub={ringSub} subTone={ready ? colors.success : colors.textMuted} tone={ready ? colors.success : colors.gold} />

      <SessionSection label={tr('Sessions')}>
        <View style={{ gap: space.md }}>
          {rows.map((r, index) => {
            const type = getActivityType(r.typeKey)!;
            return (
              <EntryCard
                key={r.id}
                typeKey={r.typeKey}
                line={`${dayLabel(r.daysAgo)} · ${slotLabel(r.time)}`}
                sheetTitle={tr('Session {n}', { n: index + 1 })}
                hideDurationGrid
                durationSec={r.durationSec}
                onDuration={() => {}}
                sheet={
                  <>
                    <Field label={t('a.log.search')} value={query} onChangeText={setQuery} placeholder={t('a.log.searchPlaceholder')} autoCorrect={false} returnKeyType="search" style={{ marginBottom: space.md }} />
                    {recentMatches.length ? (
                      <SheetGroup label={tr('Recent')}>
                        {recentMatches.map((k) => <Chip key={k} label={tr(getActivityType(k)?.name ?? k)} icon={activityIcon(k)} selected={r.typeKey === k} onPress={() => changeType(r, k)} />)}
                      </SheetGroup>
                    ) : null}
                    {typeGroups.map((g) => (
                      <SheetGroup key={g.category} label={t(g.title)}>
                        {g.types.map((gt) => <Chip key={gt.key} label={tr(gt.name)} icon={activityIcon(gt.key)} selected={r.typeKey === gt.key} onPress={() => changeType(r, gt.key)} />)}
                      </SheetGroup>
                    ))}
                    <SheetGroup label={t('a.week.day')}>
                      {[0, 1, 2, 3, 4, 5, 6].map((d) => <Chip key={d} label={dayLabel(d)} selected={r.daysAgo === d} onPress={() => update(r.id, { daysAgo: d })} />)}
                    </SheetGroup>
                    <SheetGroup label={tr('Time of day')}>
                      {SLOTS.map((slot) => <Chip key={slot} label={slotLabel(slot)} selected={r.time === slot} onPress={() => update(r.id, { time: slot })} />)}
                    </SheetGroup>
                  </>
                }
                onRemove={rows.length > 1 ? () => setRows(rows.filter((x) => x.id !== r.id)) : undefined}
                removeLabel={tr('Remove session {n}', { n: index + 1 })}
                error={badIndex === index || dupIndices.has(index)}>
                {type.requiresDuration ? (
                  <DurationField label={tr('Duration')} seconds={r.durationSec} onChange={(v) => update(r.id, { durationSec: v })} />
                ) : null}
                <ActivityFieldsEditor
                  typeKey={r.typeKey}
                  units={units}
                  distance={r.distance}
                  onDistanceChange={type.fields.includes('distance') ? (v) => update(r.id, { distance: v }) : undefined}
                  metrics={r.metrics}
                  onMetricsChange={(m) => update(r.id, { metrics: m })}
                />
                {r.daysAgo < 6 ? <Button label={t('a.week.sameAgain')} icon="copy" variant="ghost" small onPress={() => add(r)} disabled={atCap} style={{ alignSelf: 'flex-start', marginTop: space.sm }} /> : null}
              </EntryCard>
            );
          })}
        </View>
      </SessionSection>
      <Button label={t('a.week.add')} icon="plus" variant="secondary" onPress={() => add()} disabled={atCap} />
      {atCap ? <T variant="tiny" color={colors.gold} center>{t('a.week.maxReached', { max: MAX_ROWS })}</T> : null}
      <T variant="tiny" color={colors.textMuted} center>{t('a.week.note', { unit: units.distance })}</T>
    </SessionPage>
  );
}
