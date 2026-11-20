import { router } from 'expo-router';
import { Image, View } from 'react-native';
import { MIND_BADGE } from '@/components/art/ProgressionBadge';
import { useGames } from '@/api/hooks';
import { Async, Card, Icon, ProgressBar, Row, Screen, Section, T } from '@/components/ui';
import { colors, space } from '@/theme';

/** The games catalogue: Focus, and each game with its levels. */
export default function Games() {
  const games = useGames();
  return (
    <Screen title="Games" subtitle="Train your mind. Puzzles build Focus and earn a little XP." back refreshing={games.isRefetching} onRefresh={() => void games.refetch()}>
      <Async query={games}>
        {({ games: list, focus, xp }) => (
          <>
            <Card onPress={() => router.push('/attributes/focus')} label="Focus">
              <Row style={{ justifyContent: 'space-between' }}>
                <Row gap={space.sm}>
                  <Image source={MIND_BADGE} style={{ width: 40, height: 40 }} accessibilityIgnoresInvertColors />
                  <T variant="heading">Focus</T>
                </Row>
                <T variant="numberSmall" color={colors.lume}>{focus.current !== null ? Math.round(focus.current) : '—'}</T>
              </Row>
              <View style={{ marginTop: space.md }}>
                <ProgressBar value={focus.current ?? 0} marker={focus.peak} color={colors.lume} height={6} />
              </View>
              <T variant="tiny" style={{ marginTop: space.sm }}>
                {focus.windowPoints} of {focus.pointsForFull} points in the last {focus.windowDays} days · {xp.today}/{xp.dailyCap} game XP today
              </T>
            </Card>

            {list.map((g) => (
              <Section key={g.key} title={g.name}>
                <T variant="small" style={{ marginBottom: space.md }}>{g.description}</T>
                {g.levels.map((l) => (
                  <Card key={l.key} onPress={() => router.push({ pathname: '/games/sudoku', params: { level: l.key } })} label={`${g.name} ${l.name}`} style={{ marginBottom: space.sm }}>
                    <Row>
                      <View style={{ flex: 1 }}>
                        <T variant="heading">{l.name}</T>
                        <T variant="small">{l.points} point{l.points === 1 ? '' : 's'} · {l.xp} XP · {l.solved} solved</T>
                      </View>
                      <Icon name="chevronRight" size={16} color={colors.textFaint} />
                    </Row>
                  </Card>
                ))}
                <T variant="tiny" style={{ marginTop: space.xs }}>{g.totalPoints} {g.name} points all time</T>
              </Section>
            ))}
          </>
        )}
      </Async>
    </Screen>
  );
}
