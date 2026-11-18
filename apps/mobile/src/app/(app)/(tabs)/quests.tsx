import { router } from 'expo-router';
import { OfflineBanner } from '@/components/game/OfflineBanner';
import { useQueuedMutation } from '@/api/training';
import { useState } from 'react';
import { ScrollView, useWindowDimensions, View } from 'react-native';
import { errorMessage } from '@/api/client';
import { useAchievements, useChallenges, useClaimQuest, useQuests } from '@/api/hooks';
import type { Quest } from '@/api/types';
import { CollectiveQuestCard, QuestCard } from '@/components/game';
import { HeroAction } from '@/components/art/HeroAction';
import { WorldBanner } from '@/components/art/WorldBanner';
import { Async, Card, EmptyState, Icon, Notice, Row, Screen, Section, Segmented, T } from '@/components/ui';
import { colors, space } from '@/theme';

type Tab = 'daily' | 'weekly' | 'monthly' | 'milestones';

export default function Quests() {
  const quests = useQuests();
  const challenges = useChallenges();
  const achievements = useAchievements();
  const claim = useQueuedMutation(useClaimQuest(), (id: string) => ({ kind: 'claim', method: 'POST', path: `/quests/${id}/claim`, label: 'Claim a quest reward' }));
  const [tab, setTab] = useState<Tab>('daily');
  const { width: windowWidth } = useWindowDimensions();
  // Derive one fixed width from the content column so every card is identical
  // and exactly two cards fit in the viewport with one consistent gap.
  // Keep the earlier editorial layout: one full-width card per carousel page.
  // The remaining quests stay available through horizontal swiping.
  const questCardWidth = Math.min(520, Math.max(280, windowWidth - 64));

  const count = (list: Quest[] | undefined) => list?.filter((q) => q.status === 'completed').length ?? 0;
  return (
    <Screen title="Quests" subtitle="Small, honest errands. Do what suits today." bottomInset={space.md} refreshing={quests.isRefetching} onRefresh={() => { void quests.refetch(); void challenges.refetch(); }}>
      <WorldBanner screen="quests" />
      <OfflineBanner />
      <Async query={quests}>
        {(q) => {
          const list = q[tab];
          return (
            <>
              <Segmented<Tab>
                value={tab}
                onChange={setTab}
                options={[
                  { value: 'daily', label: `Daily${count(q.daily) ? ' •' : ''}` },
                  { value: 'weekly', label: `Weekly${count(q.weekly) ? ' •' : ''}` },
                  { value: 'monthly', label: `Monthly${count(q.monthly) ? ' •' : ''}` },
                  { value: 'milestones', label: `Lifetime${count(q.milestones) ? ' •' : ''}` },
                ]}
              />
              <View style={{ marginTop: space.lg }}>
                {claim.error ? <Notice tone="danger">{errorMessage(claim.error)}</Notice> : null}
                {claim.queued ? <Notice tone="warning">You are offline. The claim is saved on this device and will go through when you reconnect.</Notice> : null}
                {list.length === 0 ? (
                  <EmptyState icon="scroll" title="Nothing here right now" body={tab === 'milestones' ? 'Every milestone on offer is complete.' : 'New quests arrive with the next day, week or month.'} />
                ) : (
                  <>
                    <ScrollView
                      horizontal
                      showsHorizontalScrollIndicator={false}
                      decelerationRate="fast"
                      snapToInterval={questCardWidth + space.md}
                      snapToAlignment="start"
                      contentContainerStyle={{ gap: space.md, paddingRight: space.lg }}
                      accessibilityLabel={`${list.length} ${tab} quests`}>
                      {list.map((quest) => (
                        <View key={quest.id} style={{ width: questCardWidth }}>
                          <QuestCard
                            quest={quest}
                            onClaim={() => claim.mutate(quest.id)}
                            claiming={claim.isPending && claim.variables === quest.id}
                            style={{ marginBottom: 0, minHeight: 220, justifyContent: 'space-between' }}
                          />
                        </View>
                      ))}
                    </ScrollView>
                    {list.length > 1 ? <T variant="tiny" center style={{ marginTop: space.sm }}>Swipe to explore · {list.length} quests</T> : null}
                  </>
                )}
                {tab === 'daily' ? <T variant="tiny" center>Missed a day? Nothing is taken away. Tomorrow brings a fresh three.</T> : null}
              </View>

              {q.events.length > 0 ? (
                <Section title="Events">
                  {q.events.map((quest) => <QuestCard key={quest.id} quest={quest} onClaim={() => claim.mutate(quest.id)} claiming={claim.isPending && claim.variables === quest.id} />)}
                </Section>
              ) : null}

              <Section title="Shared goals">
                {q.collective.map((c) => <CollectiveQuestCard key={`${c.scope}:${c.scopeId ?? ''}:${c.key}`} quest={c} />)}
                {!q.collective.some((c) => c.scope === 'guild') ? (
                  <Card onPress={() => router.push('/guilds')}>
                    <Row><Icon name="banner" color={colors.lume} /><View style={{ flex: 1 }}><T variant="heading">Join a guild</T><T variant="small">Guilds take on weekly quests together.</T></View><Icon name="chevronRight" size={16} color={colors.textFaint} /></Row>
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
