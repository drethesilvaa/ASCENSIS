import { router } from 'expo-router';
import { useT, trMaybe } from '@/lib/i18n';
import { OfflineBanner } from '@/components/game/OfflineBanner';
import { useQueuedMutation } from '@/api/training';
import { useState } from 'react';
import { ScrollView, useWindowDimensions, View } from 'react-native';
import { errorMessage } from '@/api/client';
import { useChallenges, useClaimAllQuests, useClaimQuest, useQuests, useSwapQuest } from '@/api/hooks';
import type { Quest } from '@/api/types';
import { claimableQuests, isClaimable } from '@/lib/quests';
import { CollectiveQuestCard, QuestCard } from '@/components/game';
import { FriendQuestCard, FriendQuestInvite, StampCard, TodayHeader } from '@/components/game/QuestLoop';
import Animated from 'react-native-reanimated';
import { Appear, Async, Button, Card, EmptyState, Icon, ListItem, motion, Notice, Pill, Row, Screen, Section, Segmented, T } from '@/components/ui';
import { colors, space } from '@/theme';
import { copy } from '@/edition';
import { dialog } from '@/lib/dialog';

type Tab = 'daily' | 'weekly' | 'monthly' | 'milestones';

const ready = isClaimable;

export default function Quests() {
  const { t } = useT();
  const quests = useQuests();
  const challenges = useChallenges();
  const claim = useQueuedMutation(useClaimQuest(), (id: string) => ({ kind: 'claim', method: 'POST', path: `/quests/${id}/claim`, label: 'Claim a quest reward' }));
  const claimAll = useClaimAllQuests();
  const swap = useSwapQuest();
  const [tab, setTab] = useState<Tab>('daily');
  const [showDone, setShowDone] = useState(false);
  const { width: windowWidth } = useWindowDimensions();
  // One full-width card per carousel page for the longer lists; dailies stack.
  const questCardWidth = Math.min(520, Math.max(280, windowWidth - 64));

  const onClaim = (id: string) => claim.mutate(id);
  const claiming = (id: string | undefined) => claim.isPending && claim.variables === id;
  const confirmSwap = (quest: Quest) =>
    dialog.alert(`Swap "${quest.title}"?`, `You get a different daily ${copy.questWord} instead. One swap a day.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Swap', onPress: () => swap.mutate(quest.id) },
    ]);

  return (
    <Screen title={copy.questsTab} subtitle={copy.questsSubtitle} bottomInset={space.md} refreshing={quests.isRefetching} onRefresh={() => { void quests.refetch(); void challenges.refetch(); }}>
      <OfflineBanner />
      <Async query={quests}>
        {(q) => {
          const waiting = claimableQuests(q);
          const readyXp = waiting.reduce((sum, x) => sum + x.reward.xp, 0);
          const todays = q.daily.filter((x) => x.windowStart === q.today);
          const doneToday = todays.filter((x) => x.status === 'completed' || x.status === 'claimed').length;
          const swapsLeft = q.dailySwap?.left ?? 0;
          const dots: Record<Tab, boolean> = {
            daily: q.daily.some(ready) || ready(q.bonus?.set),
            weekly: q.weekly.some(ready) || ready(q.bonus?.stamps) || ready(q.friendQuest?.quest),
            monthly: q.monthly.some(ready),
            milestones: q.milestones.some(ready),
          };
          const list = q[tab];
          const claimedDailies = q.daily.filter((x) => x.status === 'claimed');
          const openDailies = q.daily.filter((x) => x.status !== 'claimed');
          const ch = challenges.data;
          const challengeLine = ch && (ch.active.length || ch.invitations.length)
            ? trMaybe(`${ch.active.length} active${ch.invitations.length ? ` · ${ch.invitations.length} invitation${ch.invitations.length === 1 ? '' : 's'}` : ''}`)
            : null;
          return (
            <>
              {/* Time-limited first: events expire, so they sit above everything else. */}
              {q.events.map((quest) => (
                <QuestCard compact key={quest.id} quest={quest} onClaim={() => onClaim(quest.id)} claiming={claiming(quest.id)} />
              ))}
              {waiting.length > 1 ? (
                <Appear>
                  <Row style={{ marginBottom: space.md, justifyContent: 'space-between' }}>
                    <Row gap={space.sm} style={{ flex: 1 }}>
                      <Icon name="sparkle" size={16} color={colors.gold} />
                      <T variant="bodyStrong" numberOfLines={1} style={{ flexShrink: 1 }}>{readyXp} XP ready</T>
                      <Pill label={trMaybe(`${waiting.length} to claim`)} />
                    </Row>
                    <Button label="Claim all" small loading={claimAll.isPending} disabled={claim.isPending} onPress={() => claimAll.mutate()} />
                  </Row>
                  {claimAll.error ? <Notice tone="danger">{errorMessage(claimAll.error)}</Notice> : null}
                </Appear>
              ) : null}
              {challengeLine ? (
                <Card style={{ marginBottom: space.md, paddingVertical: space.xs }}>
                  <ListItem icon="flag" color={colors.gold} title="Challenges" detail={challengeLine} onPress={() => router.push('/challenges')} />
                </Card>
              ) : null}
              <Segmented<Tab>
                value={tab}
                onChange={setTab}
                options={[
                  { value: 'daily', label: 'Daily', dot: dots.daily },
                  { value: 'weekly', label: 'Weekly', dot: dots.weekly },
                  { value: 'monthly', label: 'Monthly', dot: dots.monthly },
                  { value: 'milestones', label: 'Lifetime', dot: dots.milestones },
                ]}
              />
              {/* Keyed on the tab so switching tabs cross-fades the list instead of swapping it in one frame. */}
              <Animated.View key={tab} entering={motion.fade} style={{ marginTop: space.lg }}>
                {/* The weekly stamp card lives with the other weekly goals, not above the dailies. */}
                {tab === 'weekly' && q.bonus?.stamps ? <StampCard quest={q.bonus.stamps} today={q.today} onClaim={() => onClaim(q.bonus!.stamps!.id)} claiming={claiming(q.bonus.stamps.id)} /> : null}
                {claim.error ? <Notice tone="danger">{errorMessage(claim.error)}</Notice> : null}
                {claim.queued ? <Notice tone="warning">{t('a.offline.claimQueued')}</Notice> : null}
                {swap.error ? <Notice tone="danger">{errorMessage(swap.error)}</Notice> : null}

                {tab === 'daily' ? (
                  <>
                    {/* Gentle movement the athlete asked for: optional, outside the daily set, no reward of its own. */}
                    {(q.gentle ?? []).map((quest) => <QuestCard compact key={quest.id} quest={quest} onClaim={() => undefined} claiming={false} />)}
                    {todays.length > 0 ? <TodayHeader done={doneToday} total={todays.length} set={q.bonus?.set ?? null} onClaim={onClaim} claiming={claiming(q.bonus?.set?.id)} /> : null}
                    {list.length === 0 ? (
                      <EmptyState icon="scroll" title="Nothing here right now" body={copy.questsEmpty} />
                    ) : (
                      openDailies.map((quest, i) => (
                        // A swapped daily leaves and its replacement rises into the same place.
                        <Appear key={quest.id} index={i}>
                          <QuestCard
                            compact
                            quest={quest}
                            onClaim={() => onClaim(quest.id)}
                            claiming={claiming(quest.id)}
                            onSwap={swapsLeft > 0 && quest.status === 'active' && quest.windowStart === q.today ? () => confirmSwap(quest) : undefined}
                            swapping={swap.isPending && swap.variables === quest.id}
                          />
                        </Appear>
                      ))
                    )}
                    {/* Claimed dailies fold into one line; tap to see them again. */}
                    {claimedDailies.length > 0 ? (
                      <>
                        <ListItem icon="check" color={colors.lume} title={trMaybe(`${claimedDailies.length} claimed today`)} detail={showDone ? undefined : 'Missed a day? Nothing is taken away.'} right={<Icon name={showDone ? 'chevronDown' : 'chevronRight'} size={16} color={colors.textFaint} />} onPress={() => setShowDone((v) => !v)} />
                        {showDone ? claimedDailies.map((quest) => <QuestCard compact key={quest.id} quest={quest} onClaim={() => onClaim(quest.id)} claiming={false} />) : null}
                      </>
                    ) : null}
                  </>
                ) : list.length === 0 && !(tab === 'weekly' && q.bonus?.stamps) ? (
                  <EmptyState icon="scroll" title="Nothing here right now" body={tab === 'milestones' ? 'Every milestone on offer is complete.' : copy.questsEmpty} />
                ) : list.length === 0 ? null : (
                  <>
                    <ScrollView
                      horizontal
                      showsHorizontalScrollIndicator={false}
                      decelerationRate="fast"
                      snapToInterval={questCardWidth + space.md}
                      snapToAlignment="start"
                      contentContainerStyle={{ gap: space.md, paddingRight: space.lg }}
                      accessibilityLabel={trMaybe(`${list.length} ${tab} ${list.length === 1 ? copy.questWord : copy.questsWord}`)}>
                      {list.map((quest) => (
                        <View key={quest.id} style={{ width: questCardWidth }}>
                          <QuestCard
                            quest={quest}
                            onClaim={() => onClaim(quest.id)}
                            claiming={claiming(quest.id)}
                            style={{ marginBottom: 0, minHeight: 220, justifyContent: 'space-between' }}
                          />
                        </View>
                      ))}
                    </ScrollView>
                    {list.length > 1 ? <T variant="tiny" center style={{ marginTop: space.sm }}>Swipe to explore · {list.length} {copy.questsWord}</T> : null}
                  </>
                )}
              </Animated.View>

              <Section title="Together">
                <View style={{ gap: space.md }}>
                {q.friendQuest ? <FriendQuestCard friend={q.friendQuest} onClaim={() => onClaim(q.friendQuest!.quest.id)} claiming={claiming(q.friendQuest.quest.id)} /> : q.friendQuest === null ? <FriendQuestInvite /> : null}
                {q.collective.map((c) => <CollectiveQuestCard compact key={`${c.scope}:${c.scopeId ?? ''}:${c.key}`} quest={c} />)}
                {!q.collective.some((c) => c.scope === 'guild') ? (
                  <ListItem icon="banner" color={colors.lume} title="Join a guild" detail={copy.guildQuestsBody} onPress={() => router.push('/guilds')} />
                ) : null}
                {!ch || (!ch.active.length && !ch.invitations.length) ? (
                  <ListItem icon="flag" color={colors.gold} title="Challenges" detail="Personal challenges" onPress={() => router.push('/challenges')} />
                ) : null}
                </View>
              </Section>
            </>
          );
        }}
      </Async>

    </Screen>
  );
}
