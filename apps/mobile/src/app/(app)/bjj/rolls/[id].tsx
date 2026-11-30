import { isEditableSource, type BjjSession } from '@ascensis/engine';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { errorMessage } from '@/api/client';
import { useSetBjj } from '@/api/bjj';
import { useActivity } from '@/api/hooks';
import { BjjEditor, cleanBjj } from '@/components/game/BjjEditor';
import { Button, Card, Loading, Notice, Screen, T } from '@/components/ui';
import { formatDate, formatDuration, formatTime } from '@/lib/format';
import { space } from '@/theme';

/**
 * Rolls, gi and competition details for a session already logged, including
 * one a watch recorded (its time and heart rate stay as the watch had them).
 */
export default function BjjRolls() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const activity = useActivity(id);
  if (!activity.data) return <Screen title="Rolls" back="close">{activity.error ? <Notice tone="danger">{errorMessage(activity.error)}</Notice> : <Loading />}</Screen>;
  return <Editor key={activity.data.id} id={activity.data.id} initial={activity.data.metrics?.bjj ?? null} startedAt={activity.data.startedAt} durationSec={activity.data.durationSec} imported={!isEditableSource(activity.data.source)} />;
}

function Editor({ id, initial, startedAt, durationSec, imported }: { id: string; initial: BjjSession | null; startedAt: string; durationSec: number; imported: boolean }) {
  const [bjj, setBjj] = useState<BjjSession>(initial ?? { gi: 'gi', kind: 'class', rolls: [{}] });
  const save = useSetBjj(id);
  return (
    <Screen
      title="Rolls"
      back="close"
      glow={false}
      footer={<>
        {save.error ? <Notice tone="danger">{errorMessage(save.error)}</Notice> : null}
        <Button label="Save" loading={save.isPending} onPress={() => save.mutate(cleanBjj(bjj), { onSuccess: () => router.back() })} />
      </>}>
      <Card style={{ marginBottom: space.lg }}>
        <T variant="heading">{formatDate(startedAt)} · {formatTime(startedAt)}</T>
        <T variant="small">{formatDuration(durationSec)}{imported ? ' · recorded by your watch' : ''}</T>
      </Card>
      <BjjEditor value={bjj} onChange={setBjj} />
      {imported ? <T variant="tiny">The time and heart rate stay as your watch recorded them.</T> : null}
    </Screen>
  );
}
