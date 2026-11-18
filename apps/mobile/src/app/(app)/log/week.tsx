import { ACTIVITY_TYPES, getActivityType } from '@ascensis/engine';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { ApiError, errorMessage } from '@/api/client';
import { useActivities } from '@/api/hooks';
import { useLogBatch, type BatchItem, type BatchResponse } from '@/api/training';
import { activityIcon, Button, Card, Chip, DurationField, Icon, Notice, NumberField, Row, Screen, T } from '@/components/ui';
import { formatDate, formatNumber } from '@/lib/format';
import { parseDistance, useUnits } from '@/lib/units';
import { useT } from '@/lib/i18n';
import { colors, space } from '@/theme';

/** Sessions that fit a quick weekly sheet: timed training and sport. */
const WEEK_TYPES = ACTIVITY_TYPES.filter((t) => t.category !== 'lifestyle' && t.requiresDuration);
const DISTANCE_TYPES = new Set(WEEK_TYPES.filter((t) => t.fields.includes('distance') && t.key !== 'swimming').map((t) => t.key));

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

  const ready = rows.length > 0 && rows.every((r) => (r.durationSec ?? 0) > 0);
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
    return (
      <Screen title={t('a.week.done')} back="close">
        <Card accent={colors.gold} style={{ alignItems: 'center', paddingVertical: space.xl }}>
          <Icon name="check" size={36} color={colors.gold} />
          <T variant="heading" style={{ marginTop: space.sm }}>{t('a.week.recorded', { count: result.activities.length })}</T>
          <T variant="number" color={result.progress.xp.gained > 0 ? colors.gold : colors.textMuted} style={{ marginTop: space.sm }}>+{formatNumber(result.progress.xp.gained)} XP</T>
          {result.activities.some((a) => a.status === 'flagged') ? <T variant="small" style={{ marginTop: space.sm }}>{t('a.week.flagged')}</T> : null}
        </Card>
        <Button label={t('a.common.done')} onPress={() => router.dismissAll()} style={{ marginTop: space.xl }} />
      </Screen>
    );
  }

  return (
    <Screen title={t('a.week.title')} subtitle={t('a.week.subtitle')} back="close" glow={false} footer={<Button label={t('a.week.submit', { count: rows.length })} onPress={submit} loading={batch.isPending} disabled={!ready} />}>
      {batch.error ? (
        <Notice tone="danger" title={errorMessage(batch.error)}>
          {apiError?.issues.length ? apiError.issues.map((i) => i.message).join(' ') : t('a.week.fixEntry')}
        </Notice>
      ) : null}
      {rows.map((r, index) => {
        const type = getActivityType(r.typeKey);
        return (
          <Card key={r.id} accent={badIndex === index ? colors.danger : undefined} style={{ marginBottom: space.md }}>
            <Row style={{ justifyContent: 'space-between', marginBottom: space.sm }}>
              <Row gap={space.sm}><Icon name={activityIcon(r.typeKey)} color={colors.gold} /><T variant="heading">{type?.name ?? r.typeKey}</T></Row>
              <Button label={t('a.common.remove')} variant="ghost" small onPress={() => setRows(rows.filter((x) => x.id !== r.id))} />
            </Row>
            <T variant="label" style={{ marginBottom: space.xs }}>{t('a.week.day')}</T>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.xs, marginBottom: space.md }}>
              {[0, 1, 2, 3, 4, 5, 6].map((d) => <Chip key={d} label={d === 0 ? t('a.common.today') : d === 1 ? t('a.common.yesterday') : formatDate(dateFor(d))} selected={r.daysAgo === d} onPress={() => update(r.id, { daysAgo: d })} />)}
            </View>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.xs, marginBottom: space.md }}>
              {recentTypes.map((k) => <Chip key={k} label={getActivityType(k)?.name ?? k} icon={activityIcon(k)} selected={r.typeKey === k} onPress={() => update(r.id, { typeKey: k })} />)}
            </View>
            <DurationField label={t('a.common.duration')} seconds={r.durationSec} onChange={(v) => update(r.id, { durationSec: v })} showSeconds={false} />
            {DISTANCE_TYPES.has(r.typeKey) ? <NumberField label={t('a.common.distanceOptional')} unit={units.distance} value={r.distance} onChange={(v) => update(r.id, { distance: v })} /> : null}
            <Row gap={space.xs} style={{ flexWrap: 'wrap' }}>
              {['07:00', '12:00', '18:00'].map((slot) => <Chip key={slot} label={slot === '07:00' ? t('a.week.morning') : slot === '12:00' ? t('a.week.midday') : t('a.week.evening')} selected={r.time === slot} onPress={() => update(r.id, { time: slot })} />)}
            </Row>
            {r.daysAgo < 6 ? <Button label={t('a.week.sameAgain')} icon="refresh" variant="ghost" small onPress={() => add(r)} style={{ alignSelf: 'flex-start', marginTop: space.sm }} /> : null}
          </Card>
        );
      })}
      <Button label={t('a.week.add')} icon="plus" variant="secondary" onPress={() => add()} />
      <T variant="tiny" style={{ marginTop: space.md }}>{t('a.week.note', { unit: units.distance })}</T>
    </Screen>
  );
}
