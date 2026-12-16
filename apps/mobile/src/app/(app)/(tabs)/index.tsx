import { getClass, getRace, getRank, rankTestGap } from '@ascensis/engine';
import { BASELINE_UNTIL, baselineHref, catalogueHref, testHref, trackPromptTap, useNextUnlock, usePromptSeen, useStandardizedCore } from '@/lib/assessmentLinks';
import { useT, trMaybe, getLocale } from '@/lib/i18n';
import { router } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useActivities, useClaimQuest, useDaily, useFriends, useMe, useNotifications, useOverview, useQuests } from '@/api/hooks';
import { Avatar } from '@/components/art/Avatar';
import { RankBadge } from '@/components/art/Crest';
import { WorldBanner } from '@/components/art/WorldBanner';
import { useMyBanner } from '@/components/art/banners';
import { ActivityRow, EvolutionCard, QuestCard } from '@/components/game';
import { MindCards, MindRow } from '@/components/game/MindCards';
import { OfflineBanner } from '@/components/game/OfflineBanner';
import { WellbeingCard } from '@/components/game/WellbeingCard';
import { CycleTodayCard } from '@/components/cycle/CycleCards';
import { BeltReminderCard } from '@/components/game/BeltReminderCard';
import { BaselineCard } from '@/components/game/BaselineCard';
import { CoachWorkoutCard } from '@/components/coach/CoachWorkoutCard';
import { useMyCheckIns } from '@/api/community';
import { useQueuedMutation, type XpDayMeter } from '@/api/training';
import Animated from 'react-native-reanimated';
import { DetectedBanner } from '@/components/game/DetectedBanner';
import { SharingChoiceCard } from '@/components/game/SharingChoice';
import { Appear, Async, Button, Card, CountUp, EmptyState, Icon, IconButton, motion, Notice, Pill, ProgressBar, Row, Screen, Section, T } from '@/components/ui';
import type { Activity, Overview, Quest } from '@/api/types';
import { isReality } from '@/edition';
import { formatNumber } from '@/lib/format';
import { useOutbox } from '@/stores/outbox';
import { SportHomeCard } from '@/components/game/SportHomeCard';
import { HomeHero } from '@/components/game/HomeHero';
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
  // Eight weeks back, for the weekly streak on Reality Home (the API allows up to 60 days).
  const streakDays = useDaily(isReality ? 56 : 7);
  const recent = useActivities();
  // Only the fantasy Home shows friends.
  const friends = useFriends(!isReality);
  const notifications = useNotifications();
  const checkIns = useMyCheckIns();
  const banner = useMyBanner();
  const claim = useQueuedMutation(useClaimQuest(), (id: string) => ({ kind: 'claim', method: 'POST', path: `/quests/${id}/claim`, label: t('a.dash.claimQueued') }));
  const pending = useOutbox((s) => s.items);
  const { width: windowWidth } = useWindowDimensions();
  const questCardWidth = Math.min(520, Math.max(280, windowWidth - 64));

  const refresh = () => {
    void overview.refetch();
    void quests.refetch();
    void daily.refetch();
    if (isReality) void streakDays.refetch();
    void recent.refetch();
    if (!isReality) void friends.refetch();
    void notifications.refetch();
    void checkIns.refetch();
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
                      {gateText(o, t) ? <T variant="tiny" color={colors.gold}>{gateText(o, t)}</T> : o.rank.next ? <T variant="tiny">{t('a.dash.next', { name: getRank(o.rank.next.rankKey)?.name ?? o.rank.next.name, pct: Math.round(o.rank.next.progress * 100) })}</T> : <T variant="tiny">{t('a.dash.summit')}</T>}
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
              <View style={{ marginTop: space.sm }}><OfflineBanner /></View>
              <DetectedBanner />
              <SharingChoiceCard />
              {pending.some((p) => p.rejection) ? <Notice tone="danger" title={t('a.dash.refusedTitle')}>{t('a.dash.refusedBody')}</Notice> : null}
              <BaselineCard />
              <CoachWorkoutCard />
              {checkIns.data?.hasCoach && !checkIns.data.current ? <Card onPress={() => router.push('/coaching/check-in')} label="Weekly check-in"><T variant="bodyStrong">Weekly check-in</T><T variant="small" style={{ marginTop: 2 }}>Tell your coach how the week went.</T></Card> : null}
              <WellbeingCard />
              <CycleTodayCard sex={me.data?.profile.sex} />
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
                <HomeHero
                  typeKey={banner.mainSport}
                  banner={banner.banner}
                  name={o.character.name}
                  kicker={[race?.name, cls?.name].filter(Boolean).join(' · ')}
                  photoUrl={me.data?.photoUrl}
                  sex={me.data?.profile.sex}
                  unread={notifications.data?.unread}
                  xpToday={o.xpToday}
                  xpCap={xpCap((o as { xpDay?: XpDayMeter }).xpDay)}
                  sessionsToday={sessionsToday}
                  meter={(o as { xpDay?: XpDayMeter }).xpDay}
                  profileReady={o.evolutions.find((e) => e.eligible)?.name}
                  insight={todayLine(o, (o as { xpDay?: XpDayMeter }).xpDay, sessionsToday, t)}
                  goal={<GoalCard goal={openQuests[0] ?? null} more={Math.max(0, openQuests.length - 1)} goalsLoading={quests.isLoading} onClaim={(id) => claim.mutate(id)} claiming={claim.isPending} />}
                />
                <RankList o={o} />
                {attentionBlock}
                <WeekCard
                  days={daily.data?.days ?? []}
                  today={o.today}
                  streak={weekStreak(streakDays.data?.days ?? [], o.today)}
                  last={recent.data ? recent.data.items.find((a) => a.category !== 'lifestyle' && a.status !== 'rejected' && a.status !== 'duplicate') ?? null : undefined}
                />
                <SportHomeCard hub={primaryHub} style={{ marginTop: space.lg }} />
                <MindRow />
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
  goal: { marginTop: 0, marginBottom: space.md, paddingVertical: 12 },
  goalRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  lastSession: { marginTop: space.md, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line },
  tiles: { flexDirection: 'row', gap: space.sm, marginTop: space.xl },
  tile: { flex: 1, padding: space.sm + 2 },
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

/** Today's XP ceiling: training plus rest & fuel caps (300 + 60 when the server sends none). */
function xpCap(meter?: XpDayMeter): number {
  return meter ? meter.activity.cap + meter.lifestyle.cap : 360;
}

/** Reality: the next open goal, under the Home ring. */
function GoalCard({ goal, more = 0, goalsLoading, onClaim, claiming }: { goal: Quest | null; more?: number; goalsLoading: boolean; onClaim: (id: string) => void; claiming: boolean }) {
  const { t } = useT();
  if (goalsLoading) return null;
  const label = trMaybe(goal ? `${t('a.dash.nextGoal')}: ${goal.title}` : t('a.dash.questsDone'));
  // The card itself is not a button: a Claim button inside one is hidden from VoiceOver.
  return (
    <Card style={styles.goal}>
      {/* Keyed on the goal: once one is claimed the next fades in. */}
      <Animated.View key={goal?.id ?? 'done'} entering={motion.fade} style={styles.goalRow}>
        <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={() => router.push('/quests')} style={({ pressed }) => [styles.goalRow, { flex: 1 }, pressed ? { opacity: 0.7 } : null]}>
          <Icon name={goal ? 'flag' : 'check'} size={18} color={goal ? colors.success : colors.textMuted} />
          <View style={{ flex: 1 }}>
            {goal ? <T variant="tiny">{more > 0 ? t('a.dash.goalMore', { count: more }) : t('a.dash.nextGoal')}</T> : null}
            <T variant={goal ? 'bodyStrong' : 'small'} numberOfLines={1}>{goal ? goal.title : t('a.dash.questsDone')}</T>
          </View>
          {goal && goal.status !== 'completed' ? (
            <T variant="tiny" color={colors.success}>{goal.target > 1 ? `${formatNumber(goal.progress)}/${formatNumber(goal.target)} · ` : ''}+{goal.reward.xp} XP</T>
          ) : null}
          {goal?.status === 'completed' ? null : <Icon name="chevronRight" size={16} color={colors.textFaint} />}
        </Pressable>
        {goal?.status === 'completed' ? (
          <Button label={t('a.dash.claim')} small icon="check" onPress={() => onClaim(goal.id)} loading={claiming} />
        ) : null}
      </Animated.View>
    </Card>
  );
}

function RankList({ o }: { o: Overview }) {
  const { t } = useT();
  const rank = getRank(o.character.rankKey);
  const next = o.rank.next;
  // When tests are all that stand between the athlete and the next rank, the row says so and opens one.
  const gate = gateText(o, t);
  const unlock = useNextUnlock();
  const standardized = useStandardizedCore();
  usePromptSeen('home_rank', unlock?.attributeKey, !!gate);
  const openGate = () => {
    // Several tests short and no baseline yet: the baseline covers them in one go.
    if (standardized !== null && standardized < BASELINE_UNTIL) {
      trackPromptTap('home_rank', 'baseline');
      router.push(baselineHref('home_rank'));
    } else if (unlock) {
      trackPromptTap('home_rank', 'test', unlock.attributeKey);
      router.push(testHref(unlock.typeKey, 'home_rank'));
    } else {
      trackPromptTap('home_rank', 'catalogue');
      router.push(catalogueHref('home_rank'));
    }
  };
  return (
    <View style={styles.tiles}>
      <Card
        style={[styles.tile, { flex: 1.35 }]}
        label={gate ? `${t('a.dash.powerRank')}. ${gate}. ${t('a.rankgate.take')}` : t('a.dash.powerRank')}
        onPress={gate ? openGate : () => router.push('/power')}
      >
        <Row style={{ gap: 6 }}>
          <RankBadge rankKey={o.character.rankKey} size={22} />
          <T variant="tiny">{t('a.dash.tileRank')}</T>
        </Row>
        <T variant="bodyStrong" color={rank?.color} numberOfLines={1} style={{ marginTop: 4 }}>{rank?.name ?? ''}</T>
        {next ? (
          <Row style={{ marginTop: 6, gap: 6 }}>
            <View style={{ flex: 1 }}><ProgressBar value={next.progress} max={1} color={rank?.color} height={5} /></View>
            <T variant="tiny">{Math.round(next.progress * 100)}%</T>
          </Row>
        ) : null}
        <T variant="tiny" color={gate ? colors.gold : undefined} numberOfLines={1} style={{ marginTop: 4 }}>
          {gate ?? (next ? t('a.dash.nextName', { name: getRank(next.rankKey)?.name ?? next.name }) : t('a.dash.summit'))}
        </T>
      </Card>
      <Card style={styles.tile} label={t('a.dash.powerValue', { value: formatNumber(o.power.overall) })} onPress={() => router.push('/power')}>
        <T variant="tiny">{t('a.dash.tilePower')}</T>
        <T variant="numberSmall" numberOfLines={1} style={{ marginTop: 4 }}>{formatNumber(o.power.overall)}</T>
        <T variant="tiny" numberOfLines={1} style={{ marginTop: 2 }}>{confidenceLabel[o.power.confidenceLevel] ?? t('a.dash.notAssessed')}</T>
      </Card>
      <Card
        style={styles.tile}
        label={t('a.dash.levelLabel', { level: o.level.level, into: formatNumber(o.level.xpIntoLevel), next: formatNumber(o.level.xpForNextLevel) })}
        onPress={() => router.push('/progress-log')}
      >
        <T variant="tiny">{t('a.dash.level')}</T>
        <T variant="numberSmall" style={{ marginTop: 4 }}>{o.level.level}</T>
        <View style={{ marginTop: 6 }}><ProgressBar value={o.level.xpIntoLevel} max={Math.max(1, o.level.xpForNextLevel)} height={3} /></View>
        <T variant="tiny" numberOfLines={1} style={{ marginTop: 4 }}>{formatNumber(o.level.xpIntoLevel)} / {formatNumber(o.level.xpForNextLevel)}</T>
      </Card>
    </View>
  );
}

/** "2 tests away from Intermediate", when standardized tests are the only requirement left; else null. */
function gateText(o: Overview, t: ReturnType<typeof useT>['t']): string | null {
  const gap = rankTestGap(o.rank.next);
  if (!gap?.onlyBlocker) return null;
  const left = Math.max(1, gap.need - gap.have);
  const rank = getRank(gap.rankKey)?.name ?? gap.name;
  return left === 1 ? t('a.rankgate.one', { rank }) : t('a.rankgate.many', { count: left, rank });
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

/**
 * Reality Home: one line under the rings saying what today is worth. Rules in order:
 * the next rank nearly reached, training XP still open (no session yet), rest & fuel
 * XP still open, everything maxed. Display only: the numbers come from the API.
 */
function todayLine(o: Overview, meter: XpDayMeter | undefined, sessionsToday: number, t: ReturnType<typeof useT>['t']): string | null {
  const next = o.rank.next;
  if (next && next.progress >= 0.8 && !gateText(o, t)) {
    return t('a.dash.todayAlmost', { rank: getRank(next.rankKey)?.name ?? next.name, pct: Math.round(next.progress * 100) });
  }
  if (!meter) return null;
  const training = meter.activity.cap - meter.activity.earned;
  const rest = meter.lifestyle.cap - meter.lifestyle.earned;
  if (training > 0 && sessionsToday === 0) return t('a.dash.todayTraining', { xp: formatNumber(training) });
  if (rest > 0) return t('a.dash.todayRest', { xp: formatNumber(rest) });
  if (training <= 0) return t('a.dash.todayMaxed');
  return null;
}

const STREAK_WEEKS = 8;

/** Monday of the week holding an ISO date, as an ISO date (UTC arithmetic, so no time-zone drift). */
function mondayOf(date: string): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
}

/**
 * Weeks in a row (Monday to Sunday) with at least one session, counting back from this
 * week. This week only adds once it has a session; until then it does not break the run.
 * Counts at most STREAK_WEEKS (the daily endpoint goes back 60 days); `max` says so.
 */
function weekStreak(days: { date: string; sessions: number }[], today: string): { weeks: number; max: boolean } {
  const perWeek = new Map<string, number>();
  for (const d of days) perWeek.set(mondayOf(d.date), (perWeek.get(mondayOf(d.date)) ?? 0) + d.sessions);
  const monday = new Date(`${mondayOf(today)}T00:00:00Z`);
  let weeks = 0;
  for (let i = 0; i < STREAK_WEEKS; i++) {
    const key = monday.toISOString().slice(0, 10);
    const trained = (perWeek.get(key) ?? 0) > 0;
    if (trained) weeks++;
    else if (i > 0) break;
    monday.setUTCDate(monday.getUTCDate() - 7);
  }
  return { weeks, max: weeks >= STREAK_WEEKS };
}

/** Reality Home: the week's bars with the streak above and the last session below. */
function WeekCard({ days, today, streak, last }: {
  days: { date: string; sessions: number; xp: number }[];
  today: string;
  streak: { weeks: number; max: boolean };
  /** undefined while loading, null when there is none yet. */
  last: Activity | null | undefined;
}) {
  const { t } = useT();
  const maxXp = Math.max(1, ...days.map((d) => d.xp));
  const sessions = days.reduce((n, d) => n + d.sessions, 0);
  const streakText = streak.weeks === 0 ? t('a.dash.streakNone')
    : streak.max ? t('a.dash.streakWeeksMax', { count: streak.weeks })
    : streak.weeks === 1 ? t('a.dash.streakOne') : t('a.dash.streakWeeks', { count: streak.weeks });
  return (
    <Section title={t('a.dash.week')} action={t('a.dash.history')} onAction={() => router.push('/activities')}>
      <Card>
        <Row style={{ justifyContent: 'space-between' }}>
          <Row style={{ gap: 6, flex: 1 }}>
            <Icon name="flame" size={16} color={streak.weeks > 0 ? colors.gold : colors.textFaint} />
            <T variant={streak.weeks > 0 ? 'bodyStrong' : 'small'} numberOfLines={1} style={{ flexShrink: 1 }}>{streakText}</T>
          </Row>
          <T variant="tiny">{t('a.dash.sessionsWeek', { count: sessions })}</T>
        </Row>
        <Row align="flex-end" gap={space.sm} style={{ height: 56, marginTop: space.sm }}>
          {days.map((d) => (
            <View key={d.date} style={{ flex: 1, alignItems: 'center' }} accessibilityLabel={trMaybe(`${d.date}: ${d.xp} experience, ${d.sessions} sessions`)}>
              <View style={{ width: '70%', height: Math.max(3, (d.xp / maxXp) * 36), borderRadius: 3, backgroundColor: d.date === today ? colors.gold : d.xp > 0 ? colors.textFaint : colors.line }} />
              <T variant="tiny" color={d.date === today ? colors.gold : colors.textFaint} style={{ marginTop: 4 }}>{WEEKDAYS[new Date(`${d.date}T12:00:00`).getDay()]}</T>
            </View>
          ))}
        </Row>
        {last === undefined ? null : (
          <View style={styles.lastSession}>
            {last ? <ActivityRow activity={last} /> : (
              <Pressable accessibilityRole="button" onPress={() => router.push('/log')} style={({ pressed }) => [styles.goalRow, { paddingVertical: space.sm }, pressed ? { opacity: 0.7 } : null]}>
                <Icon name="plus" size={16} color={colors.lume} />
                <T variant="small" color={colors.lume} style={{ flex: 1 }}>{t('a.dash.lastSessionEmpty')}</T>
                <Icon name="chevronRight" size={16} color={colors.textFaint} />
              </Pressable>
            )}
          </View>
        )}
      </Card>
    </Section>
  );
}
