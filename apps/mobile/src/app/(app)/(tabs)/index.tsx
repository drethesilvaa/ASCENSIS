import { getClass, getRace, getRank } from '@ascensis/engine';
import { router } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useActivities, useClaimQuest, useDaily, useFriends, useMe, useNotifications, useOverview, useQuests } from '@/api/hooks';
import { Avatar } from '@/components/art/Avatar';
import { RankBadge } from '@/components/art/Crest';
import { WorldBanner } from '@/components/art/WorldBanner';
import { ActivityRow, AttributeRing, EvolutionCard, QuestCard, Stat } from '@/components/game';
import { OfflineBanner } from '@/components/game/OfflineBanner';
import { WellbeingCard } from '@/components/game/WellbeingCard';
import { useQueuedMutation, type XpDayMeter } from '@/api/training';
import { Async, Card, EmptyState, Icon, IconButton, Notice, Pill, ProgressBar, Row, Screen, Section, T } from '@/components/ui';
import { formatNumber } from '@/lib/format';
import { useOutbox } from '@/stores/outbox';
import { colors, confidenceColor, confidenceLabel, space } from '@/theme';

const WEEKDAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

export default function Dashboard() {
  const overview = useOverview();
  const me = useMe();
  const quests = useQuests();
  const daily = useDaily(7);
  const recent = useActivities();
  const friends = useFriends();
  const notifications = useNotifications();
  const claim = useQueuedMutation(useClaimQuest(), (id: string) => ({ kind: 'claim', method: 'POST', path: `/quests/${id}/claim`, label: 'Claim a quest reward' }));
  const pending = useOutbox((s) => s.items);
  const { width: windowWidth } = useWindowDimensions();
  const questCardWidth = Math.min(520, Math.max(280, windowWidth - 64));

  const refresh = () => {
    void overview.refetch();
    void quests.refetch();
    void daily.refetch();
    void recent.refetch();
    void friends.refetch();
    void notifications.refetch();
  };

  return (
    <Screen bottomInset={space.md} refreshing={overview.isRefetching} onRefresh={refresh} glow={getRace(overview.data?.character.raceKey ?? 'human')?.palette.glow}>
      <Async query={overview}>
        {(o) => {
          const race = getRace(o.character.raceKey);
          const rank = getRank(o.character.rankKey);
          const cls = o.character.classKey ? getClass(o.character.classKey) : null;
          const top = o.power.specializations[0];
          const core = o.attributes.filter((a) => a.layer === 'core');
          const openQuests = [...(quests.data?.daily ?? []), ...(quests.data?.weekly ?? [])]
            .filter((q) => q.status !== 'claimed')
            .sort((a, b) => Number(b.status === 'completed') - Number(a.status === 'completed') || b.progress / b.target - a.progress / a.target)
            .slice(0, 3);
          const prompt = o.reassessments.find((r) => r.priority <= 2);
          const maxXp = Math.max(1, ...(daily.data?.days.map((d) => d.xp) ?? [1]));

          return (
            <>
              {/* Identity */}
              <Row style={{ marginBottom: space.lg }}>
                <Pressable accessibilityRole="button" accessibilityLabel="Your profile" onPress={() => router.push('/profile')}>
                  <Avatar photoUrl={me.data?.photoUrl} sex={me.data?.profile.sex} size={44} label="Your profile photo" />
                </Pressable>
                <View style={{ flex: 1 }}>
                  <T variant="label" color={race?.palette.primary ?? colors.textMuted}>{[race?.name, cls?.name].filter(Boolean).join(' · ')}</T>
                  <T variant="title" numberOfLines={1}>{o.character.name}</T>
                  {o.character.title ? <T variant="lore" style={{ fontSize: 15, lineHeight: 19 }}>{o.character.title}</T> : null}
                </View>
                <IconButton name="bell" label="Notifications" onPress={() => router.push('/notifications')} badge={notifications.data?.unread} />
                <IconButton name="gear" label="Settings" onPress={() => router.push('/settings')} />
              </Row>

              {/* Editorial power feature: the numbers and rank stay central. */}
              <Card onPress={() => router.push('/power')} label="Power and rank" style={styles.heroCard}>
                <View style={styles.heroCopy}>
                  <Row style={{ justifyContent: 'space-between' }}>
                    <View>
                      <T variant="label">Overall power</T>
                      <T variant="number">{formatNumber(o.power.overall)}</T>
                    </View>
                    <RankBadge rankKey={o.character.rankKey} size={54} />
                  </Row>
                  <Row style={{ justifyContent: 'space-between', marginTop: space.md }}>
                    <View style={{ flex: 1 }}>
                      <T variant="heading" color={rank?.color}>{rank?.name}</T>
                      {o.rank.next ? <T variant="tiny">Next: {o.rank.next.name} · {Math.round(o.rank.next.progress * 100)}%</T> : <T variant="tiny">The summit</T>}
                    </View>
                    <Pill label={confidenceLabel[o.power.confidenceLevel] ?? 'Not assessed'} color={confidenceColor[o.power.confidenceLevel]} />
                  </Row>
                </View>
                <View style={styles.statRow}>
                  <Stat label="Physical" value={o.power.physical} />
                  <View style={styles.statDivider} />
                  <Stat label={top ? top.name : 'Discipline'} value={top ? top.power : '—'} />
                  <View style={styles.statDivider} />
                  <Stat label="Potential" value={o.potential.band === 'uncharted' ? '?' : o.potential.score} color={colors.lume} />
                </View>
              </Card>

              <Row align="stretch" gap={space.md} style={{ marginTop: space.md }}>
                <Card style={styles.levelCard} label={`Level ${o.level.level}, ${formatNumber(o.level.xpIntoLevel)} of ${formatNumber(o.level.xpForNextLevel)} XP`}>
                  <T variant="label">Level</T>
                  <T variant="numberSmall">{o.level.level}</T>
                  <View style={{ flex: 1 }} />
                  <T variant="tiny" numberOfLines={1}>{formatNumber(o.level.xpIntoLevel)}/{formatNumber(o.level.xpForNextLevel)} XP</T>
                  <View style={{ marginTop: space.xs }}><ProgressBar value={o.level.xpIntoLevel} max={Math.max(1, o.level.xpForNextLevel)} /></View>
                </Card>
                <EvolutionCard raceKey={o.character.raceKey} evolutions={o.evolutions} style={{ flex: 1 }} />
              </Row>

              {/* Things that need attention — at most a couple, never a wall */}
              <View style={{ marginTop: space.md }}><OfflineBanner /></View>
              {pending.some((p) => p.rejection) ? <Notice tone="danger" title="An offline change was refused">See Settings to review it.</Notice> : null}
              <WellbeingCard />
              {o.rediscovery[0] ? (
                <Card accent={colors.warning} style={{ marginTop: space.md }}>
                  <Row><Icon name="ember" color={colors.warning} /><View style={{ flex: 1 }}><T variant="heading" color={colors.warning}>Rekindling</T><T variant="small">Welcome back. Your history stands, and XP comes {Math.round((o.rediscovery[0].xpMultiplier - 1) * 100)}% easier until {o.rediscovery[0].endsAt}.</T></View></Row>
                </Card>
              ) : null}
              {prompt ? (
                <Card onPress={() => router.push(`/attributes/${prompt.attributeKey}`)} style={{ marginTop: space.md }}>
                  <Row><Icon name="refresh" color={colors.warning} /><View style={{ flex: 1 }}><T variant="heading">Reassessment suggested</T><T variant="small">{prompt.message}</T></View><Icon name="chevronRight" size={16} color={colors.textFaint} /></Row>
                </Card>
              ) : null}

              {/* Daily progression */}
              <Section title="This week" action="History" onAction={() => router.push('/activities')}>
                <View style={styles.weeklyFeature}>
                  <Card style={styles.weeklyCard}>
                  <Row style={{ justifyContent: 'space-between', marginBottom: space.md }}>
                    <View><T variant="numberSmall">+{formatNumber(o.xpToday)} XP</T><T variant="label">Today</T></View>
                    <View style={{ alignItems: 'flex-end' }}><T variant="numberSmall">{daily.data?.days.reduce((s, d) => s + d.sessions, 0) ?? 0}</T><T variant="label">Sessions · 7 days</T></View>
                  </Row>
                  <Row align="flex-end" gap={space.sm} style={{ height: 64 }}>
                    {(daily.data?.days ?? []).map((d) => (
                      <View key={d.date} style={{ flex: 1, alignItems: 'center' }} accessibilityLabel={`${d.date}: ${d.xp} experience, ${d.sessions} sessions`}>
                        <View style={{ width: '70%', height: Math.max(3, (d.xp / maxXp) * 40), borderRadius: 3, backgroundColor: d.date === o.today ? colors.gold : d.xp > 0 ? colors.textFaint : colors.line }} />
                        <T variant="tiny" color={d.date === o.today ? colors.gold : colors.textFaint} style={{ marginTop: 4 }}>{WEEKDAYS[new Date(`${d.date}T12:00:00`).getDay()]}</T>
                      </View>
                    ))}
                  </Row>
                  <XpMeter meter={(o as { xpDay?: XpDayMeter }).xpDay} />
                  <T variant="tiny" center style={{ marginTop: space.sm }}>Rest days are part of the climb. Nothing is lost by taking one.</T>
                  </Card>
                </View>
              </Section>

              {/* Quests */}
              <Section title="Active quests" action="All quests" onAction={() => router.push('/quests')}>
                {quests.isLoading ? null : openQuests.length === 0 ? (
                  <Card><T variant="small" center>Every quest for now is done. New ones arrive tomorrow.</T></Card>
                ) : (
                  <>
                    <ScrollView
                      horizontal
                      showsHorizontalScrollIndicator={false}
                      decelerationRate="fast"
                      snapToInterval={questCardWidth + space.md}
                      snapToAlignment="start"
                      contentContainerStyle={{ gap: space.md, paddingRight: space.lg }}
                      accessibilityLabel={`${openQuests.length} active quests`}>
                      {openQuests.map((q) => (
                        <View key={q.id} style={{ width: questCardWidth }}>
                          <QuestCard
                            quest={q}
                            onClaim={() => claim.mutate(q.id)}
                            claiming={claim.isPending && claim.variables === q.id}
                            style={{ marginBottom: 0, minHeight: 220, justifyContent: 'space-between' }}
                          />
                        </View>
                      ))}
                    </ScrollView>
                    {openQuests.length > 1 ? <T variant="tiny" center style={{ marginTop: space.sm }}>Swipe to explore · {openQuests.length} quests</T> : null}
                  </>
                )}
              </Section>

              {/* Attributes */}
              <Section title="Attributes" action="Character" onAction={() => router.push('/character')}>
                <Card style={styles.attributeCard}>
                  <View style={styles.attributeGrid}>
                    {core.map((a) => <AttributeRing key={a.key} attribute={a} onPress={() => router.push(`/attributes/${a.key}`)} />)}
                  </View>
                </Card>
              </Section>

              {/* Recent activity */}
              <Section title="Recent activity" action="See all" onAction={() => router.push('/activities')}>
                {recent.data && recent.data.items.length === 0 ? (
                  <Card><EmptyState icon="footprint" title="Your ledger is empty" body="Log your first activity — a run, a lift, last night's sleep — and your character starts to move." action="Log an activity" onAction={() => router.push('/log')} /></Card>
                ) : (
                  <Card style={{ paddingVertical: space.xs }}>
                    {(recent.data?.items ?? []).slice(0, 4).map((a, i) => (
                      <View key={a.id} style={i > 0 ? { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line } : null}>
                        <ActivityRow activity={a} />
                      </View>
                    ))}
                  </Card>
                )}
              </Section>

              <Section title="Friends" action="See all" onAction={() => router.push('/friends')}>
                {friends.data?.friends.length ? (
                  <Card style={styles.friendsCard}>
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.lg }}>
                      {friends.data.friends.slice(0, 8).map(({ player }) => (
                        <Pressable key={player.userId} accessibilityRole="button" accessibilityLabel={`Open ${player.name}'s profile`} onPress={() => router.push(`/players/${player.userId}`)} style={({ pressed }) => [styles.friendItem, pressed ? { opacity: 0.7 } : null]}>
                          <Avatar photoUrl={player.photoUrl} size={52} label={`${player.name}'s profile photo`} />
                          <T variant="tiny" center numberOfLines={1} style={{ width: 66, marginTop: space.xs }}>{player.name}</T>
                        </Pressable>
                      ))}
                    </ScrollView>
                  </Card>
                ) : (
                  <Card><T variant="small" center>No friends yet. Find other climbers to share the ascent.</T></Card>
                )}
              </Section>

              <WorldBanner screen="character" style={{ marginTop: 18, marginBottom: 0 }} />
            </>
          );
        }}
      </Async>
    </Screen>
  );
}

const styles = StyleSheet.create({
  levelCard: { width: 96, paddingHorizontal: space.md },
  heroCard: { padding: 0, overflow: 'hidden', position: 'relative' },
  heroAction: { position: 'absolute', right: -8, bottom: 28 },
  weeklyFeature: { position: 'relative', overflow: 'visible' },
  weeklyAction: { position: 'absolute', right: 120, top: -54, zIndex: 2 },
  weeklyCard: { paddingTop: space.xl + space.md },
  heroCopy: { padding: space.lg },
  statRow: { flexDirection: 'row', borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line, paddingVertical: space.lg },
  statDivider: { width: StyleSheet.hairlineWidth, backgroundColor: colors.line },
  attributeCard: { paddingVertical: space.lg },
  attributeGrid: { flexDirection: 'row', flexWrap: 'wrap', rowGap: space.lg, justifyContent: 'space-between' },
  friendsCard: { paddingVertical: space.lg, paddingHorizontal: space.lg },
  friendItem: { alignItems: 'center', width: 66 },
});

/** Today's XP against the daily caps, and what the next session would pay (A5). */
function XpMeter({ meter }: { meter?: XpDayMeter }) {
  if (!meter) return null;
  const next = meter.nextSessionMultiplier === 1 ? 'full XP' : meter.nextSessionMultiplier > 0 ? 'half XP' : 'no XP (recorded only)';
  const capped = meter.activity.earned >= meter.activity.cap;
  return (
    <View style={{ marginTop: space.md }} accessibilityLabel={`Training XP today ${meter.activity.earned} of ${meter.activity.cap}. Next session earns ${next}.`}>
      <Row style={{ justifyContent: 'space-between', marginBottom: space.xs }}>
        <T variant="tiny">Training XP {meter.activity.earned} / {meter.activity.cap}</T>
        <T variant="tiny">Rest and fuel {meter.lifestyle.earned} / {meter.lifestyle.cap}</T>
      </Row>
      <ProgressBar value={meter.activity.earned} max={meter.activity.cap} color={capped ? colors.textMuted : colors.gold} />
      <T variant="tiny" style={{ marginTop: space.xs }}>{capped ? 'Daily XP cap reached — anything else today is recorded without XP.' : `Next training session today: ${next}.`}</T>
    </View>
  );
}
