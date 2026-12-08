import { router } from 'expo-router';
import { Pressable, View } from 'react-native';
import { errorMessage } from '@/api/client';
import { useApiMutation } from '@/api/hooks';
import { Button, Card, Icon, Notice, Row, T, type IconName } from '@/components/ui';
import { colors, space } from '@/theme';
import { trMaybe } from '@/lib/i18n';
import { isWaitingOnYou, segmentOf, todayAction, todayTitle, type SocialSegment, type Today, type TodayItem } from '@/lib/socialToday';

/**
 * The one thing to look at first on the Social tab: a request to answer, an invite, a dare, a rival
 * who has pulled ahead, or a friend's session worth a kudos. Shown above the segments so it stays
 * in view whichever one is open. Gold edge when someone is waiting on you; plain when it is only news.
 * It shows whatever has loaded; "All caught up" only once everything has, so a failed load never claims it.
 */
export function TodayCard({ today, hasFriends, caughtUp, onShowSegment, onPlay }: {
  today: Today;
  hasFriends: boolean;
  /** Every source loaded without error, so an empty card really means nothing is waiting. */
  caughtUp: boolean;
  onShowSegment: (segment: SocialSegment) => void;
  /** Opens today's daily of a game; the screen owns this so the card stays free of game wiring. */
  onPlay: (gameKey: string) => void;
}) {
  const answer = useApiMutation<{ path: string }>(({ path }) => ({ path, method: 'POST' }));
  const { top, moreWaiting } = today;

  if (!top) {
    // Not everything loaded, or no friends yet (the Friends segment already invites them): say nothing.
    if (!caughtUp || !hasFriends) return null;
    return (
      <Card style={{ marginBottom: space.lg, paddingVertical: space.sm }}>
        <Row gap={space.sm}>
          <Icon name="check" size={18} color={colors.success} />
          <T variant="bodyStrong" numberOfLines={1}>All caught up</T>
        </Row>
      </Card>
    );
  }

  const title = todayTitle(top);
  const waitingOnYou = isWaitingOnYou(top);
  const action = todayAction(top);
  const run = () => {
    if (action.post) answer.mutate({ path: action.post });
    else if (action.href) router.push(action.href as never);
    else if (action.play) onPlay(action.play);
  };

  // One line: what it is (tap to open the segment that lists it), how many more are waiting, and the one action.
  // The title and the button are siblings, not nested, so a screen reader can reach both.
  return (
    <View style={{ marginBottom: space.lg }}>
      <Card accent={waitingOnYou ? colors.gold : undefined} style={{ paddingVertical: space.sm }}>
        <Row gap={space.sm}>
          <Pressable accessibilityRole="button" accessibilityLabel={trMaybe(title)} onPress={() => onShowSegment(segmentOf(top))} style={({ pressed }) => ({ flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.sm, opacity: pressed ? 0.7 : 1 })}>
            <Icon name={ICON[top.kind]} size={18} color={waitingOnYou ? colors.gold : colors.textMuted} />
            <T variant="bodyStrong" numberOfLines={1} style={{ flex: 1 }}>{title}</T>
            {moreWaiting.length > 0 ? <T variant="tiny" color={colors.textMuted}>{`+${moreWaiting.length}`}</T> : null}
          </Pressable>
          <Button label={action.label} small disabled={answer.isPending} loading={answer.isPending} onPress={run} />
        </Row>
      </Card>
      {answer.error ? <View style={{ marginTop: space.sm }}><Notice tone="danger">{errorMessage(answer.error)}</Notice></View> : null}
    </View>
  );
}

const ICON: Record<TodayItem['kind'], IconName> = {
  friendRequest: 'users',
  rivalryInvite: 'swords',
  challengeInvite: 'flag',
  tagged: 'users',
  dare: 'puzzle',
  rivalAhead: 'swords',
  friendSession: 'heart',
};
