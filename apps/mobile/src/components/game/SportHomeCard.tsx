import type { PublicHybrid, PublicRunning, PublicStrength, SportHubKey } from '@ascensis/engine';
import { router } from 'expo-router';
import { type StyleProp, View, type ViewStyle } from 'react-native';
import { type HubSport, useSportPlayer, useSportSummary } from '@/api/sports';
import { MyBjjGameCard } from '@/components/game/BjjGameCard';
import { HubHomeCard, HubStartCard, HubStatRow, MilestoneBadges, SPORT_META } from '@/components/game/SportHub';
import { Card, ProgressBar, Row, Section, T } from '@/components/ui';
import { formatClock } from '@/lib/format';
import { formatDistance, formatWeight, useUnits } from '@/lib/units';
import { colors, space } from '@/theme';

/** One Home card, for the athlete's primary sport that has a hub. */
export function SportHomeCard({ hub, style }: { hub: SportHubKey | null; style?: StyleProp<ViewStyle> }) {
  if (!hub) return null;
  if (hub === 'bjj') return <MyBjjGameCard enabled style={style} />;
  return <HomeFor sport={hub} style={style} />;
}

function HomeFor({ sport, style }: { sport: HubSport; style?: StyleProp<ViewStyle> }) {
  const u = useUnits();
  const strength = useSportSummary('strength', sport === 'strength').data;
  const running = useSportSummary('running', sport === 'running').data;
  const hybrid = useSportSummary('hybrid', sport === 'hybrid').data;
  const meta = SPORT_META[sport];

  if (sport === 'strength' && strength) {
    if (strength.sessions === 0) return <HubStartCard meta={meta} body="Log a session with your sets and your lifts start to take shape." action="Log a lifting session" typeKey="strength_training" style={style} />;
    const waiting = strength.waitingForSets.length;
    return (
      <HubHomeCard
        meta={meta}
        style={style}
        statsLabel="This month"
        stats={[
          { value: String(strength.thisMonth.sessions), label: 'sessions' },
          { value: String(strength.thisMonth.prs), label: 'new PRs' },
          { value: strength.total.sum !== null ? formatWeight(strength.total.sum, u.weight, 0) : '–', label: 'total' },
        ]}
        highlight={strength.liftOfTheMonth ? `Lift of the month: ${strength.liftOfTheMonth.name}, +${formatWeight(strength.liftOfTheMonth.gainKg, u.weight)}` : null}
        nudge={waiting ? { text: waiting === 1 ? '1 session missing its sets' : `${waiting} sessions missing their sets`, action: 'Add sets', onPress: () => router.push(`/activities/${strength.waitingForSets[0]!.id}`) } : null}
      />
    );
  }
  if (sport === 'running' && running) {
    if (running.runs === 0) return <HubStartCard meta={meta} body="Log a run with its distance and your running starts to take shape." action="Log a run" typeKey="running" style={style} />;
    const waiting = running.waitingForDistance.length;
    const best5k = running.bests.find((b) => b.key === 'run:5k');
    return (
      <HubHomeCard
        meta={meta}
        style={style}
        statsLabel="This month"
        stats={[
          { value: formatDistance(running.thisMonth.km, u.distance, 0), label: 'run' },
          { value: String(running.thisMonth.runs), label: 'runs' },
          { value: best5k ? formatClock(best5k.sec) : '–', label: 'best 5 km' },
        ]}
        highlight={running.runOfTheMonth ? `Run of the month: ${formatDistance(running.runOfTheMonth.km, u.distance, 1)}` : null}
        nudge={waiting ? { text: waiting === 1 ? '1 run missing its distance' : `${waiting} runs missing their distance`, action: 'Add distance', onPress: () => router.push(`/activities/${running.waitingForDistance[0]!.id}`) } : null}
      />
    );
  }
  if (sport === 'hybrid' && hybrid) {
    const b = hybrid.balance;
    return (
      <HubHomeCard
        meta={meta}
        style={style}
        statsLabel="This month"
        stats={[
          { value: formatDistance(hybrid.thisMonth.km, u.distance, 0), label: 'run' },
          { value: String(hybrid.thisMonth.liftSessions), label: 'lifting' },
          { value: String(hybrid.thisMonth.conditioning), label: 'conditioning' },
        ]}
        highlight={b.behind ? `Your ${b.behind} is behind: the side with most to gain.` : hybrid.crowdedOut ? `${hybrid.crowdedOut === 'lifting' ? 'Lifting' : 'Running'} has been crowded out lately.` : null}>
        {b.strength !== null && b.endurance !== null ? (
          <View style={{ marginTop: space.sm, gap: 6 }}>
            <ProgressBar value={b.strength} color={colors.gold} height={6} />
            <ProgressBar value={b.endurance} color={colors.lume} height={6} />
            <T variant="tiny">{`Strength ${b.strength} · Endurance ${b.endurance}`}</T>
          </View>
        ) : null}
      </HubHomeCard>
    );
  }
  return null;
}

// ───────────────────────── Friends ─────────────────────────

/** A friend's hub in counts and milestones. Never their bodyweight. Hidden when private or empty. */
export function FriendSport({ sport, userId, name }: { sport: HubSport; userId: string; name: string }) {
  const u = useUnits();
  const data = useSportPlayer(sport, userId).data;
  if (!data?.shared || !data.game) return null;

  if (sport === 'strength') {
    const g = data.game as PublicStrength;
    const w = (kg: number | null) => (kg === null ? '–' : formatWeight(kg, u.weight, 0));
    return (
      <Section title={`${name}'s lifts`} style={{ marginTop: space.lg }}>
        <Card>
          {g.total.sum !== null ? (<><T variant="label">Total</T><T variant="title">{w(g.total.sum)}</T></>) : null}
          <HubStatRow style={{ marginTop: space.sm }} stats={[{ value: w(g.total.squat), label: 'squat' }, { value: w(g.total.bench), label: 'bench' }, { value: w(g.total.deadlift), label: 'deadlift' }]} />
          {g.liftOfTheMonth ? <T variant="small" style={{ marginTop: space.md }}>{`Lift of the month: ${g.liftOfTheMonth.name}, +${formatWeight(g.liftOfTheMonth.gainKg, u.weight)}`}</T> : null}
          <T variant="tiny" style={{ marginTop: space.sm }}>{`${g.thisMonth.sessions} sessions and ${g.thisMonth.prs} PRs this month`}</T>
          {g.milestones.length ? <View style={{ marginTop: space.md }}><MilestoneBadges items={g.milestones} /></View> : null}
        </Card>
      </Section>
    );
  }
  if (sport === 'running') {
    const g = data.game as PublicRunning;
    return (
      <Section title={`${name}'s running`} style={{ marginTop: space.lg }}>
        <Card>
          <HubStatRow stats={[{ value: formatDistance(g.km, u.distance, 0), label: 'run' }, { value: String(g.runs), label: 'runs' }, { value: g.longest ? formatDistance(g.longest.km, u.distance, 1) : '–', label: 'longest' }]} />
          {g.bests.length ? (
            <View style={{ marginTop: space.md }}>
              {g.bests.map((b) => (
                <Row key={b.key} style={{ paddingVertical: 2 }}>
                  <T variant="body" style={{ flex: 1 }}>{b.label}</T>
                  <T variant="bodyStrong">{formatClock(b.sec)}</T>
                </Row>
              ))}
            </View>
          ) : null}
          {g.milestones.length ? <View style={{ marginTop: space.md }}><MilestoneBadges items={g.milestones} /></View> : null}
        </Card>
      </Section>
    );
  }
  const g = data.game as PublicHybrid;
  return (
    <Section title={`${name}'s hybrid training`} style={{ marginTop: space.lg }}>
      <Card>
        {g.balance.strength !== null && g.balance.endurance !== null ? (
          <View style={{ gap: 6 }}>
            <Row><T variant="body" style={{ flex: 1 }}>Strength</T><T variant="bodyStrong">{String(g.balance.strength)}</T></Row>
            <ProgressBar value={g.balance.strength} color={colors.gold} height={6} />
            <Row><T variant="body" style={{ flex: 1 }}>Endurance</T><T variant="bodyStrong">{String(g.balance.endurance)}</T></Row>
            <ProgressBar value={g.balance.endurance} color={colors.lume} height={6} />
          </View>
        ) : null}
        <T variant="tiny" style={{ marginTop: space.md }}>{`This month: ${g.thisMonth.runs} runs, ${g.thisMonth.liftSessions} lifting, ${g.thisMonth.conditioning} conditioning`}</T>
        {g.milestones.length ? <View style={{ marginTop: space.md }}><MilestoneBadges items={g.milestones} /></View> : null}
        {g.races.slice(0, 3).map((r) => (
          <Row key={`${r.label}${r.on}`} style={{ marginTop: space.sm }}>
            <T variant="body" style={{ flex: 1 }}>{r.label}</T>
            {r.result ? <T variant="bodyStrong">{r.result}</T> : null}
          </Row>
        ))}
      </Card>
    </Section>
  );
}
