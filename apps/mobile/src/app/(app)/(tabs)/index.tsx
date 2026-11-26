import { getClass, getRace, getRank } from '@ascensis/engine';
import { useT, trMaybe, getLocale } from '@/lib/i18n';
import { router } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useActivities, useClaimQuest, useDaily, useFriends, useMe, useNotifications, useOverview, useQuests } from '@/api/hooks';
import { Avatar } from '@/components/art/Avatar';
import { RankBadge } from '@/components/art/Crest';
import { WorldBanner } from '@/components/art/WorldBanner';
import { ActivityRow, EvolutionCard, QuestCard } from '@/components/game';
import { MindCards, MindRow } from '@/components/game/MindCards';
import { OfflineBanner } from '@/components/game/OfflineBanner';
import { WellbeingCard } from '@/components/game/WellbeingCard';
import { BeltReminderCard } from '@/components/game/BeltReminderCard';
import { CoachWorkoutCard } from '@/components/coach/CoachWorkoutCard';
import { useQueuedMutation, type XpDayMeter } from '@/api/training';
import Animated from 'react-native-reanimated';
import { Appear, Async, Button, Card, CountUp, EmptyState, IconButton, motion, Notice, Pill, ProgressBar, Row, Screen, Section, T } from '@/components/ui';
import type { Overview, Quest } from '@/api/types';
import { copy, isReality } from '@/edition';
import { formatNumber } from '@/lib/format';
import { useOutbox } from '@/stores/outbox';
import { SportHomeCard } from '@/components/game/SportHomeCard';
import { hubsFor } from '@/components/game/SportHub';
import { colors, confidenceColor, confidenceLabel, space } from '@/theme';

// Sunday first. Portuguese: domingo, segunda, terça, quarta, quinta, sexta, sábado.
const WEEKDAYS = getLocale() === 'pt' ? ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'] : ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

export default function Dashboard() {
  const { t } = useT();
  const overview = useOverview();
  const me = useMe();
  // One card on Home for the athlete's primary sport that has a hub; nobody else fetches one.
  const primaryHub = hubsFor(me.data?.disciplines)[0] ?? null;
  const quests = useQuests();
  const daily = useDaily(7);
  const recent = useActivities();
  const friends = useFriends();
  const notifications = useNotifications();
  const claim = useQueuedMutation(useClaimQuest(), (id: string) => ({ kind: 'claim', method: 'POST', path: `/quests/${id}/claim`, label: t('a.dash.claimQueued') }));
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
          const openQuests = [...(quests.data?.daily ?? []), ...(quests.data?.weekly ?? [])]
            .filter((q) => q.status !== 'claimed')
            .sort((a, b) => Number(b.status === 'completed') - Number(a.status === 'completed') || b.progress / b.target - a.progress / a.target)
            .slice(0, 3);
          const maxXp = Math.max(1, ...(daily.data?.days.map((d) => d.xp) ?? [1]));

          // Reality leads with today and the athlete's rank; the first open goal lives in the Today card.
          const shownQuests = isReality ? openQuests.slice(1) : openQuests;
          const headerBlock = (
            <>
              {/* Identity */}
              <Row style={{ marginBottom: space.lg }}>
                <Pressable accessibilityRole="button" accessibilityLabel={t('a.dash.profile')} onPress={() => router.navigate('/character')}>
                  <Avatar photoUrl={me.data?.photoUrl} sex={me.data?.profile.sex} size={44} label={t('a.dash.profilePhoto')} />
                </Pressable>
                <View style={{ flex: 1 }}>
                  <T variant="label" color={race?.palette.primary ?? colors.textMuted}>{[race?.name, cls?.name].filter(Boolean).join(' · ')}</T>
                  <T variant="title" numberOfLines={1}>{o.character.name}</T>
                  {o.character.title ? <T variant="lore" style={{ fontSize: 15, lineHeight: 19 }}>{o.character.title}</T> : null}
                </View>
                <IconButton name="bell" label={t('a.dash.notifications')} onPress={() => router.push('/notifications')} badge={notifications.data?.unread} />
                <IconButton name="gear" label={t('a.dash.settings')} onPress={() => router.push('/settings')} />
              </Row>
            </>
          );
          const powerBlock = (
            <>
              {/* Editorial power feature: the numbers and rank stay central. */}
              <Card onPress={() => router.push('/power')} label={t('a.dash.powerRank')} style={styles.heroCard}>
                <View style={styles.heroCopy}>
                  <Row style={{ justifyContent: 'space-between' }}>
                    <View>
                      <T variant="label">{t('a.dash.power')}</T>
                      <T variant="number">{formatNumber(o.power.overall)}</T>
                    </View>
                    <RankBadge rankKey={o.character.rankKey} size={54} />
                  </Row>
                  <Row style={{ justifyContent: 'space-between', marginTop: space.md }}>
                    <View style={{ flex: 1 }}>
                      <T variant="heading" color={rank?.color}>{rank?.name}</T>
                      {o.rank.next ? <T variant="tiny">{t('a.dash.next', { name: getRank(o.rank.next.rankKey)?.name ?? o.rank.next.name, pct: Math.round(o.rank.next.progress * 100) })}</T> : <T variant="tiny">{t('a.dash.summit')}</T>}
                    </View>
                    <Pill label={confidenceLabel[o.power.confidenceLevel] ?? t('a.dash.notAssessed')} color={confidenceColor[o.power.confidenceLevel]} />
                  </Row>
                </View>
              </Card>
            </>
          );
          const levelRowBlock = (
            <>
              <Row align="stretch" gap={space.md} style={{ marginTop: space.md }}>
                <Card style={styles.levelCard} onPress={() => router.push('/progress-log')} label={t('a.dash.levelLabel', { level: o.level.level, into: formatNumber(o.level.xpIntoLevel), next: formatNumber(o.level.xpForNextLevel) })}>
                  <T variant="label">{t('a.dash.level')}</T>
                  <T variant="numberSmall">{o.level.level}</T>
                  <View style={{ flex: 1 }} />
                  <T variant="tiny" numberOfLines={1}><CountUp value={o.level.xpIntoLevel} format={formatNumber} />/{formatNumber(o.level.xpForNextLevel)} XP</T>
                  <View style={{ marginTop: space.xs }}><ProgressBar value={o.level.xpIntoLevel} max={Math.max(1, o.level.xpForNextLevel)} /></View>
                </Card>
                <EvolutionCard raceKey={o.character.raceKey} evolutions={o.evolutions} style={{ flex: 1 }} />
              </Row>
            </>
          );
          const attentionBlock = (
            <>
              {/* Things that need attention, at most a couple, never a wall */}
              <View style={{ marginTop: space.md }}><OfflineBanner /></View>
              {pending.some((p) => p.rejection) ? <Notice tone="danger" title={t('a.dash.refusedTitle')}>{t('a.dash.refusedBody')}</Notice> : null}
              <CoachWorkoutCard />
              <WellbeingCard />
              <BeltReminderCard />
            </>
          );
          const weekBlock = (
            <>
              {/* Daily progression */}
              <Section title={t('a.dash.week')} action={t('a.dash.history')} onAction={() => router.push('/activities')}>
                <View style={styles.weeklyFeature}>
                  <Card style={styles.weeklyCard}>
                  <Row style={{ justifyContent: 'space-between', marginBottom: space.md }}>
                    <View><T variant="numberSmall">+<CountUp value={o.xpToday} format={formatNumber} /> XP</T><T variant="label">{t('a.dash.today')}</T></View>
                    <View style={{ alignItems: 'flex-end' }}><T variant="numberSmall">{daily.data?.days.reduce((s, d) => s + d.sessions, 0) ?? 0}</T><T variant="label">{t('a.dash.sessions7')}</T></View>
                  </Row>
                  <Row align="flex-end" gap={space.sm} style={{ height: 64 }}>
                    {(daily.data?.days ?? []).map((d) => (
                      <View key={d.date} style={{ flex: 1, alignItems: 'center' }} accessibilityLabel={trMaybe(`${d.date}: ${d.xp} experience, ${d.sessions} sessions`)}>
                        <View style={{ width: '70%', height: Math.max(3, (d.xp / maxXp) * 40), borderRadius: 3, backgroundColor: d.date === o.today ? colors.gold : d.xp > 0 ? colors.textFaint : colors.line }} />
                        <T variant="tiny" color={d.date === o.today ? colors.gold : colors.textFaint} style={{ marginTop: 4 }}>{WEEKDAYS[new Date(`${d.date}T12:00:00`).getDay()]}</T>
                      </View>
                    ))}
                  </Row>
                  {isReality ? null : <XpMeter meter={(o as { xpDay?: XpDayMeter }).xpDay} />}
                  <T variant="tiny" center style={{ marginTop: space.sm }}>{t('a.dash.restNote')}</T>
                  </Card>
                </View>
              </Section>
            </>
          );
          const mindBlock = (
            <>
              {/* Mind games: the daily streak beside the Mind score */}
              <MindCards />
            </>
          );
          const friendsBlock = (
            <>
              {/* Friends */}
              <Section title={t('a.dash.friends')} action={t('a.dash.seeAll')} onAction={() => router.push('/friends')}>
                {friends.data?.friends.length ? (
                  <Card style={styles.friendsCard}>
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.lg }}>
                      {friends.data.friends.slice(0, 8).map(({ player }) => (
                        <Pressable key={player.userId} accessibilityRole="button" accessibilityLabel={t('a.dash.openPlayer', { name: player.name })} onPress={() => router.push(`/players/${player.userId}`)} style={({ pressed }) => [styles.friendItem, pressed ? { opacity: 0.7 } : null]}>
                          <Avatar photoUrl={player.photoUrl} size={52} label={`${player.name}'s profile photo`} />
                          <T variant="tiny" center numberOfLines={1} style={{ width: 66, marginTop: space.xs }}>{player.name}</T>
                        </Pressable>
                      ))}
                    </ScrollView>
                  </Card>
                ) : (
                  <Card><T variant="small" center>{t('a.dash.noFriends')}</T></Card>
                )}
              </Section>
            </>
          );
          const questsBlock = (
            <>
              {/* Quests */}
              <Section title={t('a.dash.quests')} action={t('a.dash.allQuests')} onAction={() => router.push('/quests')}>
                {quests.isLoading ? null : shownQuests.length === 0 ? (
                  <Card><T variant="small" center>{t('a.dash.questsDone')}</T></Card>
                ) : (
                  <>
                    <ScrollView
                      horizontal
                      showsHorizontalScrollIndicator={false}
                      decelerationRate="fast"
                      snapToInterval={questCardWidth + space.md}
                      snapToAlignment="start"
                      contentContainerStyle={{ gap: space.md, paddingRight: space.lg }}
                      accessibilityLabel={trMaybe(`${shownQuests.length} active quests`)}>
                      {shownQuests.map((q) => (
                        // A claimed quest fades out and the next one slides into its place.
                        <Appear key={q.id} enter={false} style={{ width: questCardWidth }}>
                          <QuestCard
                            quest={q}
                            onClaim={() => claim.mutate(q.id)}
                            claiming={claim.isPending && claim.variables === q.id}
                            style={{ marginBottom: 0, minHeight: 220, justifyContent: 'space-between' }}
                          />
                        </Appear>
                      ))}
                    </ScrollView>
                    {shownQuests.length > 1 ? <T variant="tiny" center style={{ marginTop: space.sm }}>{t('a.dash.swipe', { count: shownQuests.length })}</T> : null}
                  </>
                )}
              </Section>
            </>
          );
          const recentBlock = (
            <>
              {/* Recent activity */}
              <Section title={t('a.dash.recent')} action={t('a.dash.seeAll')} onAction={() => router.push('/activities')}>
                {recent.data && recent.data.items.length === 0 ? (
                  <Card><EmptyState icon="footprint" title={t('a.dash.emptyTitle')} body={t('a.dash.emptyBody')} action={t('a.dash.logActivity')} onAction={() => router.push('/log')} /></Card>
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
            </>
          );
          const bannerBlock = (
            <>
              <WorldBanner screen="character" style={{ marginTop: 18, marginBottom: 0 }} />
            </>
          );
          const sessionsToday = daily.data?.days.find((d) => d.date === o.today)?.sessions ?? 0;

          if (isReality) {
            return (
              <>
                {headerBlock}
                <TodayCard sessionsToday={sessionsToday} xpToday={o.xpToday} goal={openQuests[0] ?? null} goalsLoading={quests.isLoading} onClaim={(id) => claim.mutate(id)} claiming={claim.isPending} />
                <RankCard o={o} />
                {attentionBlock}
                {weekBlock}
                <SportHomeCard hub={primaryHub} style={{ marginTop: space.lg }} />
                {shownQuests.length > 0 ? <Appear enter={false}>{questsBlock}</Appear> : null}
                {recentBlock}
                <MindRow />
                {friendsBlock}
              </>
            );
          }

          return (
            <>
              {headerBlock}
              {powerBlock}
              {levelRowBlock}
              {attentionBlock}
              {weekBlock}
              <SportHomeCard hub={primaryHub} style={{ marginTop: space.lg }} />
              {mindBlock}
              {friendsBlock}
              {questsBlock}
              {recentBlock}
              {bannerBlock}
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
  friendsCard: { paddingVertical: space.lg, paddingHorizontal: space.lg },
  friendItem: { alignItems: 'center', width: 66 },
});

/**
 * Reality: the first thing on Home. Whether you have trained today, what it
 * earned, the way to log or start a session, and the next open goal.
 */
function TodayCard({ sessionsToday, xpToday, goal, goalsLoading, onClaim, claiming }: { sessionsToday: number; xpToday: number; goal: Quest | null; goalsLoading: boolean; onClaim: (id: string) => void; claiming: boolean }) {
  const { t } = useT();
  const trained = sessionsToday > 0;
  return (
    <Card label={t('a.dash.todayTitle')}>
      <Row style={{ justifyContent: 'space-between' }}>
        <T variant="label">{t('a.dash.todayTitle')}</T>
        <T variant="small" color={xpToday > 0 ? colors.gold : colors.textMuted}>+<CountUp value={xpToday} format={formatNumber} /> XP</T>
      </Row>
      <T variant="heading" style={{ marginTop: space.xs }}>
        {trained ? (sessionsToday === 1 ? t('a.dash.trainedOne') : t('a.dash.trainedMany', { count: sessionsToday })) : t('a.dash.notTrained')}
      </T>
      <Row gap={space.sm} style={{ marginTop: space.md }}>
        <Button label={t('a.dash.logWorkout')} icon="plus" onPress={() => router.push('/log')} style={{ flex: 1 }} />
        <Button label={t('a.dash.startSession')} icon="clock" variant="secondary" onPress={() => router.push('/start')} />
      </Row>
      {goalsLoading ? null : (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={trMaybe(goal ? `${t('a.dash.nextGoal')}: ${goal.title}` : t('a.dash.questsDone'))}
          onPress={() => router.push('/quests')}
          style={({ pressed }) => ({ marginTop: space.lg, paddingTop: space.md, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line, opacity: pressed ? 0.7 : 1 })}>
          {goal ? (
            // Keyed on the goal: once one is claimed the next fades in.
            <Animated.View key={goal.id} entering={motion.fade}>
              <Row style={{ justifyContent: 'space-between' }}>
                <T variant="label">{t('a.dash.nextGoal')}</T>
                <T variant="tiny">+{goal.reward.xp} XP</T>
              </Row>
              <T variant="bodyStrong" numberOfLines={1} style={{ marginTop: space.xs }}>{goal.title}</T>
              {goal.status === 'completed' ? (
                <Button label={t('a.dash.claim')} small icon="check" onPress={() => onClaim(goal.id)} loading={claiming} style={{ marginTop: space.sm, alignSelf: 'flex-start' }} />
              ) : (
                <>
                  <View style={{ marginTop: space.sm }}><ProgressBar value={goal.progress} max={Math.max(1, goal.target)} /></View>
                  <T variant="tiny" style={{ marginTop: space.xs }}>{formatNumber(goal.progress)} / {formatNumber(goal.target)}</T>
                </>
              )}
            </Animated.View>
          ) : (
            <Animated.View key="done" entering={motion.fade}><T variant="small">{t('a.dash.questsDone')}</T></Animated.View>
          )}
        </Pressable>
      )}
    </Card>
  );
}

/**
 * Reality: the rank leads (a real athlete reads "Novice, 67% to Active"
 * better than a power number), with power, level and athlete profile below it.
 */
function RankCard({ o }: { o: Overview }) {
  const { t } = useT();
  const rank = getRank(o.character.rankKey);
  const race = getRace(o.character.raceKey);
  const next = o.rank.next;
  const ready = o.evolutions.find((e) => e.eligible);
  return (
    <Card onPress={() => router.push('/power')} label={t('a.dash.powerRank')} style={{ marginTop: space.md }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <View style={{ flex: 1 }}>
          <T variant="label">{t('a.dash.rank')}</T>
          <T variant="title" color={rank?.color}>{rank?.name}</T>
        </View>
        <RankBadge rankKey={o.character.rankKey} size={54} />
      </Row>
      {next ? (
        <View style={{ marginTop: space.sm }}>
          <ProgressBar value={next.progress} max={1} color={rank?.color} />
          <T variant="tiny" style={{ marginTop: space.xs }}>{t('a.dash.next', { name: getRank(next.rankKey)?.name ?? next.name, pct: Math.round(next.progress * 100) })}</T>
        </View>
      ) : <T variant="tiny" style={{ marginTop: space.xs }}>{t('a.dash.summit')}</T>}
      <Row style={{ marginTop: space.md, justifyContent: 'space-between' }}>
        <T variant="small">{t('a.dash.powerValue', { value: formatNumber(o.power.overall) })}</T>
        <Pill label={confidenceLabel[o.power.confidenceLevel] ?? t('a.dash.notAssessed')} color={confidenceColor[o.power.confidenceLevel]} />
      </Row>
      <Row align="stretch" style={{ marginTop: space.md, paddingTop: space.md, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line }}>
        <Pressable accessibilityRole="button" accessibilityLabel={t('a.dash.levelLabel', { level: o.level.level, into: formatNumber(o.level.xpIntoLevel), next: formatNumber(o.level.xpForNextLevel) })} onPress={() => router.push('/progress-log')} style={({ pressed }) => ({ flex: 1, paddingRight: space.md, opacity: pressed ? 0.7 : 1 })}>
          <T variant="label">{t('a.dash.level')} {o.level.level}</T>
          <View style={{ marginTop: space.xs }}><ProgressBar value={o.level.xpIntoLevel} max={Math.max(1, o.level.xpForNextLevel)} /></View>
          <T variant="tiny" numberOfLines={1} style={{ marginTop: space.xs }}><CountUp value={o.level.xpIntoLevel} format={formatNumber} />/{formatNumber(o.level.xpForNextLevel)} XP</T>
        </Pressable>
        <View style={{ width: StyleSheet.hairlineWidth, backgroundColor: colors.line }} />
        <Pressable accessibilityRole="button" accessibilityLabel={trMaybe(copy.evolutionTitle)} onPress={() => router.push('/evolution')} style={({ pressed }) => ({ flex: 1, paddingLeft: space.md, opacity: pressed ? 0.7 : 1 })}>
          <T variant="label">{copy.evolutionTitle}</T>
          <T variant="bodyStrong" numberOfLines={1} style={{ marginTop: space.xs }}>{race?.name}</T>
          <T variant="tiny" numberOfLines={1} color={ready ? colors.lume : colors.textMuted}>{ready ? t('a.dash.profileReady', { name: ready.name }) : race?.aspect}</T>
        </Pressable>
      </Row>
    </Card>
  );
}

/** Today's XP against the daily caps, and what the next session would pay (A5). */
function XpMeter({ meter }: { meter?: XpDayMeter }) {
  const { t } = useT();
  if (!meter) return null;
  const next = meter.nextSessionMultiplier === 1 ? t('a.dash.fullXp') : meter.nextSessionMultiplier > 0 ? t('a.dash.halfXp') : t('a.dash.noXp');
  const capped = meter.activity.earned >= meter.activity.cap;
  return (
    <View style={{ marginTop: space.md }} accessibilityLabel={t('a.dash.meterLabel', { earned: meter.activity.earned, cap: meter.activity.cap, next })}>
      <Row style={{ justifyContent: 'space-between', marginBottom: space.xs }}>
        <T variant="tiny">{t('a.dash.trainingXp', { earned: meter.activity.earned, cap: meter.activity.cap })}</T>
        <T variant="tiny">{t('a.dash.restXp', { earned: meter.lifestyle.earned, cap: meter.lifestyle.cap })}</T>
      </Row>
      <ProgressBar value={meter.activity.earned} max={meter.activity.cap} color={capped ? colors.textMuted : colors.gold} />
      <T variant="tiny" style={{ marginTop: space.xs }}>{capped ? t('a.dash.capped') : t('a.dash.nextSession', { next })}</T>
    </View>
  );
}
