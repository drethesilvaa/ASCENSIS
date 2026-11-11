import { getClass, getRace, getRank } from '@ascensis/engine';
import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';
import { useActivities, useClaimQuest, useDaily, useMe, useNotifications, useOverview, useQuests } from '@/api/hooks';
import { Avatar } from '@/components/art/Avatar';
import { RankCrest } from '@/components/art/Crest';
import { Portrait } from '@/components/art/Portrait';
import { ActivityRow, AttributeBar, QuestCard, Stat, XpBar } from '@/components/game';
import { Async, Card, EmptyState, Icon, IconButton, Notice, Pill, Row, Screen, Section, T } from '@/components/ui';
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
  const notifications = useNotifications();
  const claim = useClaimQuest();
  const pending = useOutbox((s) => s.items);

  const refresh = () => {
    void overview.refetch();
    void quests.refetch();
    void daily.refetch();
    void recent.refetch();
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
          const evolvable = o.evolutions.find((e) => e.eligible);
          const prompt = o.reassessments.find((r) => r.priority <= 2);
          const maxXp = Math.max(1, ...(daily.data?.days.map((d) => d.xp) ?? [1]));

          return (
            <>
              {/* Identity */}
              <Row style={{ marginBottom: space.lg }}>
                <Pressable accessibilityRole="button" accessibilityLabel="Your profile" onPress={() => router.push('/profile')}>
                  <Avatar photoUrl={me.data?.photoUrl} appearance={o.character.appearance} raceKey={o.character.raceKey} size={44} />
                </Pressable>
                <View style={{ flex: 1 }}>
                  <T variant="label" color={race?.palette.primary ?? colors.textMuted}>{[race?.name, cls?.name].filter(Boolean).join(' · ')}</T>
                  <T variant="title" numberOfLines={1}>{o.character.name}</T>
                  {o.character.title ? <T variant="lore" style={{ fontSize: 15, lineHeight: 19 }}>{o.character.title}</T> : null}
                </View>
                <IconButton name="bell" label="Notifications" onPress={() => router.push('/notifications')} badge={notifications.data?.unread} />
                <IconButton name="gear" label="Settings" onPress={() => router.push('/settings')} />
              </Row>

              {/* Editorial character feature: the art leads, the numbers stay legible. */}
              <Card onPress={() => router.push('/power')} label="Power and rank" style={styles.heroCard}>
                <View style={styles.heroArt}>
                  <Portrait appearance={o.character.appearance} raceKey={o.character.raceKey} size={220} />
                  <View style={styles.heroArtCaption}>
                    <T variant="label" color={colors.textMuted}>Current form</T>
                    <T variant="small" color={colors.text}>{race?.name ?? 'Human'} · {cls?.name ?? 'Unassigned'}</T>
                  </View>
                </View>
                <View style={styles.heroCopy}>
                  <Row style={{ justifyContent: 'space-between' }}>
                    <View>
                      <T variant="label">Overall power</T>
                      <T variant="number">{formatNumber(o.power.overall)}</T>
                    </View>
                    <RankCrest rankKey={o.character.rankKey} size={42} />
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

              <Card style={{ marginTop: space.md }}>
                <XpBar level={o.level} />
              </Card>

              {/* Things that need attention — at most a couple, never a wall */}
              {pending.length > 0 ? (
                <Notice tone="warning" title={`${pending.length} ${pending.length === 1 ? 'activity is' : 'activities are'} waiting to sync`}>Logged while offline. They will be sent as soon as you are connected.</Notice>
              ) : null}
              {evolvable ? (
                <Card accent={colors.lume} onPress={() => router.push('/evolution')} style={{ marginTop: space.md }}>
                  <Row><Icon name="flame" color={colors.lume} /><View style={{ flex: 1 }}><T variant="heading" color={colors.lume}>An evolution awaits</T><T variant="small">You can become {evolvable.name}.</T></View><Icon name="chevronRight" size={16} color={colors.textFaint} /></Row>
                </Card>
              ) : null}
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
                <Card>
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
                  <T variant="tiny" center style={{ marginTop: space.sm }}>Rest days are part of the climb. Nothing is lost by taking one.</T>
                </Card>
              </Section>

              {/* Quests */}
              <Section title="Active quests" action="All quests" onAction={() => router.push('/quests')}>
                {quests.isLoading ? null : openQuests.length === 0 ? (
                  <Card><T variant="small" center>Every quest for now is done. New ones arrive tomorrow.</T></Card>
                ) : (
                  openQuests.map((q) => <QuestCard key={q.id} quest={q} onClaim={() => claim.mutate(q.id)} claiming={claim.isPending && claim.variables === q.id} />)
                )}
              </Section>

              {/* Attributes */}
              <Section title="Attributes" action="Character" onAction={() => router.push('/character')}>
                <Card style={{ paddingVertical: space.xs }}>
                  {core.map((a, i) => (
                    <View key={a.key} style={i > 0 ? { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line } : null}>
                      <AttributeBar attribute={a} onPress={() => router.push(`/attributes/${a.key}`)} />
                    </View>
                  ))}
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
            </>
          );
        }}
      </Async>
    </Screen>
  );
}

const styles = StyleSheet.create({
  heroCard: { padding: 0, overflow: 'hidden' },
  heroArt: { minHeight: 236, backgroundColor: colors.surfaceSunken, alignItems: 'center', justifyContent: 'flex-end', position: 'relative' },
  heroArtCaption: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    backgroundColor: 'rgba(12,12,14,0.82)',
  },
  heroCopy: { padding: space.lg },
  statRow: { flexDirection: 'row', borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line, paddingVertical: space.lg },
  statDivider: { width: StyleSheet.hairlineWidth, backgroundColor: colors.line },
});
