import { ACTIVITY_TYPES, getActivityType } from '@ascensis/engine';
import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { ApiError, errorMessage } from '@/api/client';
import { useLogBatch, type BatchItem, type BatchResponse } from '@/api/training';
import { activityIcon, Button, Card, Chip, DurationField, Icon, Notice, NumberField, Row, Screen, Section, T, Toggle } from '@/components/ui';
import { formatNumber } from '@/lib/format';
import { parseDistance, parseSwim, useUnits } from '@/lib/units';
import { colors, space } from '@/theme';

const LEG_TYPES = ['swimming', 'cycling', 'running', 'rowing', 'walking', 'strength_training', 'wod'].filter((k) => ACTIVITY_TYPES.some((t) => t.key === k));

interface Leg {
  id: number;
  typeKey: string;
  durationSec: number | null;
  distance: number | null;
  indoor: boolean;
}

/**
 * Brick / multi-sport session (A6, D08): the legs are saved as separate
 * activities — each keeps its own evidence — but share a session group, so a
 * swim-bike-run is paid as one session rather than three.
 */
export default function BrickSession() {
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

  const update = (id: number, patch: Partial<Leg>) => setLegs(legs.map((l) => (l.id === id ? { ...l, ...patch } : l)));
  const total = legs.reduce((s, l) => s + (l.durationSec ?? 0), 0);
  const ready = legs.length >= 2 && legs.every((l) => (l.durationSec ?? 0) > 0);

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
    return (
      <Screen title="Brick logged" back="close">
        <Card accent={colors.gold} style={{ alignItems: 'center', paddingVertical: space.xl }}>
          <Icon name="bolt" size={36} color={colors.gold} />
          <T variant="heading" style={{ marginTop: space.sm }}>{result.activities.length} legs, one session</T>
          <T variant="number" color={colors.gold} style={{ marginTop: space.sm }}>+{formatNumber(result.progress.xp.gained)} XP</T>
          <T variant="small" style={{ marginTop: space.sm }}>Each leg counts toward its own records and attributes.</T>
        </Card>
        <Button label="Done" onPress={() => router.dismissAll()} style={{ marginTop: space.xl }} />
      </Screen>
    );
  }

  return (
    <Screen title="Brick / multi-sport" subtitle="Several legs back to back, paid as one session." back="close" glow={false} footer={<Button label="Log the session" onPress={submit} loading={batch.isPending} disabled={!ready} />}>
      {batch.error ? <Notice tone="danger" title={errorMessage(batch.error)}>{apiError?.issues.length ? apiError.issues.map((i) => i.message).join(' ') : 'Nothing was saved.'}</Notice> : null}
      {legs.map((l, index) => (
        <Card key={l.id} style={{ marginBottom: space.md }}>
          <Row style={{ justifyContent: 'space-between', marginBottom: space.sm }}>
            <Row gap={space.sm}><Icon name={activityIcon(l.typeKey)} color={colors.gold} /><T variant="heading">Leg {index + 1} · {getActivityType(l.typeKey)?.name}</T></Row>
            {legs.length > 2 ? <Button label="Remove" variant="ghost" small onPress={() => setLegs(legs.filter((x) => x.id !== l.id))} /> : null}
          </Row>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.xs, marginBottom: space.md }}>
            {LEG_TYPES.map((k) => <Chip key={k} label={getActivityType(k)?.name ?? k} selected={l.typeKey === k} onPress={() => update(l.id, { typeKey: k })} />)}
          </View>
          <DurationField label="Duration" seconds={l.durationSec} onChange={(v) => update(l.id, { durationSec: v })} />
          {getActivityType(l.typeKey)?.fields.includes('distance') ? (
            <NumberField label="Distance (optional)" unit={l.typeKey === 'swimming' ? units.swim : units.distance} value={l.distance} onChange={(v) => update(l.id, { distance: v })} />
          ) : null}
          {['swimming', 'cycling', 'running'].includes(l.typeKey) ? <Toggle label={l.typeKey === 'swimming' ? 'Pool' : 'Indoor'} value={l.indoor} onChange={(v) => update(l.id, { indoor: v })} /> : null}
        </Card>
      ))}
      {legs.length < 6 ? <Button label="Add a leg" icon="plus" variant="secondary" onPress={() => { setLegs([...legs, { id: nextId, typeKey: 'running', durationSec: null, distance: null, indoor: false }]); setNextId(nextId + 1); }} /> : null}
      <Section title="Finished">
        <Row gap={space.xs} style={{ flexWrap: 'wrap' }}>
          {[[10, 'Just now'], [60, 'An hour ago'], [180, 'Earlier today']].map(([m, label]) => <Chip key={m} label={label as string} selected={endedMinutesAgo === m} onPress={() => setEndedMinutesAgo(m as number)} />)}
        </Row>
      </Section>
    </Screen>
  );
}
