import { router } from 'expo-router';
import { View } from 'react-native';
import { getRank, type PowerTerm } from '@ascensis/engine';
import { usePower } from '@/api/hooks';
import { RankBadge } from '@/components/art/Crest';
import { RequirementList } from '@/components/game';
import { Async, Card, Icon, Notice, Pill, ProgressBar, Row, Screen, Section, T } from '@/components/ui';
import { LineChart } from '@/components/ui/Chart';
import { formatDate, formatNumber } from '@/lib/format';
import { colors, confidenceColor, confidenceLabel, space } from '@/theme';
import { rankEpithet, rankName } from '@/lib/names';

const BAND: Record<string, { label: string; text: string }> = {
  uncharted: { label: 'Uncharted', text: 'Too little is measured to estimate this yet. Assess three or more physical attributes.' },
  vast: { label: 'Vast', text: 'Your data shows a great deal of room to grow.' },
  high: { label: 'High', text: 'Plenty of room, and you are using it.' },
  steady: { label: 'Steady', text: 'Gains now come from consistency and patience.' },
  refined: { label: 'Refined', text: 'You are close to what your record shows — progress here is hard-won.' },
};

function Terms({ terms, scaleMax = 100 }: { terms: PowerTerm[]; scaleMax?: number }) {
  return (
    <View style={{ gap: space.md }}>
      {terms.map((t) => (
        <View key={t.key}>
          <Row style={{ justifyContent: 'space-between' }}>
            <T variant="body" style={{ flex: 1 }}>{t.label}</T>
            <T variant="bodyStrong">{Math.round(t.value)}</T>
          </Row>
          <View style={{ marginTop: 4 }}><ProgressBar value={t.value} max={scaleMax} height={4} color={colors.lume} /></View>
          {t.note ? <T variant="tiny" style={{ marginTop: 2 }}>{t.note}</T> : null}
        </View>
      ))}
    </View>
  );
}

export default function Power() {
  const power = usePower();
  return (
    <Screen title="Power and rank" back refreshing={power.isRefetching} onRefresh={() => void power.refetch()}>
      <Async query={power}>
        {({ power: p, rank, potential, history, ladder, notice }) => {
          const current = ladder.find((r) => r.current);
          const band = BAND[potential.band]!;
          return (
            <>
              <Card style={{ alignItems: 'center' }}>
                <T variant="label">Overall power</T>
                <T variant="number" style={{ fontSize: 46, lineHeight: 54 }}>{formatNumber(p.overall)}</T>
                <Pill label={confidenceLabel[p.confidenceLevel] ?? ''} color={confidenceColor[p.confidenceLevel]} />
                <Row style={{ marginTop: space.lg, alignSelf: 'stretch' }} align="flex-start">
                  <View style={{ flex: 1, alignItems: 'center' }}><T variant="numberSmall">{p.physical}</T><T variant="label" center>Physical</T></View>
                  {p.specializations.slice(0, 1).map((s) => (
                    <View key={s.disciplineKey} style={{ flex: 1, alignItems: 'center' }}><T variant="numberSmall">{s.power}</T><T variant="label" center numberOfLines={1}>{s.name}</T></View>
                  ))}
                  <View style={{ flex: 1, alignItems: 'center' }}><T variant="numberSmall">{formatNumber(rank.rankPower)}</T><T variant="label" center>Rank power</T></View>
                </Row>
              </Card>
              <View style={{ marginTop: space.md }}><Notice>{notice}</Notice></View>

              {history.length > 1 ? (
                <Section title="History" style={{ marginTop: space.sm }}>
                  <Card>
                    <LineChart label="Overall power history" series={[{ values: history.map((h) => h.overall), color: colors.gold }]} />
                    <Row style={{ justifyContent: 'space-between', marginTop: space.xs }}>
                      <T variant="tiny">{formatDate(history[0]!.createdAt, false)}</T>
                      <T variant="tiny">{formatDate(history[history.length - 1]!.createdAt, false)}</T>
                    </Row>
                  </Card>
                </Section>
              ) : null}

              {/* How the number is produced */}
              <Section title="How it is calculated" action="History" onAction={() => router.push('/history')}>
                <Card>
                  <T variant="small" style={{ marginBottom: space.md }}>Overall power blends three things. Activity volume is not one of them: training more only counts when it shows up as measured performance or steady habits.</T>
                  {p.breakdown.overall.map((t) => (
                    <Row key={t.key} style={{ paddingVertical: space.xs }}>
                      <T variant="body" style={{ flex: 1 }}>{t.label}</T>
                      <T variant="small">{Math.round(t.value)} × {Math.round(t.weight * 100)}%</T>
                      <T variant="bodyStrong" style={{ width: 64, textAlign: 'right' }}>{formatNumber(Math.round(t.contribution * 100))}</T>
                    </Row>
                  ))}
                  <Row style={{ paddingTop: space.sm, marginTop: space.xs, borderTopWidth: 1, borderTopColor: colors.line }}>
                    <T variant="heading" style={{ flex: 1 }}>Overall power</T>
                    <T variant="heading" color={colors.gold}>{formatNumber(p.overall)}</T>
                  </Row>
                </Card>

                <Card style={{ marginTop: space.md }}>
                  <T variant="heading" style={{ marginBottom: space.xs }}>Physical · {Math.round(p.physicalIndex)}</T>
                  <T variant="tiny" style={{ marginBottom: space.md }}>Each attribute counts at its confidence-adjusted value. They are combined so that weak areas pull the result down more than strong ones lift it — one outstanding attribute cannot carry the rest.</T>
                  <Terms terms={p.breakdown.physical} />
                </Card>

                {p.specializations.map((s, i) => (
                  <Card key={s.disciplineKey} style={{ marginTop: space.md }}>
                    <Row style={{ justifyContent: 'space-between', marginBottom: space.xs }}>
                      <T variant="heading" style={{ flex: 1 }}>{s.name} · {s.power}</T>
                      <Pill label={i === 0 ? 'Main — counted in full' : 'Secondary'} color={i === 0 ? colors.gold : colors.textMuted} />
                    </Row>
                    <Terms terms={s.terms} />
                  </Card>
                ))}

                <Card style={{ marginTop: space.md }}>
                  <T variant="heading" style={{ marginBottom: space.xs }}>Lifestyle · {Math.round(p.lifestyleIndex)}</T>
                  <T variant="tiny" style={{ marginBottom: space.md }}>Consistency of training, sleep, recovery and nutrition logging. Each saturates at a sustainable rhythm; doing more adds nothing.</T>
                  <Terms terms={p.breakdown.lifestyle} />
                </Card>
              </Section>

              {/* Rank */}
              <Section title="Rank">
                <Card accent={current?.color}>
                  <Row>
                    <RankBadge rankKey={rank.rankKey} size={82} />
                    <View style={{ flex: 1 }}>
                      <T variant="title" color={current?.color}>{rankName(rank.rankKey, current?.name)}</T>
                      <T variant="small">{rankEpithet(rank.rankKey, current?.epithet)}</T>
                    </View>
                  </Row>
                  <T variant="lore" style={{ marginTop: space.md, fontSize: 16, lineHeight: 22 }}>{getRank(rank.rankKey)?.lore ?? current?.lore}</T>
                  <T variant="tiny" style={{ marginTop: space.md }}>Rank is judged on rank power — your power computed from the best validated results you have ever shown — so it is not lost when you rest or change sport. Leaderboards use current power instead.</T>
                </Card>
                {rank.next ? (
                  <Card style={{ marginTop: space.md }}>
                    <Row style={{ marginBottom: space.md }}>
                      <RankBadge rankKey={rank.next.rankKey} size={52} dim />
                      <View style={{ flex: 1 }}><T variant="label">Next rank</T><T variant="heading">{getRank(rank.next.rankKey)?.name ?? rank.next.name}</T></View>
                      <T variant="numberSmall" color={colors.gold}>{Math.round(rank.next.progress * 100)}%</T>
                    </Row>
                    <RequirementList requirements={rank.next.requirements} />
                    <T variant="tiny" style={{ marginTop: space.md }}>XP only ever satisfies the level requirement. The rest has to be shown.</T>
                  </Card>
                ) : null}
                <Card style={{ marginTop: space.md, paddingVertical: space.sm }}>
                  {ladder.map((r) => (
                    <Row key={r.key} style={{ paddingVertical: space.sm, opacity: r.earnedAt ? 1 : 0.5 }}>
                      <RankBadge rankKey={r.key} size={42} dim={!r.earnedAt} />
                      <View style={{ flex: 1 }}>
                        <T variant="bodyStrong" color={r.earnedAt ? r.color : colors.textMuted}>{rankName(r.key, r.name)}</T>
                        <T variant="tiny">{r.earnedAt ? `Earned ${formatDate(r.earnedAt, false)}` : `Rank power ${formatNumber(r.requirements.minRankPower)} · level ${r.requirements.minLevel}`}</T>
                      </View>
                      {r.current ? <Pill label="Current" color={r.color} /> : r.earnedAt ? <Icon name="check" size={16} color={colors.success} /> : <Icon name="lock" size={16} color={colors.textFaint} />}
                    </Row>
                  ))}
                </Card>
              </Section>

              {/* Potential */}
              <Section title="Potential">
                <Card>
                  <Row>
                    <View style={{ flex: 1 }}>
                      <T variant="title" color={colors.lume}>{band.label}</T>
                      <T variant="small">{band.text}</T>
                    </View>
                    <T variant="number" color={colors.lume} style={{ fontSize: 30 }}>{potential.band === 'uncharted' ? '?' : potential.score}</T>
                  </Row>
                  {potential.band !== 'uncharted' ? (
                    <>
                      <T variant="small" style={{ marginTop: space.md }}>If the recent trend holds, about <T variant="bodyStrong">{formatNumber(potential.projectedOverall)}</T> overall power in twelve weeks.</T>
                      <View style={{ marginTop: space.md, gap: space.sm }}>
                        {potential.drivers.map((d) => (
                          <View key={d.key}>
                            <Row style={{ justifyContent: 'space-between' }}><T variant="small" style={{ flex: 1 }}>{d.label}</T><T variant="small">{d.impact}</T></Row>
                            <ProgressBar value={d.impact} max={30} height={3} color={colors.lume} />
                          </View>
                        ))}
                      </View>
                    </>
                  ) : null}
                  <T variant="tiny" style={{ marginTop: space.md }}>{potential.disclaimer}</T>
                </Card>
              </Section>
            </>
          );
        }}
      </Async>
    </Screen>
  );
}
