import { testLogistics, type HybridSummary, type RunningSummary, type StrengthSummary } from '@ascensis/engine';
import { router, useLocalSearchParams } from 'expo-router';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import { useOverview, useProfileStats } from '@/api/hooks';
import { type HubSport, useSportSummary } from '@/api/sports';
import { LineChart } from '@/components/ui/Chart';
import { BodyMap } from '@/components/profile/charts';
import { HubHighlight, HubMilestones, HubMonths, HubStatRow, HubWaiting, monthLabel, SPORT_META } from '@/components/game/SportHub';
import { Async, Button, Card, Dotted, EmptyState, Icon, Notice, ProgressBar, Row, Screen, Section, T } from '@/components/ui';
import { formatClock, formatDate, formatDuration, formatNumber, formatPace } from '@/lib/format';
import { formatDistance, formatElevation, formatWeight, useUnits, weightIn, type WeightUnit } from '@/lib/units';
import { tr, useT } from '@/lib/i18n';
import { colors, space } from '@/theme';
import { testHref, trackPromptTap, usePromptSeen, useStarterTest } from '@/lib/assessmentLinks';

const SPORTS: readonly HubSport[] = ['strength', 'running', 'hybrid'];

/** A sport hub: everything that sport's logs add up to. BJJ has its own (bjj/index.tsx). */
export default function SportHubScreen() {
  const { sport: raw } = useLocalSearchParams<{ sport: string }>();
  const sport = (SPORTS as readonly string[]).includes(raw ?? '') ? (raw as HubSport) : null;
  if (!sport) {
    return (
      <Screen title="Sport" back>
        <EmptyState icon="compass" title="This sport has no page yet" />
      </Screen>
    );
  }
  return <Hub sport={sport} />;
}

function Hub({ sport }: { sport: HubSport }) {
  const meta = SPORT_META[sport];
  const summary = useSportSummary(sport);
  return (
    <Screen title={meta.title} subtitle={meta.sport} back refreshing={summary.isRefetching} onRefresh={() => void summary.refetch()}>
      <Async query={summary}>
        {(s) => sport === 'strength' ? <Strength s={s as StrengthSummary} />
          : sport === 'running' ? <Running s={s as RunningSummary} />
          : <Hybrid s={s as HybridSummary} />}
      </Async>
    </Screen>
  );
}

/** The sport's score and its key attributes, from the engine: what pace charts elsewhere do not tell you. */
function Scores({ discipline, attributes }: { discipline: string; attributes: string[] }) {
  const o = useOverview().data;
  if (!o) return null;
  const spec = o.power.specializations.find((p) => p.disciplineKey === discipline);
  const attrs = attributes.map((k) => o.attributes.find((a) => a.key === k)).filter((a): a is NonNullable<typeof a> => !!a);
  return (
    <Card onPress={() => router.push('/power')} label="Your scores" style={{ marginTop: space.md }}>
      <Row>
        <T variant="label" style={{ flex: 1 }}>Your scores</T>
        <Icon name="chevronRight" size={16} color={colors.textMuted} />
      </Row>
      {spec ? (
        <View style={{ marginTop: space.sm }}>
          <Row>
            <T variant="body" style={{ flex: 1 }}>{spec.name}</T>
            <T variant="bodyStrong">{`${formatNumber(spec.power)} / 1,000`}</T>
          </Row>
          <View style={{ marginTop: space.xs }}><ProgressBar value={spec.power} max={1000} /></View>
        </View>
      ) : null}
      {attrs.map((a) => (
        <Row key={a.key} style={{ marginTop: space.sm }}>
          <T variant="body" style={{ flex: 1 }}>{a.name}</T>
          {a.current === null ? <UnlockValue attributeKey={a.key} name={a.name} /> : <T variant="bodyStrong">{String(Math.round(a.current))}</T>}
        </Row>
      ))}
      <T variant="tiny" style={{ marginTop: space.sm }}>Scores come from tested and logged results. They move as you improve.</T>
    </Card>
  );
}

// ───────────────────────── Strength ─────────────────────────

/** Total weight lifted: tonnes, or thousands of pounds. */
const tonnage = (kg: number, unit: WeightUnit) => (unit === 'kg' ? `${formatNumber(Math.round(kg / 100) / 10)} t` : `${formatNumber(Math.round(weightIn(kg, unit, 0) / 100) / 10)}k lb`);

function Strength({ s }: { s: StrengthSummary }) {
  const u = useUnits();
  const stats = useProfileStats().data;
  if (s.sessions === 0) {
    return <EmptyState icon="dumbbell" title="No lifting sessions yet" body="Log a session with your sets and your lifts start to take shape here." action="Log a lifting session" onAction={() => router.push({ pathname: '/log/[type]', params: { type: 'strength_training' } })} />;
  }
  const w = (kg: number | null) => (kg === null ? '–' : formatWeight(kg, u.weight, 0));
  return (
    <>
      <Card>
        <T variant="label">Squat + bench + deadlift</T>
        <T variant="display">{s.total.sum !== null ? w(s.total.sum) : '–'}</T>
        {s.total.sum === null ? <T variant="small">Log all three lifts to see your total.</T> : null}
        <HubStatRow style={{ marginTop: space.md }} stats={[
          { value: w(s.total.squat), label: 'squat' },
          { value: w(s.total.bench), label: 'bench' },
          { value: w(s.total.deadlift), label: 'deadlift' },
        ]} />
        <HubStatRow style={{ marginTop: space.lg }} stats={[
          { value: s.relative !== null ? `${s.relative.toFixed(2)}×` : '–', label: 'bodyweight' },
          { value: String(s.sessions), label: 'sessions' },
          { value: tonnage(s.tonnageKg, u.weight), label: 'lifted' },
        ]} />
        <T variant="tiny" style={{ marginTop: space.sm }}>Estimated one-rep maxes from your best sets. Bodyweight ratio is yours only.</T>
      </Card>

      <Scores discipline="strength" attributes={['strength', 'explosiveness']} />

      {s.liftOfTheMonth ? <HubHighlight label="Lift of the month" title={s.liftOfTheMonth.name} detail={`+${formatWeight(s.liftOfTheMonth.gainKg, u.weight)} this month, now ${formatWeight(s.liftOfTheMonth.best, u.weight)}`} /> : null}

      <Section title="This month">
        <Card>
          <HubStatRow stats={[
            { value: String(s.thisMonth.sessions), label: 'sessions' },
            { value: formatWeight(s.thisMonth.tonnageKg, u.weight, 0), label: 'lifted' },
            { value: String(s.thisMonth.prs), label: 'new PRs', color: s.thisMonth.prs ? colors.gold : undefined },
          ]} />
        </Card>
      </Section>

      <HubWaiting
        title="Missing their sets"
        body="Lifting sessions with no sets logged. Add them and they count towards your lifts."
        items={s.waitingForSets.map((x) => ({ id: x.id, label: `${formatDate(x.startedAt)} · ${formatDuration(x.durationSec)}` }))}
        action="Add sets"
        onOpen={(id) => router.push(`/activities/${id}`)}
      />

      {s.lifts.length ? (
        <Section title="Your lifts">
          <Card>
            {s.lifts.map((l, i) => (
              <View key={l.key} style={{ marginTop: i ? space.lg : 0 }}>
                <Row>
                  <T variant="heading" style={{ flex: 1 }}>{l.name}</T>
                  <T variant="bodyStrong">{formatWeight(l.best, u.weight)}</T>
                </Row>
                <T variant="tiny">{`Best on ${formatDate(l.bestOn, false)}`}</T>
                <LineChart series={[{ values: l.months, color: colors.gold }]} height={70} label={`${l.name}, best each month`} />
              </View>
            ))}
            <T variant="tiny" style={{ marginTop: space.sm }}>{`Best estimated 1RM each month, ${monthLabel(s.months[0]!.month)} to ${monthLabel(s.months.at(-1)!.month)}.`}</T>
          </Card>
        </Section>
      ) : null}

      <HubMilestones items={s.milestones} />

      <Section title="Last six months">
        <Card>
          <HubMonths months={s.months.map((m) => ({ month: m.month, value: m.sessions, sub: m.prs ? `${m.prs} PR` : '–' }))} caption="Bars show sessions. Under each month, new PRs." />
        </Card>
      </Section>

      {stats ? <View style={{ marginTop: space.lg }}><BodyMap sets={stats.body.sets} muscles={stats.body.muscles} days={stats.body.days} title="Where your volume goes" /></View> : null}
    </>
  );
}

// ───────────────────────── Running ─────────────────────────

function Running({ s }: { s: RunningSummary }) {
  const u = useUnits();
  if (s.runs === 0) {
    return <EmptyState icon="run" title="No runs yet" body="Log a run with its distance and your running starts to take shape here." action="Log a run" onAction={() => router.push({ pathname: '/log/[type]', params: { type: 'running' } })} />;
  }
  const thisWeek = s.weeks.at(-1)!;
  const weeklyDistance = formatDistance(thisWeek.km, u.distance, 1);
  return (
    <>
      <View style={styles.runningHero}>
        <Row align="flex-start">
          <View style={{ flex: 1 }}>
            <T variant="label" color={colors.gold}>ASCENSIS / RUNNING</T>
            <T variant="display" color={colors.text} style={styles.runningHeroTitle}>Find your line.</T>
            <T variant="small" color={colors.textMuted} style={{ marginTop: space.xs }}>A clear record of the work between here and the next summit.</T>
          </View>
          <Icon name="run" size={28} color={colors.gold} />
        </Row>

        <View style={styles.runningHeroMetric}>
          <T variant="label" color={colors.textMuted}>THIS WEEK</T>
          <T variant="number" color={colors.text} style={styles.runningHeroNumber}>{weeklyDistance}</T>
          <T variant="small" color={colors.textMuted}><Dotted parts={[thisWeek.runs === 1 ? '1 run' : `${thisWeek.runs} runs`, formatDuration(thisWeek.durationSec)]} /></T>
        </View>

        <Row gap={space.sm} style={{ marginTop: space.xl }}>
          <Button label="Start a run" icon="run" onPress={() => router.push('/start')} style={[styles.runHeroButton, { flex: 1 }]} />
          <Button label="Log a run" variant="secondary" onPress={() => router.push({ pathname: '/log/[type]', params: { type: 'running' } })} style={styles.runHeroSecondary} />
        </Row>

        <View style={styles.weekSignal} accessibilityLabel={tr('Running distance over the last eight weeks')}>
          {s.weeks.map((week) => {
            const peak = Math.max(1, ...s.weeks.map((item) => item.km));
            return <View key={week.week} style={[styles.weekSignalBar, { height: Math.max(3, Math.round((week.km / peak) * 36)), backgroundColor: week.km ? colors.gold : colors.lineStrong }]} />;
          })}
        </View>
        <T variant="tiny" color={colors.textMuted} style={{ marginTop: space.xs }}>Eight-week distance signal</T>
      </View>

      <Card>
        <HubStatRow stats={[
          { value: formatDistance(s.km, u.distance, 0), label: 'run' },
          { value: String(s.runs), label: 'runs' },
          { value: `${formatNumber(s.hours)} h`, label: 'running' },
        ]} />
        <HubStatRow style={{ marginTop: space.lg }} stats={[
          { value: formatDistance(s.thisMonth.km, u.distance, 1), label: 'this month' },
          { value: String(s.thisMonth.runs), label: 'runs this month' },
          { value: s.longest ? formatDistance(s.longest.km, u.distance, 1) : '–', label: 'longest' },
        ]} />
      </Card>

      {s.averagePaceSecPerKm !== null ? (
        <Card style={{ marginTop: space.md }}>
          <HubStatRow stats={[
            { value: formatPace(1, s.averagePaceSecPerKm, u) ?? '–', label: 'average pace' },
            { value: formatDistance(s.weeks.at(-1)?.km ?? 0, u.distance, 1), label: 'this week' },
            { value: String(s.weeks.at(-1)?.runs ?? 0), label: 'runs this week' },
          ]} />
        </Card>
      ) : null}

      <Card onPress={() => router.push('/routes')} label={tr('Open your routes')} style={{ marginTop: space.md }}>
        <Row>
          <Icon name="flag" size={20} color={colors.gold} />
          <View style={{ flex: 1, marginLeft: space.sm }}>
            <T variant="bodyStrong">Your routes</T>
            <T variant="tiny" color={colors.textMuted}>{Platform.OS === 'android' ? 'Run a saved route again and race your best time, on your phone or Wear OS watch.' : 'Run a saved route again and race your best time, on iPhone or Apple Watch.'}</T>
          </View>
          <Icon name="chevronRight" size={16} color={colors.textFaint} />
        </Row>
      </Card>

      <Scores discipline="running" attributes={['endurance', 'speed', 'recovery']} />

      {s.runOfTheMonth ? <HubHighlight icon="run" label="Run of the month" title={formatDistance(s.runOfTheMonth.km, u.distance, 1)} detail={`${formatDuration(s.runOfTheMonth.durationSec)} on ${formatDate(s.runOfTheMonth.on, false)}`} /> : null}

      {s.bests.length ? (
        <Section title="Best times">
          <Card>
            {s.bests.map((b) => (
              <Row key={b.key} style={{ paddingVertical: space.xs }}>
                <T variant="body" style={{ flex: 1 }}>{b.label}</T>
                <T variant="bodyStrong">{formatClock(b.sec)}</T>
                <T variant="tiny" style={{ width: 84, textAlign: 'right' }}>{formatDate(b.on, false)}</T>
              </Row>
            ))}
            <T variant="tiny" style={{ marginTop: space.sm }}>From any run that covered the distance, the same way your records are worked out.</T>
          </Card>
        </Section>
      ) : null}

      <Section title="Last eight weeks">
        <Card>
          <LineChart
            series={[{ values: s.weeks.map((w) => w.km || null), color: colors.lume }]}
            height={110}
            label={tr('Running distance over the last eight weeks')}
          />
          <Row gap={space.md} style={{ marginTop: space.sm }}>
            <T variant="tiny">{`Distance: ${formatDistance(s.weeks.reduce((n, w) => n + w.km, 0), u.distance, 1)}`}</T>
            <T variant="tiny">{`Sessions: ${s.weeks.reduce((n, w) => n + w.runs, 0)}`}</T>
          </Row>
        </Card>
      </Section>

      <Section title="Recent runs">
        {s.recent.map((r) => (
          <Card key={r.id} onPress={() => router.push(`/activities/${r.id}`)} label={tr('Open run {date}', { date: formatDate(r.startedAt, false) })} style={{ marginBottom: space.sm }}>
            <Row>
              <Icon name="run" size={20} color={colors.lume} />
              <View style={{ flex: 1, marginLeft: space.sm }}>
                <T variant="bodyStrong">{formatDate(r.startedAt)}</T>
                <T variant="tiny"><Dotted parts={[formatDuration(r.durationSec), r.avgHeartRate ? `${Math.round(r.avgHeartRate)} bpm` : null, r.elevationGainM ? `+${formatElevation(r.elevationGainM, u.distance)}` : null]} /></T>
              </View>
              <View style={{ alignItems: 'flex-end' }}>
                <T variant="bodyStrong">{r.distanceKm ? formatDistance(r.distanceKm, u.distance, 2) : 'Distance missing'}</T>
                {r.distanceKm ? <T variant="tiny">{formatPace(r.distanceKm, r.durationSec, u) ?? ''}</T> : null}
              </View>
            </Row>
          </Card>
        ))}
      </Section>

      <HubWaiting
        title="Missing a distance"
        body="Runs logged without a distance. Add it and they count towards your times and milestones."
        items={s.waitingForDistance.map((x) => ({ id: x.id, label: `${formatDate(x.startedAt)} · ${formatDuration(x.durationSec)}` }))}
        action="Add distance"
        onOpen={(id) => router.push(`/activities/${id}`)}
      />

      <HubMilestones items={s.milestones} />

      <Section title="Last six months">
        <Card>
          <HubMonths months={s.months.map((m) => ({ month: m.month, value: m.km, shown: String(Math.round(m.km)), sub: m.runs ? String(m.runs) : '–' }))} caption={`Bars show ${u.distance === 'km' ? 'kilometres' : 'distance'}. Under each month, runs.`} />
        </Card>
      </Section>
    </>
  );
}

// ───────────────────────── Hybrid ─────────────────────────

/**
 * In place of "Not tested": "Unlock", opening the one starter test for the
 * attribute (R1 in docs/ASSESSMENT_ENGAGEMENT_AUDIT.md). Attributes with no
 * test to take keep the plain label.
 */
function UnlockValue({ attributeKey, name }: { attributeKey: string; name: string }) {
  const { t } = useT();
  const test = useStarterTest(attributeKey);
  usePromptSeen('sport_hub', attributeKey, !!test);
  if (!test) return <T variant="small">Not tested</T>;
  const min = testLogistics(test)?.minutes ?? 2;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t('a.unlock.a11y', { name, min })}
      hitSlop={10}
      onPress={() => { trackPromptTap('sport_hub', 'test', attributeKey); router.push(testHref(test, 'sport_hub')); }}
      style={({ pressed }) => (pressed ? { opacity: 0.6 } : null)}>
      <Row gap={4}>
        <Icon name="lock" size={13} color={colors.gold} />
        <T variant="small" color={colors.gold}>{t('a.unlock.label')}</T>
        <T variant="tiny" color={colors.textMuted}>{t('a.unlock.hint', { min })}</T>
      </Row>
    </Pressable>
  );
}

function Balance({ label, attributeKey, value, color }: { label: string; attributeKey: string; value: number | null; color: string }) {
  return (
    <View style={{ marginTop: space.md }}>
      <Row>
        <T variant="body" style={{ flex: 1 }}>{label}</T>
        {value === null ? <UnlockValue attributeKey={attributeKey} name={label} /> : <T variant="bodyStrong">{String(value)}</T>}
      </Row>
      <View style={{ marginTop: space.xs }}><ProgressBar value={value ?? 0} max={100} color={color} height={8} /></View>
    </View>
  );
}

const styles = StyleSheet.create({
  runningHero: {
    marginTop: space.sm,
    padding: space.xl,
    backgroundColor: colors.bgDeep,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.lineStrong,
  },
  runningHeroTitle: {
    marginTop: space.xs,
    fontSize: 34,
    lineHeight: 38,
    letterSpacing: -1,
  },
  runningHeroMetric: {
    marginTop: space.xxl,
    paddingTop: space.lg,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.lineStrong,
  },
  runningHeroNumber: {
    marginTop: space.xs,
    fontSize: 50,
    lineHeight: 56,
    fontVariant: ['tabular-nums'],
  },
  runHeroButton: {
    backgroundColor: colors.gold,
  },
  runHeroSecondary: {
    backgroundColor: colors.surfaceRaised,
  },
  weekSignal: {
    height: 42,
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: space.xs,
    marginTop: space.xxl,
    paddingTop: space.xs,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.lineStrong,
  },
  weekSignalBar: {
    flex: 1,
    minHeight: 3,
  },
});

function Hybrid({ s }: { s: HybridSummary }) {
  const u = useUnits();
  const b = s.balance;
  const maxKm = Math.max(1, ...s.weeks.map((w) => w.runKm));
  const maxLift = Math.max(1, ...s.weeks.map((w) => w.liftSessions + w.conditioning));
  return (
    <>
      <Card>
        <T variant="label">Strength and endurance</T>
        <Balance label="Strength" attributeKey="strength" value={b.strength} color={colors.gold} />
        <Balance label="Endurance" attributeKey="endurance" value={b.endurance} color={colors.lume} />
        <T variant="small" style={{ marginTop: space.md }}>
          {b.strength === null || b.endurance === null
            ? 'Test both to see which side is behind.'
            : b.behind ? `Your ${b.behind} is behind. That is the side with the most to gain.` : 'Balanced: neither side trails by 10 or more.'}
        </T>
      </Card>

      {s.crowdedOut ? (
        <View style={{ marginTop: space.md }}>
          <Notice tone="warning" title={s.crowdedOut === 'lifting' ? 'Running is crowding out lifting' : 'Lifting is crowding out running'}>
            {`Over the last four weeks, ${s.crowdedOut} made up under a fifth of your run and lift sessions.`}
          </Notice>
        </View>
      ) : null}

      <Section title="This month">
        <Card>
          <HubStatRow stats={[
            { value: formatDistance(s.thisMonth.km, u.distance, 0), label: `${s.thisMonth.runs} runs` },
            { value: String(s.thisMonth.liftSessions), label: 'lifting' },
            { value: String(s.thisMonth.conditioning), label: 'conditioning' },
          ]} />
        </Card>
      </Section>

      <Section title="Last eight weeks">
        <Card>
          <Row align="flex-end" gap={space.xs} style={{ height: 120 }}>
            {s.weeks.map((w) => (
              <View key={w.week} style={{ flex: 1, flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'center', gap: 2 }} accessible accessibilityLabel={`${formatDate(w.week, false)}: ${w.runKm} km, ${w.liftSessions} lifting, ${w.conditioning} conditioning`}>
                <View style={{ width: 8, height: Math.max(3, (w.runKm / maxKm) * 100), borderRadius: 3, backgroundColor: w.runKm ? colors.lume : colors.line }} />
                <View style={{ width: 8, height: Math.max(3, ((w.liftSessions + w.conditioning) / maxLift) * 100), borderRadius: 3, backgroundColor: w.liftSessions + w.conditioning ? colors.gold : colors.line }} />
              </View>
            ))}
          </Row>
          <Row gap={space.md} style={{ marginTop: space.sm }}>
            <Row gap={6}><View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: colors.lume }} /><T variant="tiny">Distance run</T></Row>
            <Row gap={6}><View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: colors.gold }} /><T variant="tiny">Lifting and conditioning sessions</T></Row>
          </Row>
        </Card>
      </Section>

      <HubMilestones items={s.milestones} title="Hybrid milestones" />
      <T variant="tiny" style={{ marginTop: space.xs }}>Both halves have to land in the same calendar month.</T>

      <Section title="Races and events" action="Add" onAction={() => router.push({ pathname: '/milestones/record', params: { kind: 'competition', discipline: 'hybrid' } })}>
        <Card>
          {s.races.length === 0 ? (
            <T variant="small">Hyrox, a race or an event: record it and it shows here.</T>
          ) : s.races.map((r) => (
            <Row key={`${r.label}${r.on}`} style={{ paddingVertical: space.xs }}>
              <View style={{ flex: 1 }}>
                <T variant="body">{r.label}</T>
                <T variant="tiny">{[r.event, formatDate(r.on, false)].filter(Boolean).join(' · ')}</T>
              </View>
              {r.result ? <T variant="bodyStrong">{r.result}</T> : null}
            </Row>
          ))}
        </Card>
      </Section>

      <Row gap={space.sm} style={{ marginTop: space.lg }}>
        <Button label="Your lifts" icon="dumbbell" variant="secondary" small onPress={() => router.push('/sports/strength')} style={{ flex: 1 }} />
        <Button label="Your running" icon="run" variant="secondary" small onPress={() => router.push('/sports/running')} style={{ flex: 1 }} />
      </Row>
    </>
  );
}
