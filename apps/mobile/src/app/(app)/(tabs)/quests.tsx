import { router } from 'expo-router';
import { useT, trMaybe } from '@/lib/i18n';
import { OfflineBanner } from '@/components/game/OfflineBanner';
import { useQueuedMutation } from '@/api/training';
import { useState } from 'react';
import { Alert, ScrollView, useWindowDimensions, View } from 'react-native';
import { errorMessage } from '@/api/client';
import { useAchievements, useChallenges, useClaimAllQuests, useClaimQuest, useQuests, useSwapQuest } from '@/api/hooks';
import type { Quest } from '@/api/types';
import { claimableQuests, isClaimable } from '@/lib/quests';
import { CollectiveQuestCard, QuestCard } from '@/components/game';
import { FriendQuestCard, FriendQuestInvite, StampCard, TodayHeader } from '@/components/game/QuestLoop';
import { WorldBanner } from '@/components/art/WorldBanner';
import Animated from 'react-native-reanimated';
import { Appear, Async, Button, Card, EmptyState, Icon, motion, Notice, Row, Screen, Section, Segmented, T } from '@/components/ui';
import { colors, space } from '@/theme';
import { copy } from '@/edition';

type Tab = 'daily' | 'weekly' | 'monthly' | 'milestones';

const ready = isClaimable;

export default function Quests() {
  const { t } = useT();
  const quests = useQuests();
  const challenges = useChallenges();
  const achievements = useAchievements();
  const claim = useQueuedMutation(useClaimQuest(), (id: string) => ({ kind: 'claim', method: 'POST', path: `/quests/${id}/claim`, label: 'Claim a quest reward' }));
  const claimAll = useClaimAllQuests();
  const swap = useSwapQuest();
  const [tab, setTab] = useState<Tab>('daily');
  const { width: windowWidth } = useWindowDimensions();
  // One full-width card per carousel page for the longer lists; dailies stack.
  const questCardWidth = Math.min(520, Math.max(280, windowWidth - 64));

  const onClaim = (id: string) => claim.mutate(id);
  const claiming = (id: string | undefined) => claim.isPending && claim.variables === id;
  const confirmSwap = (quest: Quest) =>
    Alert.alert(`Swap "${quest.title}"?`, `You get a different daily ${copy.questWord} instead. One swap a day.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Swap', onPress: () => swap.mutate(quest.id) },
    ]);

  return (
    <Screen title={copy.questsTab} subtitle={copy.questsSubtitle} bottomInset={space.md} refreshing={quests.isRefetching} onRefresh={() => { void quests.refetch(); void challenges.refetch(); }}>
      <WorldBanner screen="quests" />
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
          return (
            <>
              {waiting.length > 1 ? (
                <Appear>
                <Card accent={colors.gold} style={{ marginBottom: space.md }}>
                  <Row>
                    <Icon name="sparkle" color={colors.gold} />
                    <View style={{ flex: 1 }}>
                      <T variant="bodyStrong">{readyXp} XP ready</T>
                      <T variant="small">{waiting.length} finished {copy.questsWord} waiting to be claimed.</T>
                    </View>
                    <Button label="Claim all" small loading={claimAll.isPending} disabled={claim.isPending} onPress={() => claimAll.mutate()} />
                  </Row>
                  {claimAll.error ? <Notice tone="danger">{errorMessage(claimAll.error)}</Notice> : null}
                </Card>
                </Appear>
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
                {claim.error ? <Notice tone="danger">{errorMessage(claim.error)}</Notice> : null}
                {claim.queued ? <Notice tone="warning">{t('a.offline.claimQueued')}</Notice> : null}
                {swap.error ? <Notice tone="danger">{errorMessage(swap.error)}</Notice> : null}

                {tab === 'daily' ? (
                  <>
                    {q.bonus?.stamps ? <StampCard quest={q.bonus.stamps} today={q.today} onClaim={() => onClaim(q.bonus!.stamps!.id)} claiming={claiming(q.bonus.stamps.id)} /> : null}
                    {todays.length > 0 ? <TodayHeader done={doneToday} total={todays.length} set={q.bonus?.set ?? null} onClaim={onClaim} claiming={claiming(q.bonus?.set?.id)} /> : null}
                    {list.length === 0 ? (
                      <EmptyState icon="scroll" title="Nothing here right now" body={copy.questsEmpty} />
                    ) : (
                      list.map((quest, i) => (
                        // A swapped daily leaves and its replacement rises into the same place.
                        <Appear key={quest.id} index={i}>
                          <QuestCard
                            quest={quest}
                            onClaim={() => onClaim(quest.id)}
                            claiming={claiming(quest.id)}
                            onSwap={swapsLeft > 0 && quest.status === 'active' && quest.windowStart === q.today ? () => confirmSwap(quest) : undefined}
                            swapping={swap.isPending && swap.variables === quest.id}
                          />
                        </Appear>
                      ))
                    )}
                    <T variant="tiny" center>Missed a day? Nothing is taken away. Tomorrow brings a fresh three.</T>
                  </>
                ) : list.length === 0 ? (
                  <EmptyState icon="scroll" title="Nothing here right now" body={tab === 'milestones' ? 'Every milestone on offer is complete.' : copy.questsEmpty} />
                ) : (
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

              {q.friendQuest !== undefined ? (
                <Section title="With a friend">
                  {q.friendQuest ? <FriendQuestCard friend={q.friendQuest} onClaim={() => onClaim(q.friendQuest!.quest.id)} claiming={claiming(q.friendQuest.quest.id)} /> : <FriendQuestInvite />}
                </Section>
              ) : null}

              {q.events.length > 0 ? (
                <Section title="Events">
                  {q.events.map((quest) => <QuestCard key={quest.id} quest={quest} onClaim={() => onClaim(quest.id)} claiming={claiming(quest.id)} />)}
                </Section>
              ) : null}

              <Section title="Shared goals">
                {q.collective.map((c) => <CollectiveQuestCard key={`${c.scope}:${c.scopeId ?? ''}:${c.key}`} quest={c} />)}
                {!q.collective.some((c) => c.scope === 'guild') ? (
                  <Card onPress={() => router.push('/guilds')}>
                    <Row><Icon name="banner" color={colors.lume} /><View style={{ flex: 1 }}><T variant="heading">Join a guild</T><T variant="small">{copy.guildQuestsBody}</T></View><Icon name="chevronRight" size={16} color={colors.textFaint} /></Row>
                  </Card>
                ) : null}
              </Section>
            </>
          );
        }}
      </Async>

      <Section title="More">
        <Row gap={space.md} align="stretch">
          <Card onPress={() => router.push('/challenges')} style={{ flex: 1, minHeight: 148, justifyContent: 'space-between' }} label="Challenges">
            <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
              <Icon name="flag" color={colors.gold} />
              <Icon name="chevronRight" size={16} color={colors.textFaint} />
            </Row>
            <View>
              <T variant="heading" numberOfLines={1}>Challenges</T>
              <T variant="small">{challenges.data ? `${challenges.data.active.length} active${challenges.data.invitations.length ? ` · ${challenges.data.invitations.length} invitation${challenges.data.invitations.length === 1 ? '' : 's'}` : ''}` : 'Personal challenges'}</T>
            </View>
          </Card>
          <Card onPress={() => router.push('/achievements')} style={{ flex: 1, minHeight: 148, justifyContent: 'space-between' }} label="Achievements">
            <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
              <Icon name="trophy" color={colors.gold} />
              <Icon name="chevronRight" size={16} color={colors.textFaint} />
            </Row>
            <View>
              <T variant="heading" numberOfLines={1}>Achievements</T>
              <T variant="small">{achievements.data ? `${achievements.data.unlocked} of ${achievements.data.total} unlocked` : 'Marks of the road'}</T>
            </View>
          </Card>
        </Row>
      </Section>
    </Screen>
  );
}
