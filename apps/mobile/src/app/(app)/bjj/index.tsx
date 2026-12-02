import { router } from 'expo-router';
import { View } from 'react-native';
import { useBjjSummary, type BjjSummary } from '@/api/bjj';
import { ProfilePhoto } from '@/components/art/Avatar';
import { BjjBand, beltColour, MEDAL_COLOURS, SubmissionMap } from '@/components/game/Bjj';
import { HubEmpty, HubHighlight, HubMilestones, HubMonths, HubPanel, HubStat, HubTabs, HubWaiting } from '@/components/game/SportHub';
import { Async, Card, EmptyState, Row, Screen, Section, T } from '@/components/ui';
import { formatDate, formatDuration, formatFixed, formatNumber } from '@/lib/format';
import { colors, space } from '@/theme';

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
  const comps = s.competitions;
  return (
    <>
      <BjjBand gi={s.gi >= s.nogi ? 'gi' : 'nogi'} belt={s.belt} height={52} />
      <Card style={{ marginTop: space.md }}>
        <Row>
          <HubStat value={`${formatNumber(s.matHours)} h`} label="on the mat" />
          <HubStat value={String(s.sessions)} label="sessions" />
          <HubStat value={String(s.rolls)} label="rolls" />
        </Row>
        <Row style={{ marginTop: space.lg }}>
          <HubStat value={String(s.subs)} label="subs" />
          <HubStat value={String(s.taps)} label="taps" />
          <HubStat value={s.subsPerRoll != null ? formatFixed(s.subsPerRoll, 2) : '–'} label="subs per roll" />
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

      <HubWaiting
        title="Waiting for rolls"
        body="Sessions from your watch or a quick log. Add the rolls and they count here."
        items={s.waitingForRolls.map((w) => ({ id: w.id, label: `${formatDate(w.startedAt)} · ${formatDuration(w.durationSec)}` }))}
        action="Add rolls"
        onOpen={(id) => router.push({ pathname: '/bjj/rolls/[id]', params: { id } })}
      />

      <HubTabs tabs={[{ value: 'progress', label: 'Progress' }, { value: 'finishes', label: 'Finishes' }, { value: 'partners', label: 'Partners' }] as const}>
        {(tab) => tab === 'progress' ? (
          <HubPanel>
            {s.subOfTheMonth ? <HubHighlight label="Sub of the month" title={s.subOfTheMonth.name} detail={s.subOfTheMonth.count === 1 ? 'Finished once this month' : `Finished ${s.subOfTheMonth.count} times this month`} /> : null}

            <Section title="Last six months">
              <Card>
                <HubMonths months={s.months.map((m) => ({ month: m.month, value: m.sessions, sub: m.subsPerRoll != null ? formatFixed(m.subsPerRoll, 1) : '–' }))} caption="Bars show sessions. The number under each month is subs per roll." />
              </Card>
            </Section>

            <HubMilestones
              title="Mat hours"
              items={s.milestones.map((m) => ({ key: `mat_${m.hours}`, label: `${m.hours} h on the mat`, reached: m.reached, reachedOn: m.reachedOn, progress: m.reached ? 1 : Math.min(1, s.matHours / m.hours) }))}
            />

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
          </HubPanel>
        ) : tab === 'finishes' ? (
          <HubPanel>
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
          </HubPanel>
        ) : (
          <HubPanel>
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
            ) : <HubEmpty text="Add partners to your rolls and they show here, with your subs and taps." />}
          </HubPanel>
        )}
      </HubTabs>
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
