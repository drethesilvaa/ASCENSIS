import { router } from 'expo-router';
import { View } from 'react-native';
import { useBjjSummary, type BjjSummary } from '@/api/bjj';
import { ProfilePhoto } from '@/components/art/Avatar';
import { BjjBand, beltColour, MEDAL_COLOURS, SubmissionMap } from '@/components/game/Bjj';
import { Async, Button, Card, EmptyState, Icon, Row, Screen, Section, T } from '@/components/ui';
import { formatDate, formatDuration } from '@/lib/format';
import { colors, radius, space } from '@/theme';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function Stat({ value, label }: { value: string; label: string }) {
  return (
    <View style={{ flex: 1 }}>
      <T variant="title">{value}</T>
      <T variant="tiny" color={colors.textMuted}>{label}</T>
    </View>
  );
}

/** Six months of sessions, with finishes per roll under each bar. */
function Months({ months }: { months: BjjSummary['months'] }) {
  const max = Math.max(1, ...months.map((m) => m.sessions));
  return (
    <Row align="flex-end" gap={space.sm} style={{ height: 150 }}>
      {months.map((m) => (
        <View key={m.month} style={{ flex: 1, alignItems: 'center' }} accessible accessibilityLabel={`${MONTHS[Number(m.month.slice(5)) - 1]}: ${m.sessions} sessions, ${m.rolls} rolls`}>
          <T variant="tiny" color={colors.text}>{m.sessions || ''}</T>
          <View style={{ width: '70%', height: Math.max(3, (m.sessions / max) * 90), borderRadius: 4, backgroundColor: m.sessions ? colors.gold : colors.line, marginTop: 2 }} />
          <T variant="tiny" style={{ marginTop: space.xs }}>{MONTHS[Number(m.month.slice(5)) - 1]}</T>
          <T variant="tiny" color={colors.textFaint}>{m.subsPerRoll != null ? m.subsPerRoll.toFixed(1) : '–'}</T>
        </View>
      ))}
    </Row>
  );
}

function Ranked({ items, tint }: { items: { key: string; name: string; count: number }[]; tint: string }) {
  const max = Math.max(1, ...items.map((i) => i.count));
  return (
    <>
      {items.map((i) => (
        <View key={i.key} style={{ paddingVertical: space.xs }}>
          <Row>
            <T variant="body" style={{ flex: 1 }}>{i.name}</T>
            <T variant="bodyStrong">{i.count}</T>
          </Row>
          <View style={{ height: 4, borderRadius: 2, backgroundColor: colors.line, marginTop: 4 }}>
            <View style={{ width: `${(i.count / max) * 100}%`, height: 4, borderRadius: 2, backgroundColor: tint }} />
          </View>
        </View>
      ))}
    </>
  );
}

function Game({ s }: { s: BjjSummary }) {
  const nextMilestone = s.milestones.find((m) => !m.reached);
  const reached = s.milestones.filter((m) => m.reached);
  const comps = s.competitions;
  return (
    <>
      <BjjBand gi={s.gi >= s.nogi ? 'gi' : 'nogi'} belt={s.belt} height={52} />
      <Card style={{ marginTop: space.md }}>
        <Row>
          <Stat value={`${s.matHours} h`} label="on the mat" />
          <Stat value={String(s.sessions)} label="sessions" />
          <Stat value={String(s.rolls)} label="rolls" />
        </Row>
        <Row style={{ marginTop: space.lg }}>
          <Stat value={String(s.subs)} label="subs" />
          <Stat value={String(s.taps)} label="taps" />
          <Stat value={s.subsPerRoll != null ? s.subsPerRoll.toFixed(2) : '–'} label="subs per roll" />
        </Row>
        {s.gi + s.nogi > 0 ? (
          <View style={{ marginTop: space.lg }}>
            <Row style={{ marginBottom: space.xs }}>
              <T variant="tiny" style={{ flex: 1 }}>Gi {s.gi}</T>
              <T variant="tiny">No-gi {s.nogi}</T>
            </Row>
            <View style={{ flexDirection: 'row', height: 8, borderRadius: 4, overflow: 'hidden', backgroundColor: colors.line }}>
              <View style={{ flex: s.gi, backgroundColor: colors.gold }} />
              <View style={{ flex: s.nogi, backgroundColor: colors.lume }} />
            </View>
          </View>
        ) : null}
      </Card>

      {s.waitingForRolls.length > 0 ? (
        <Section title="Waiting for rolls">
          <Card>
            <T variant="small" style={{ marginBottom: space.sm }}>Sessions from your watch or a quick log. Add the rolls and they count here.</T>
            {s.waitingForRolls.map((w) => (
              <Row key={w.id} style={{ paddingVertical: space.xs }}>
                <T variant="body" style={{ flex: 1 }}>{formatDate(w.startedAt)} · {formatDuration(w.durationSec)}</T>
                <Button label="Add rolls" small variant="secondary" onPress={() => router.push({ pathname: '/bjj/rolls/[id]', params: { id: w.id } })} />
              </Row>
            ))}
          </Card>
        </Section>
      ) : null}

      {s.subOfTheMonth ? (
        <Card accent={colors.gold} style={{ marginTop: space.lg }}>
          <Row>
            <Icon name="trophy" color={colors.gold} size={28} />
            <View style={{ flex: 1 }}>
              <T variant="label">Sub of the month</T>
              <T variant="title">{s.subOfTheMonth.name}</T>
              <T variant="tiny">{s.subOfTheMonth.count === 1 ? 'Finished once this month' : `Finished ${s.subOfTheMonth.count} times this month`}</T>
            </View>
          </Row>
        </Card>
      ) : null}

      <Section title="Body map">
        <Card><SubmissionMap areas={s.areas} /></Card>
      </Section>

      {s.favourites.length || s.caughtBy.length ? (
        <Section title="Finishes">
          <Card>
            {s.favourites.length ? <><T variant="label" style={{ marginBottom: space.xs }}>Your best</T><Ranked items={s.favourites} tint={colors.gold} /></> : null}
            {s.caughtBy.length ? <><T variant="label" style={{ marginTop: space.md, marginBottom: space.xs }}>What catches you</T><Ranked items={s.caughtBy} tint={colors.danger} /></> : null}
          </Card>
        </Section>
      ) : null}

      <Section title="Last six months">
        <Card>
          <Months months={s.months} />
          <T variant="tiny" style={{ marginTop: space.sm }}>Bars show sessions. The number under each month is subs per roll.</T>
        </Card>
      </Section>

      <Section title="Mat hours">
        <Card>
          <Row gap={space.sm} style={{ flexWrap: 'wrap' }}>
            {s.milestones.map((m) => (
              <View key={m.hours} style={{ alignItems: 'center', width: 64, paddingVertical: space.sm, borderRadius: radius.md, borderWidth: 1, borderColor: m.reached ? colors.gold : colors.line, backgroundColor: m.reached ? colors.goldSoft : 'transparent' }}>
                <Icon name={m.reached ? 'crest' : 'lock'} size={18} color={m.reached ? colors.gold : colors.textFaint} />
                <T variant="bodyStrong" color={m.reached ? colors.text : colors.textFaint}>{m.hours} h</T>
              </View>
            ))}
          </Row>
          {nextMilestone ? <T variant="small" style={{ marginTop: space.md }}>{Math.max(0, Math.round((nextMilestone.hours - s.matHours) * 10) / 10)} h to {nextMilestone.hours} h on the mat.</T> : null}
          {reached.length ? <T variant="tiny" style={{ marginTop: space.xs }}>Reached {reached[reached.length - 1]!.hours} h on {formatDate(reached[reached.length - 1]!.reachedOn!, false)}.</T> : null}
        </Card>
      </Section>

      {comps.events > 0 ? (
        <Section title="Competitions">
          <Card>
            <Row>
              {(['gold', 'silver', 'bronze'] as const).map((m) => (
                <View key={m} style={{ flex: 1, alignItems: 'center' }}>
                  <View style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: MEDAL_COLOURS[m] }} />
                  <T variant="title" style={{ marginTop: space.xs }}>{comps[m]}</T>
                </View>
              ))}
            </Row>
            <T variant="small" center style={{ marginTop: space.md }}>{comps.events === 1 ? '1 event' : `${comps.events} events`} · {comps.won}–{comps.lost} in matches</T>
          </Card>
        </Section>
      ) : null}

      {s.partners.length ? (
        <Section title="Training partners">
          <Card>
            {s.partners.map((p) => (
              <Row key={p.userId ?? p.name} style={{ paddingVertical: space.xs }}>
                {p.player ? (
                  <View style={{ width: 30, height: 30, borderRadius: 15, overflow: 'hidden', backgroundColor: colors.surfaceRaised }}>
                    <ProfilePhoto photoUrl={p.player.photoUrl} width={30} height={30} label={p.name} />
                  </View>
                ) : (
                  <View style={{ width: 30, height: 30, borderRadius: 6, borderWidth: 1, borderColor: colors.lineStrong, backgroundColor: beltColour(p.belt) ?? colors.surfaceSunken }} />
                )}
                <T variant="body" style={{ flex: 1 }} numberOfLines={1} onPress={p.userId ? () => router.push(`/players/${p.userId}`) : undefined}>{p.player?.name ?? p.name}</T>
                <T variant="small">{p.rolls} · <T variant="small" color={colors.success}>{p.subs}</T>–<T variant="small" color={colors.danger}>{p.taps}</T></T>
              </Row>
            ))}
            <T variant="tiny" style={{ marginTop: space.sm }}>Rolls, then your subs and taps. Only you see this.</T>
          </Card>
        </Section>
      ) : null}
    </>
  );
}

/** "Your game": everything your BJJ logs add up to. */
export default function BjjGame() {
  const summary = useBjjSummary();
  return (
    <Screen title="Your game" subtitle="Brazilian Jiu-Jitsu" back refreshing={summary.isRefetching} onRefresh={() => void summary.refetch()}>
      <Async query={summary}>
        {(s) => s.sessions === 0
          ? <EmptyState icon="swords" title="No jiu-jitsu sessions yet" body="Log a class with your rolls and your game starts to take shape here." action="Log BJJ" onAction={() => router.push({ pathname: '/log/[type]', params: { type: 'bjj' } })} />
          : <Game s={s} />}
      </Async>
    </Screen>
  );
}
