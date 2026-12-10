import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import type { FriendQuest, Quest } from '@/api/types';
import { Avatar } from '@/components/art/Avatar';
import Animated from 'react-native-reanimated';
import { Button, Card, Icon, motion, Pill, ProgressBar, Row, T, useJustBecame } from '@/components/ui';
import { copy } from '@/edition';
import { colors, space } from '@/theme';
import { formatProgress, hoursUntilReset } from './index';
import { trMaybe, getLocale } from '@/lib/i18n';
import { describeObjective } from '@/lib/objectives';

// Sunday first. Portuguese: domingo, segunda, terça, quarta, quinta, sexta, sábado.
const WEEKDAY = getLocale() === 'pt' ? ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'] : ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
const weekdayOf = (date: string) => WEEKDAY[new Date(`${date}T12:00:00Z`).getUTCDay()]!;

function BonusAction({ quest, onClaim, claiming }: { quest: Quest; onClaim: () => void; claiming: boolean }) {
  const justClaimed = useJustBecame(quest.status === 'claimed');
  if (quest.status === 'completed') return <Animated.View key="claim" exiting={motion.exit}><Button label={`Claim ${quest.reward.xp} XP`} small onPress={onClaim} loading={claiming} /></Animated.View>;
  return (
    <Animated.View key={quest.status} entering={justClaimed ? motion.pop : undefined}>
      <Pill label={`${quest.reward.xp} XP`} color={quest.status === 'claimed' ? colors.textFaint : colors.gold} icon={quest.status === 'claimed' ? 'check' : undefined} />
    </Animated.View>
  );
}

/**
 * Today at a glance: how many dailies are done, when they reset, and the
 * bonus for finishing all of them.
 */
export function TodayHeader({ done, total, set, onClaim, claiming }: { done: number; total: number; set: Quest | null; onClaim: (id: string) => void; claiming: boolean }) {
  const hours = hoursUntilReset();
  return (
    <Card style={{ marginBottom: space.md }} accent={set?.status === 'completed' ? colors.gold : undefined}>
      <Row style={{ justifyContent: 'space-between' }}>
        <T variant="heading">{done} of {total} done today</T>
        <T variant="tiny">{hours <= 1 ? 'Resets within the hour' : `Resets in ${hours}h`}</T>
      </Row>
      <View style={{ marginTop: space.sm }}>
        <ProgressBar value={done} max={Math.max(1, total)} color={done >= total && total > 0 ? colors.gold : colors.lume} />
      </View>
      {set ? (
        <Row style={{ marginTop: space.md, justifyContent: 'space-between' }}>
          <View style={{ flex: 1 }}>
            <T variant="bodyStrong">{set.title}</T>
            <T variant="small">{set.status === 'claimed' ? 'Claimed for today.' : `Finish all ${total} for a bonus.`}</T>
          </View>
          <BonusAction quest={set} onClaim={() => onClaim(set.id)} claiming={claiming} />
        </Row>
      ) : null}
    </Card>
  );
}

/** The tick in a stamp slot; it pops in when the day is stamped while you watch. */
function StampCheck({ stamped }: { stamped: boolean }) {
  const just = useJustBecame(stamped);
  if (!stamped) return null;
  return <Animated.View entering={just ? motion.pop : undefined}><Icon name="check" size={14} color={colors.textInverse} strokeWidth={2.4} /></Animated.View>;
}

/** Seven slots for the week; any day with one finished daily is stamped. Missed days cost nothing. */
export function StampCard({ quest, today, onClaim, claiming }: { quest: Quest & { days: { date: string; stamped: boolean }[] }; today: string; onClaim: () => void; claiming: boolean }) {
  const stamped = quest.days.filter((d) => d.stamped).length;
  return (
    <Card style={{ marginBottom: space.md }} accent={quest.status === 'completed' ? colors.gold : undefined}>
      <Row align="flex-start" style={{ justifyContent: 'space-between' }}>
        <View style={{ flex: 1 }}>
          <T variant="heading">{quest.title}</T>
          <T variant="small" style={{ marginTop: 2 }}>{quest.description}</T>
        </View>
        <BonusAction quest={quest} onClaim={onClaim} claiming={claiming} />
      </Row>
      <View style={styles.stamps} accessible accessibilityLabel={trMaybe(`${stamped} of 7 days stamped this week; ${quest.target} needed.`)}>
        {quest.days.map((d) => {
          const isToday = d.date === today;
          const future = d.date > today;
          return (
            <View key={d.date} style={styles.stampSlot}>
              <View style={[styles.stamp, d.stamped ? styles.stampOn : null, isToday && !d.stamped ? styles.stampToday : null, future ? { opacity: 0.45 } : null]}>
                <StampCheck stamped={d.stamped} />
              </View>
              <T variant="tiny" color={isToday ? colors.text : colors.textFaint}>{weekdayOf(d.date)}</T>
            </View>
          );
        })}
      </View>
      <T variant="tiny" style={{ marginTop: space.sm }}>
        {quest.status === 'claimed' ? 'Claimed for this week.' : `${Math.min(stamped, quest.target)} of ${quest.target} · any days, not in a row`}
      </T>
    </Card>
  );
}

/** This week's shared quest with one friend: both shares and the combined bar. */
export function FriendQuestCard({ friend, onClaim, claiming }: { friend: FriendQuest; onClaim: () => void; claiming: boolean }) {
  const { quest, partner } = friend;
  const done = quest.status === 'completed';
  const claimed = quest.status === 'claimed';
  const justClaimed = useJustBecame(claimed);
  return (
    <Card accent={done ? colors.gold : colors.lume} onPress={() => router.push(`/players/${partner.userId}`)} label={`${quest.title} with ${partner.name}`}>
      <Row align="flex-start">
        <Avatar photoUrl={partner.photoUrl} appearance={partner.appearance} raceKey={partner.raceKey} size={40} />
        <View style={{ flex: 1 }}>
          <T variant="label" color={colors.lume} numberOfLines={1}>With {partner.name}</T>
          <T variant="heading" style={{ marginTop: 2 }}>{quest.title}</T>
          <T variant="small" style={{ marginTop: 2 }}>{quest.description}</T>
        </View>
        <Animated.View key={claimed ? 'claimed' : 'open'} entering={justClaimed ? motion.pop : undefined}>
          <Pill label={`${quest.reward.xp} XP`} color={claimed ? colors.textFaint : colors.gold} icon={claimed ? 'check' : undefined} />
        </Animated.View>
      </Row>
      {quest.objective ? <T variant="tiny" color={colors.lume} style={{ marginTop: space.sm }}>{describeObjective(quest.objective)}</T> : null}
      <View style={{ marginTop: space.md }}>
        <ProgressBar value={quest.progress} max={quest.target} color={claimed ? colors.textFaint : done ? colors.gold : colors.lume} />
        <Row style={{ justifyContent: 'space-between', marginTop: space.xs }}>
          <T variant="tiny">You {formatProgress(friend.mine)} · {partner.name} {formatProgress(friend.theirs)}</T>
          <T variant="tiny">{formatProgress(quest.progress)} / {formatProgress(quest.target)}</T>
        </Row>
      </View>
      {done ? <Animated.View exiting={motion.exit}><Button label={`Claim ${quest.reward.xp} XP`} onPress={onClaim} loading={claiming} small style={{ marginTop: space.md }} /></Animated.View> : null}
    </Card>
  );
}

/** Shown when the API offers friend quests but the athlete has no partner this week. */
export function FriendQuestInvite() {
  return (
    <Card onPress={() => router.push('/friends')} label="Find a friend quest partner">
      <Row>
        <Icon name="users" color={colors.lume} />
        <View style={{ flex: 1 }}>
          <T variant="heading">Team up for the week</T>
          <T variant="small">{`Each week you are paired with a friend on one shared ${copy.questWord}. Add a friend to join in.`}</T>
        </View>
        <Icon name="chevronRight" size={16} color={colors.textFaint} />
      </Row>
    </Card>
  );
}

const styles = StyleSheet.create({
  stamps: { flexDirection: 'row', justifyContent: 'space-between', marginTop: space.md },
  stampSlot: { alignItems: 'center', gap: space.xs },
  stamp: { width: 30, height: 30, borderRadius: 15, borderWidth: 1.5, borderColor: colors.lineStrong, alignItems: 'center', justifyContent: 'center' },
  stampOn: { backgroundColor: colors.gold, borderColor: colors.gold },
  stampToday: { borderColor: colors.text },
});
