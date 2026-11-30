import { ACTIVITY_TYPES, getActivityType } from '@ascensis/engine';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { ApiError, errorMessage } from '@/api/client';
import { useActivities } from '@/api/hooks';
import { useLogBatch, type BatchItem, type BatchResponse } from '@/api/training';
import { EntryCard, EntryFooter, SheetGroup } from '@/components/session/EntryCard';
import { sessionKicker, SessionPage, SessionSection, SummaryRing } from '@/components/session/SessionKit';
import { activityIcon, Button, Chip, Notice, T } from '@/components/ui';
import { formatClock, formatDate, formatNumber } from '@/lib/format';
import { parseDistance, useUnits } from '@/lib/units';
import { tr, useT } from '@/lib/i18n';
import { colors, space } from '@/theme';

/** Sessions that fit a quick weekly sheet: timed training and sport. */
const WEEK_TYPES = ACTIVITY_TYPES.filter((t) => t.category !== 'lifestyle' && t.requiresDuration);
const DISTANCE_TYPES = new Set(WEEK_TYPES.filter((t) => t.fields.includes('distance') && t.key !== 'swimming').map((t) => t.key));
const SLOTS = ['07:00', '12:00', '18:00'] as const;

interface WeekRow {
  id: number;
  daysAgo: number;
  typeKey: string;
  durationSec: number | null;
  distance: number | null;
  time: string;
}

const pad = (n: number) => String(n).padStart(2, '0');
const dateFor = (daysAgo: number) => {
  const d = new Date(Date.now() - daysAgo * 86_400_000);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

/**
 * "Log the week" (A6, H02/D09): several past sessions in one sheet, each a
 * day, a type and a duration. "Same again" copies a row to the previous day.
 * Everything here is inside the 7-day XP window.
 */
export default function LogTheWeek() {
  const units = useUnits();
  const { t } = useT();
  const recent = useActivities();
  const recentTypes = useMemo(() => {
    const keys = [...new Set((recent.data?.items ?? []).map((a) => a.typeKey))].filter((k) => WEEK_TYPES.some((t) => t.key === k));
    return keys.length ? keys.slice(0, 6) : ['running', 'strength_training', 'cycling', 'walking'];
  }, [recent.data]);
  const [rows, setRows] = useState<WeekRow[]>([{ id: 1, daysAgo: 1, typeKey: recentTypes[0] ?? 'running', durationSec: null, distance: null, time: '18:00' }]);
  const [nextId, setNextId] = useState(2);
  const [result, setResult] = useState<BatchResponse | null>(null);
  const batch = useLogBatch();
  const apiError = batch.error instanceof ApiError ? batch.error : null;
  const badIndex = (apiError?.body as { itemIndex?: number } | undefined)?.itemIndex;

  const update = (id: number, patch: Partial<WeekRow>) => setRows(rows.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  const add = (from?: WeekRow) => {
    const daysAgo = from ? Math.min(6, from.daysAgo + 1) : Math.min(6, (rows[rows.length - 1]?.daysAgo ?? 0) + 1);
    setRows([...rows, { ...(from ?? { typeKey: recentTypes[0] ?? 'running', durationSec: null, distance: null, time: '18:00' }), id: nextId, daysAgo }]);
    setNextId(nextId + 1);
  };

  const dayLabel = (d: number) => (d === 0 ? t('a.common.today') : d === 1 ? t('a.common.yesterday') : formatDate(dateFor(d)));
  const slotLabel = (slot: string) => (slot === '07:00' ? t('a.week.morning') : slot === '12:00' ? t('a.week.midday') : t('a.week.evening'));
  const timed = rows.filter((r) => (r.durationSec ?? 0) > 0).length;
  const total = rows.reduce((s, r) => s + (r.durationSec ?? 0), 0);
  const distance = rows.reduce((s, r) => s + (r.distance && DISTANCE_TYPES.has(r.typeKey) ? r.distance : 0), 0);
  const ready = rows.length > 0 && timed === rows.length;
  const headerType = recentTypes[0] ?? 'running';

  const submit = () => {
    const items: BatchItem[] = rows.map((r) => {
      const [h, m] = r.time.split(':').map(Number);
      const day = new Date(`${dateFor(r.daysAgo)}T12:00:00`);
      const startedAt = new Date(day.getFullYear(), day.getMonth(), day.getDate(), h ?? 18, m ?? 0);
      const metrics: Record<string, unknown> = {};
      if (r.distance && DISTANCE_TYPES.has(r.typeKey)) metrics.distanceKm = parseDistance(r.distance, units.distance);
      return { typeKey: r.typeKey, startedAt: startedAt.toISOString(), durationSec: Math.round(r.durationSec ?? 0), utcOffsetMinutes: -startedAt.getTimezoneOffset(), metrics };
    });
    batch.mutate({ items }, { onSuccess: setResult });
  };

  if (result) {
    const xp = result.progress.xp.gained;
    const recorded = t('a.week.recorded', { count: result.activities.length });
    return (
      <SessionPage
        header={{ typeKey: headerType, title: t('a.week.done'), kicker: sessionKicker([recorded]), pill: { label: tr('SAVED'), tone: colors.success }, onLeading: () => router.dismissAll() }}
        footer={<Button label={t('a.common.done')} onPress={() => router.dismissAll()} />}>
        <SummaryRing label={tr('XP EARNED')} value={`+${formatNumber(xp)}`} sub={recorded} subTone={colors.success} tone={xp > 0 ? colors.success : colors.gold} />
        {result.activities.some((a) => a.status === 'flagged') ? <Notice tone="warning">{t('a.week.flagged')}</Notice> : null}
      </SessionPage>
    );
  }

  const ringSub = ready
    ? [rows.length === 1 ? tr('1 session') : tr('{count} sessions', { count: rows.length }), distance ? `${formatNumber(Math.round(distance * 10) / 10)} ${units.distance}` : null].filter(Boolean).join(' · ')
    : tr('{timed} of {count} timed', { timed, count: rows.length });

  return (
    <SessionPage
      header={{
        typeKey: headerType,
        title: t('a.week.title'),
        kicker: sessionKicker([tr('Last 7 days'), tr('Earns XP')]),
        pill: ready ? { label: tr('READY'), tone: colors.success } : { label: tr('{count} TO TIME', { count: rows.length - timed }), tone: colors.gold },
      }}
      footer={
        <EntryFooter missing={ready ? null : tr('Set a time for every session to log them.')}>
          <Button label={rows.length === 1 ? tr('Log 1 session') : tr('Log {count} sessions', { count: rows.length })} icon="check" onPress={submit} loading={batch.isPending} disabled={!ready} />
        </EntryFooter>
      }>
      {batch.error ? (
        <Notice tone="danger" title={errorMessage(batch.error)}>
          {apiError?.issues.length ? apiError.issues.map((i) => i.message).join(' ') : t('a.week.fixEntry')}
        </Notice>
      ) : null}

      <SummaryRing size={200} label={tr('TOTAL TIME')} value={formatClock(total)} progress={rows.length ? timed / rows.length : 0} sub={ringSub} subTone={ready ? colors.success : colors.textMuted} tone={ready ? colors.success : colors.gold} />

      <SessionSection label={tr('Sessions')}>
        <View style={{ gap: space.md }}>
          {rows.map((r, index) => (
            <EntryCard
              key={r.id}
              typeKey={r.typeKey}
              line={`${dayLabel(r.daysAgo)} · ${slotLabel(r.time)}`}
              sheetTitle={tr('Session {n}', { n: index + 1 })}
              sheet={
                <>
                  <SheetGroup label={tr('Sport')}>
                    {[...new Set([r.typeKey, ...recentTypes])].map((k) => <Chip key={k} label={tr(getActivityType(k)?.name ?? k)} icon={activityIcon(k)} selected={r.typeKey === k} onPress={() => update(r.id, { typeKey: k })} />)}
                  </SheetGroup>
                  <SheetGroup label={t('a.week.day')}>
                    {[0, 1, 2, 3, 4, 5, 6].map((d) => <Chip key={d} label={dayLabel(d)} selected={r.daysAgo === d} onPress={() => update(r.id, { daysAgo: d })} />)}
                  </SheetGroup>
                  <SheetGroup label={tr('Time of day')}>
                    {SLOTS.map((slot) => <Chip key={slot} label={slotLabel(slot)} selected={r.time === slot} onPress={() => update(r.id, { time: slot })} />)}
                  </SheetGroup>
                </>
              }
              durationSec={r.durationSec}
              onDuration={(v) => update(r.id, { durationSec: v })}
              distance={r.distance}
              distanceUnit={units.distance}
              onDistance={DISTANCE_TYPES.has(r.typeKey) ? (v) => update(r.id, { distance: v }) : undefined}
              onRemove={rows.length > 1 ? () => setRows(rows.filter((x) => x.id !== r.id)) : undefined}
              removeLabel={tr('Remove session {n}', { n: index + 1 })}
              error={badIndex === index}>
              {r.daysAgo < 6 ? <Button label={t('a.week.sameAgain')} icon="copy" variant="ghost" small onPress={() => add(r)} style={{ alignSelf: 'flex-start', marginTop: space.sm }} /> : null}
            </EntryCard>
          ))}
        </View>
      </SessionSection>
      <Button label={t('a.week.add')} icon="plus" variant="secondary" onPress={() => add()} />
      <T variant="tiny" color={colors.textMuted} center>{t('a.week.note', { unit: units.distance })}</T>
    </SessionPage>
  );
}
