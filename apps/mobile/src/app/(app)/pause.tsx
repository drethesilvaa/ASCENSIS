import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { errorMessage } from '@/api/client';
import { useEndPause, usePause, useStartPause, type PauseReason } from '@/api/training';
import { Async, Button, Card, Chip, Notice, Screen, Section, T } from '@/components/ui';
import { formatDate } from '@/lib/format';
import { colors, space } from '@/theme';

const REASONS: { value: PauseReason; label: string }[] = [
  { value: 'injury', label: 'Injury' },
  { value: 'illness', label: 'Illness' },
  { value: 'pregnancy', label: 'Pregnancy' },
  { value: 'postpartum', label: 'Postpartum' },
  { value: 'other', label: 'Something else' },
];
const LENGTHS = [
  { weeks: 2, label: '2 weeks' },
  { weeks: 6, label: '6 weeks' },
  { weeks: 12, label: '3 months' },
  { weeks: 0, label: 'Until I end it' },
];

/**
 * Pause / modified mode (A10, report F12/D10). Time away for injury, illness,
 * pregnancy or postpartum is not inactivity: confidence stops ageing and only
 * gentle quests are offered until the pause ends.
 */
export default function Pause() {
  const status = usePause();
  const start = useStartPause();
  const end = useEndPause();
  const [reason, setReason] = useState<PauseReason>('injury');
  const [weeks, setWeeks] = useState(6);
  const error = start.error ?? end.error;

  const begin = () => {
    const until = weeks ? new Date(Date.now() + weeks * 7 * 86_400_000).toISOString() : undefined;
    start.mutate({ reason, until });
  };

  return (
    <Screen title="Pause" back>
      <Async query={status}>
        {(s) => (
          <>
            {error ? <Notice tone="danger">{errorMessage(error)}</Notice> : null}
            {s.paused ? (
              <Card accent={colors.gold}>
                <T variant="heading">You are paused</T>
                <T variant="small" style={{ marginTop: space.xs }}>
                  Since {formatDate(s.pausedAt!, false)}{s.pauseUntil ? `, until ${formatDate(s.pauseUntil, false)}` : ''}. Your scores, rank and power are held where they are, and your quests are gentle ones. Log anything you feel up to — it still counts.
                </T>
                <Button label="I'm back — end the pause" onPress={() => end.mutate()} loading={end.isPending} style={{ marginTop: space.md }} />
              </Card>
            ) : (
              <>
                <T variant="small" style={{ marginBottom: space.md }}>
                  Taking time out is part of training. While paused, your results do not lose confidence, you are not asked to retest, and quests switch to walking, sleep, steps and recovery. Your reason is private — no one else sees it, or that you are paused.
                </T>
                <Section title="Why">
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.xs }}>
                    {REASONS.map((r) => <Chip key={r.value} label={r.label} selected={reason === r.value} onPress={() => setReason(r.value)} />)}
                  </View>
                </Section>
                <Section title="For how long">
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.xs }}>
                    {LENGTHS.map((l) => <Chip key={l.weeks} label={l.label} selected={weeks === l.weeks} onPress={() => setWeeks(l.weeks)} />)}
                  </View>
                  <T variant="tiny" style={{ marginTop: space.sm }}>You can end it early or extend it at any time.</T>
                </Section>
                <Button label="Pause" onPress={begin} loading={start.isPending} />
              </>
            )}
            <Button label="Done" variant="ghost" onPress={() => router.back()} style={{ marginTop: space.md }} />
          </>
        )}
      </Async>
    </Screen>
  );
}
