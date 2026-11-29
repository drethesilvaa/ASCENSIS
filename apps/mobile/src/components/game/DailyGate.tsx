import { router } from 'expo-router';
import { useEffect, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';
import { useGames } from '@/api/hooks';
import { Button, Card, Icon, Loading, Row, Screen, T } from '@/components/ui';
import { deviceToday, mmss } from '@/lib/games';
import { useGameSaves } from '@/stores/gameSaves';
import { useOutbox } from '@/stores/outbox';
import { colors, space } from '@/theme';

type GameKey = 'sudoku' | 'math';
type Done = { durationSeconds: number; score: number | null; hints: number } | 'queued';

/**
 * The daily puzzle is played once. Before a daily board is dealt, this checks
 * the server (and the offline outbox, for a result not sent yet); if today's
 * is done, it shows the result instead, so the clock and the leaderboard time
 * can never be played over.
 *
 * The decision is taken once, when the screen opens: finishing the daily on
 * this screen must not swap its result card for this one.
 */
export function DailyGate({ gameKey, daily, slot, title, children }: { gameKey: GameKey; daily?: string; slot: string; title: string; children: ReactNode }) {
  // Always fetch on opening: the Games list has usually just loaded this, and without a new fetch
  // isFetchedAfterMount never turns true, so the gate would wait on its spinner forever.
  const games = useGames({ refetchOnMount: 'always' });
  const outbox = useOutbox((s) => s.items);
  const removeSave = useGameSaves((s) => s.remove);
  const [decision, setDecision] = useState<'play' | Done | null>(daily ? null : 'play');

  // Fresh data only: a cached overview from before today's solve would let it through.
  const ready = games.isFetchedAfterMount || games.isError;
  useEffect(() => {
    if (decision !== null || !ready || !daily) return;
    const queued = outbox.some((i) => i.kind === 'game' && !i.rejection && i.path === `/games/${gameKey}/solves` && i.body?.daily === daily);
    const today = games.data?.games.find((g) => g.key === gameKey)?.daily;
    const done = today && today.date === daily ? today.done : null;
    if (done || queued) {
      removeSave(slot);
      // A one-time latch, taken once the fresh overview arrives; it never runs again after that.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setDecision(done ?? 'queued');
    } else setDecision('play');
  }, [decision, ready, daily, outbox, games.data, gameKey, slot, removeSave]);

  if (decision === 'play') return <>{children}</>;
  if (decision === null) return <Screen title={title} back><Loading /></Screen>;

  const detail = decision === 'queued'
    ? 'Your result is saved on this phone and will be credited when you’re back online.'
    : gameKey === 'math'
      ? `${decision.score ?? 0} correct.`
      : `Solved in ${mmss(decision.durationSeconds)}${decision.hints ? ` with ${decision.hints} hint${decision.hints === 1 ? '' : 's'}` : ''}.`;
  return (
    <Screen title={title} subtitle={daily} back>
      <Card accent={colors.success}>
        <Row gap={space.sm}>
          <Icon name="check" size={18} color={colors.success} strokeWidth={2.4} />
          <T variant="heading">Done for today</T>
        </Row>
        <T variant="body" style={{ marginTop: space.sm }}>{detail}</T>
        <T variant="small" style={{ marginTop: space.xs }}>The daily can be played once. A new one is dealt tomorrow.</T>
        <Row style={{ marginTop: space.lg, justifyContent: 'center', flexWrap: 'wrap' }}>
          {decision !== 'queued' ? <Button label="Leaderboard" icon="trophy" onPress={() => router.replace({ pathname: '/games/daily', params: { game: gameKey } })} /> : null}
          <Button label="Games" variant="ghost" onPress={() => router.back()} />
        </Row>
      </Card>
    </Screen>
  );
}

/**
 * True once the athlete's day has moved past `daily` (midnight passed while
 * the screen was open, or it was opened from an old link). Checked every few
 * seconds and whenever the app comes back to the foreground.
 */
export function useDailyEnded(daily?: string): boolean {
  const [today, setToday] = useState(deviceToday);
  useEffect(() => {
    if (!daily) return;
    const tick = () => setToday(deviceToday());
    const id = setInterval(tick, 10_000);
    const sub = AppState.addEventListener('change', (state) => state === 'active' && tick());
    return () => {
      clearInterval(id);
      sub.remove();
    };
  }, [daily]);
  return daily !== undefined && today > daily;
}

/** Shown in place of a daily that was not finished on its day: it can no longer count, so today's is offered instead. */
export function DailyEnded({ gameKey, daily, title }: { gameKey: GameKey; daily: string; title: string }) {
  return (
    <Screen title={title} subtitle={daily} back>
      <Card accent={colors.warning}>
        <Row gap={space.sm}>
          <Icon name="clock" size={18} color={colors.warning} />
          <T variant="heading">This daily has ended</T>
        </Row>
        <T variant="body" style={{ marginTop: space.sm }}>The day changed before it was finished. A daily counts only on its own day, so this one can’t be credited.</T>
        <T variant="small" style={{ marginTop: space.xs }}>Today’s is ready, with a fresh board and clock.</T>
        <Row style={{ marginTop: space.lg, justifyContent: 'center', flexWrap: 'wrap' }}>
          <Button label="Play today’s" onPress={() => router.replace({ pathname: `/games/${gameKey}`, params: { daily: deviceToday() } })} />
          <Button label="Games" variant="ghost" onPress={() => router.back()} />
        </Row>
      </Card>
    </Screen>
  );
}
