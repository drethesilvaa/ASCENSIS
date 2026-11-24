import { router } from 'expo-router';
import { Pressable, View } from 'react-native';
import type { DailyFeedItem } from '@/api/types';
import { Avatar } from '@/components/art/Avatar';
import { Button, Card, Icon, Row, T } from '@/components/ui';
import { relativeTime } from '@/lib/format';
import { mmss } from '@/lib/games';
import { colors, space } from '@/theme';
import { trMaybe } from '@/lib/i18n';

/** A daily puzzle result in the friends feed: who, which daily, and the time (Sudoku) or score (Math Sprint). */
export function DailyPost({ item }: { item: DailyFeedItem }) {
  const { player, daily, me } = item;
  const sprint = daily.gameKey === 'math';
  const name = me ? 'You' : player.name;
  const headline = sprint ? `${daily.score ?? 0} correct` : `Solved in ${mmss(daily.durationSeconds)}`;
  const detail = sprint
    ? `${daily.wrong ?? 0} wrong · ${mmss(daily.durationSeconds)}`
    : daily.hints > 0 ? `with ${daily.hints} hint${daily.hints === 1 ? '' : 's'}` : 'no hints';

  return (
    <Card style={{ marginBottom: space.sm }}>
      <Pressable accessibilityRole="button" accessibilityLabel={trMaybe(`Open ${player.name}`)} onPress={() => router.push(`/players/${player.userId}`)} style={{ marginBottom: space.md }}>
        <Row>
          <Avatar photoUrl={player.photoUrl} size={36} label={`${player.name}'s profile photo`} />
          <View style={{ flex: 1 }}>
            <T variant="bodyStrong" numberOfLines={1}>{name}</T>
            <T variant="tiny">{relativeTime(daily.playedAt)} · completed the daily</T>
          </View>
        </Row>
      </Pressable>
      <Row align="flex-start">
        <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: colors.goldSoft, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name={sprint ? 'bolt' : 'sparkle'} size={20} color={colors.goldDeep} />
        </View>
        <View style={{ flex: 1 }}>
          <T variant="heading" numberOfLines={1}>Daily {daily.name}</T>
          <T variant="bodyStrong" style={{ marginTop: 2, fontVariant: ['tabular-nums'] }}>{headline}</T>
          <T variant="tiny">{detail}{daily.ranked ? '' : ' · not on the leaderboard'}</T>
        </View>
        <Button label="Ranks" small variant="ghost" icon="trophy" onPress={() => router.push({ pathname: '/games/daily', params: { game: daily.gameKey } })} />
      </Row>
    </Card>
  );
}
