import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { useDailyBoard } from '@/api/hooks';
import { Async, Button, Card, EmptyState, Row, Screen, Segmented, T } from '@/components/ui';
import { mmss } from '@/lib/games';
import { colors, space } from '@/theme';
import { rankName } from '@/lib/names';

type GameKey = 'sudoku' | 'math';

/** Today's daily puzzle among friends: Sudoku by time, the sprint by score. Hinted solves don’t compete. */
export default function DailyLeaderboard() {
  const params = useLocalSearchParams<{ game?: string }>();
  const [game, setGame] = useState<GameKey>(params.game === 'math' ? 'math' : 'sudoku');
  const board = useDailyBoard(game);

  return (
    <Screen title="Daily leaderboard" subtitle="You and your friends, on today's puzzles." back refreshing={board.isRefetching} onRefresh={() => void board.refetch()}>
      <Segmented<GameKey> value={game} onChange={setGame} options={[{ value: 'sudoku', label: 'Sudoku' }, { value: 'math', label: 'Math Sprint' }]} />
      <View style={{ marginTop: space.lg }}>
        <Async query={board}>
          {({ entries, friends, date, unranked = [] }) =>
            entries.length === 0 && unranked.length === 0 ? (
              <EmptyState icon="trophy" title="No results yet today" body={friends === 0 ? 'Add friends to compare daily results.' : 'Be the first of your friends to finish.'} action={friends === 0 ? 'Find friends' : undefined} onAction={friends === 0 ? () => router.push('/friends') : undefined} />
            ) : (
              <>
                {entries.length > 0 ? <Card style={{ paddingVertical: space.xs }}>
                  {entries.map((e) => (
                    <Row key={e.player.userId} style={{ paddingVertical: space.sm }}>
                      <T variant="numberSmall" color={e.rank === 1 ? colors.gold : colors.textMuted} style={{ width: 28 }}>{e.rank}</T>
                      <View style={{ flex: 1 }}>
                        <T variant="bodyStrong" color={e.me ? colors.gold : colors.text}>{e.player.name}{e.me ? ' (you)' : ''}</T>
                        <T variant="tiny">{rankName(e.player.rankKey, e.player.rankName)} · level {e.player.level}</T>
                      </View>
                      <T variant="bodyStrong" style={{ fontVariant: ['tabular-nums'] }}>{game === 'math' ? `${e.score} correct` : mmss(e.durationSeconds)}</T>
                    </Row>
                  ))}
                </Card> : null}
                {unranked.length > 0 ? (
                  <>
                    <T variant="label" style={{ marginTop: space.lg, marginBottom: space.xs }}>Also finished</T>
                    <Card style={{ paddingVertical: space.xs }}>
                      {unranked.map((e) => (
                        <Row key={e.player.userId} style={{ paddingVertical: space.sm }}>
                          <T variant="numberSmall" color={colors.textMuted} style={{ width: 28 }}>–</T>
                          <View style={{ flex: 1 }}>
                            <T variant="bodyStrong" color={e.me ? colors.gold : colors.text}>{e.player.name}{e.me ? ' (you)' : ''}</T>
                            <T variant="tiny">{e.reason === 'hints' ? `Used ${e.hints} hint${e.hints === 1 ? '' : 's'}` : 'Older app version, not checked'}</T>
                          </View>
                          <T variant="body" color={colors.textMuted} style={{ fontVariant: ['tabular-nums'] }}>{game === 'math' ? `${e.score} correct` : mmss(e.durationSeconds)}</T>
                        </Row>
                      ))}
                    </Card>
                  </>
                ) : null}
                <T variant="tiny" style={{ marginTop: space.sm }}>{date} · only checked solves without hints are ranked.</T>
              </>
            )
          }
        </Async>
      </View>
      <Button label="Back to games" variant="ghost" onPress={() => router.back()} style={{ marginTop: space.lg, alignSelf: 'center' }} />
    </Screen>
  );
}
