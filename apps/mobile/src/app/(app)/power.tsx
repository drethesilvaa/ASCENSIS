import { useState, type ReactNode } from 'react';
import { router } from 'expo-router';
import { Pressable, View } from 'react-native';
import { getRank, type PowerTerm } from '@ascensis/engine';
import { usePower } from '@/api/hooks';
import type { PowerDetail } from '@/api/types';
import { RankBadge } from '@/components/art/Crest';
import { RequirementList } from '@/components/game';
import { Async, Button, Card, Divider, Icon, Notice, Pill, ProgressBar, Row, Screen, Section, Segmented, T } from '@/components/ui';
import { LineChart } from '@/components/ui/Chart';
import { formatDate, formatNumber } from '@/lib/format';
import { trMaybe, useT } from '@/lib/i18n';
import { BASELINE_UNTIL, baselineHref, catalogueHref, testHref, trackPromptTap, useNextUnlock, usePromptSeen, useStandardizedCore } from '@/lib/assessmentLinks';
import { colors, confidenceColor, confidenceLabel, space } from '@/theme';
import { rankEpithet, rankName } from '@/lib/names';
import { ProHistoryNotice } from '@/components/billing/ProPaywall';

const BAND: Record<string, { label: string; text: string }> = {
  uncharted: { label: 'Uncharted', text: 'Too little is measured to estimate this yet. Assess three or more physical attributes.' },
  vast: { label: 'Vast', text: 'Your data shows a great deal of room to grow.' },
  high: { label: 'High', text: 'Plenty of room, and you are using it.' },
  steady: { label: 'Steady', text: 'Gains now come from consistency and patience.' },
  refined: { label: 'Refined', text: 'You are close to what your record shows. Progress here is hard-won.' },
};

type Tab = 'progress' | 'breakdown' | 'ranks';
const TABS: { value: Tab; label: string }[] = [
  { value: 'progress', label: 'Progress' },
  { value: 'breakdown', label: 'Breakdown' },
  { value: 'ranks', label: 'Ranks' },
];

const DAY = 86_400_000;

/** Change in overall power over the last 30 days, or since the first record when there is less history than that. */
function recentChange(history: PowerDetail['history']): { delta: number; text: string } | null {
  if (history.length < 2) return null;
  const last = history[history.length - 1]!;
  const cutoff = Date.parse(last.createdAt) - 30 * DAY;
  let base = history[0]!;
  let windowed = false;
  for (const h of history) {
    if (Date.parse(h.createdAt) > cutoff) break;
    base = h;
    windowed = true;
  }
  const delta = last.overall - base.overall;
  const signed = `${delta > 0 ? '+' : delta < 0 ? '−' : ''}${formatNumber(Math.abs(delta))}`;
  return { delta, text: windowed ? `${signed} in the last 30 days` : `${signed} since ${formatDate(base.createdAt, false)}` };
}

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

/** A breakdown card that shows its headline score and opens to the detail on tap. */
function Expandable({ title, value, badge, intro, children }: { title: string; value: number; badge?: ReactNode; intro?: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <Card style={{ marginTop: space.md }}>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} hitSlop={8} onPress={() => setOpen((o) => !o)}>
        <Row gap={space.sm}>
          <T variant="heading" style={{ flex: 1 }} numberOfLines={2}>{title}</T>
          {badge}
          <T variant="numberSmall">{formatNumber(Math.round(value))}</T>
          <Icon name={open ? 'chevronDown' : 'chevronRight'} size={16} color={colors.textMuted} />
        </Row>
      </Pressable>
      {open ? (
        <View style={{ marginTop: space.md }}>
          {intro ? <T variant="tiny" style={{ marginBottom: space.md }}>{intro}</T> : null}
          {children}
        </View>
      ) : null}
    </Card>
  );
}

export default function Power() {
  const power = usePower();
  const [tab, setTab] = useState<Tab>('progress');
  const { t } = useT();
  const next = useNextUnlock();
  usePromptSeen('power', next?.attributeKey, !!next);
  /** Straight into the next starter test, or the catalogue when every attribute already has one. */
  const openTest = () => {
    if (next) {
      trackPromptTap('power', 'test', next.attributeKey);
      router.push(testHref(next.typeKey, 'power'));
    } else {
      trackPromptTap('power', 'catalogue');
      router.push(catalogueHref('power'));
    }
  };
  const standardized = useStandardizedCore();
  const reqPress = {
    // Before the baseline, the test-count requirement opens it; after, the next single test.
    standardized_assessments: standardized !== null && standardized < BASELINE_UNTIL
      ? () => { trackPromptTap('power', 'baseline'); router.push(baselineHref('power')); }
      : openTest,
    core_attributes: () => { trackPromptTap('power', 'catalogue'); router.push(catalogueHref('power', 'new')); },
  };
  return (
    <Screen title="Power and rank" back refreshing={power.isRefetching} onRefresh={() => void power.refetch()}>
      <ProHistoryNotice />
      <Async query={power}>
        {({ power: p, rank, potential, history, ladder, notice }) => {
          const current = ladder.find((r) => r.current);
          const band = BAND[potential.band] ?? BAND.uncharted!;
          const change = recentChange(history);
          const nextStep = rank.next?.requirements.find((r) => !r.met);
          const met = rank.next?.requirements.filter((r) => r.met).length ?? 0;
          const main = p.specializations[0];
          const showRankPower = rank.rankPower !== p.overall;
          return (
            <>
              {/* Everything most people open this screen for, in one card: rank, power, trend, next rank. */}
              <Card accent={current?.color}>
                <Row>
                  <RankBadge rankKey={rank.rankKey} size={56} />
                  <View style={{ flex: 1 }}>
                    <T variant="title" color={current?.color}>{rankName(rank.rankKey, current?.name)}</T>
                    <T variant="small" numberOfLines={1}>{rankEpithet(rank.rankKey, current?.epithet)}</T>
                  </View>
                </Row>

                <Divider />

                <T variant="label">Overall power</T>
                <T variant="number" style={{ fontSize: 46, lineHeight: 54 }}>{formatNumber(p.overall)}</T>
                <Row gap={space.sm} style={{ flexWrap: 'wrap' }}>
                  {change ? (
                    <T variant="small" color={change.delta > 0 ? colors.success : change.delta < 0 ? colors.danger : colors.textMuted}>{change.text}</T>
                  ) : null}
                  <Pill label={confidenceLabel[p.confidenceLevel] ?? ''} color={confidenceColor[p.confidenceLevel]} />
                </Row>

                <Row style={{ marginTop: space.lg }} align="flex-start">
                  <MiniStat label="Physical" value={p.physical} />
                  {main ? <MiniStat label={main.name} value={main.power} /> : null}
                  {showRankPower ? <MiniStat label="Rank power" value={rank.rankPower} /> : null}
                </Row>

                <Divider />

                {rank.next ? (
                  <Pressable accessibilityRole="button" accessibilityLabel={trMaybe(`Next rank: ${getRank(rank.next.rankKey)?.name ?? rank.next.name}`)} onPress={() => setTab('ranks')}>
                    <Row style={{ marginBottom: space.sm }}>
                      <RankBadge rankKey={rank.next.rankKey} size={28} dim />
                      <T variant="bodyStrong" style={{ flex: 1 }}>{`Next rank: ${getRank(rank.next.rankKey)?.name ?? rank.next.name}`}</T>
                      <T variant="numberSmall" color={colors.gold}>{Math.round(rank.next.progress * 100)}%</T>
                    </Row>
                    <ProgressBar value={rank.next.progress * 100} max={100} height={6} color={current?.color ?? colors.gold} />
                    <T variant="tiny" style={{ marginTop: space.sm, marginBottom: nextStep ? space.sm : 0 }}>{`${met} of ${rank.next.requirements.length} requirements met`}</T>
                    {nextStep ? <RequirementList requirements={[nextStep]} onPress={reqPress} /> : null}
                  </Pressable>
                ) : (
                  <Row gap={space.sm}><Icon name="crest" size={18} color={current?.color ?? colors.gold} /><T variant="bodyStrong">Highest rank reached</T></Row>
                )}
              </Card>

              <View style={{ marginTop: space.lg }}>
                <Segmented options={TABS} value={tab} onChange={setTab} />
              </View>

              {tab === 'progress' ? (
                <>
                  {history.length > 1 ? (
                    <Section title="History" style={{ marginTop: space.lg }}>
                      <Card>
                        <LineChart label="Overall power history" series={[{ values: history.map((h) => h.overall), color: colors.gold }]} />
                        <Row style={{ justifyContent: 'space-between', marginTop: space.xs }}>
                          <T variant="tiny">{formatDate(history[0]!.createdAt, false)}</T>
                          <T variant="tiny">{formatDate(history[history.length - 1]!.createdAt, false)}</T>
                        </Row>
                      </Card>
                    </Section>
                  ) : null}

                  <Section title="Potential" style={{ marginTop: space.lg }}>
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
                      ) : next ? (
                        <Button
                          label={t('a.unlock.label') + ' · ' + next.attributeName}
                          small
                          icon="lock"
                          variant="secondary"
                          onPress={openTest}
                          style={{ marginTop: space.md, alignSelf: 'flex-start' }}
                        />
                      ) : null}
                      <T variant="tiny" style={{ marginTop: space.md }}>{potential.disclaimer}</T>
                    </Card>
                  </Section>
                </>
              ) : null}

              {tab === 'breakdown' ? (
                <Section title="How it is calculated" action="History" onAction={() => router.push('/history')} style={{ marginTop: space.lg }}>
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

                  <Expandable title="Physical" value={p.physicalIndex} intro="Each attribute counts at its confidence-adjusted value. They are combined so that weak areas pull the result down more than strong ones lift it: one outstanding attribute cannot carry the rest.">
                    <Terms terms={p.breakdown.physical} />
                  </Expandable>

                  {p.specializations.map((s, i) => (
                    <Expandable key={s.disciplineKey} title={s.name} value={s.power} badge={<Pill label={i === 0 ? 'Main' : 'Secondary'} color={i === 0 ? colors.gold : colors.textMuted} />} intro={i === 0 ? 'Your main sport is counted in full.' : undefined}>
                      <Terms terms={s.terms} />
                    </Expandable>
                  ))}

                  <Expandable title="Lifestyle" value={p.lifestyleIndex} intro="Consistency of training, sleep, recovery and nutrition logging. Each saturates at a sustainable rhythm; doing more adds nothing.">
                    <Terms terms={p.breakdown.lifestyle} />
                  </Expandable>

                  <View style={{ marginTop: space.md }}><Notice>{notice}</Notice></View>
                </Section>
              ) : null}

              {tab === 'ranks' ? (
                <>
                  {rank.next ? (
                    <Section title="Next rank" style={{ marginTop: space.lg }}>
                      <Card>
                        <Row style={{ marginBottom: space.md }}>
                          <RankBadge rankKey={rank.next.rankKey} size={52} dim />
                          <View style={{ flex: 1 }}><T variant="heading">{getRank(rank.next.rankKey)?.name ?? rank.next.name}</T></View>
                          <T variant="numberSmall" color={colors.gold}>{Math.round(rank.next.progress * 100)}%</T>
                        </Row>
                        <RequirementList requirements={rank.next.requirements} onPress={reqPress} />
                        <T variant="tiny" style={{ marginTop: space.md }}>XP only ever satisfies the level requirement. The rest has to be shown.</T>
                        <T variant="tiny" style={{ marginTop: space.xs }}>{t('a.rankgate.note', { rank: rankName('wayfarer'), next: rankName('ridgewalker') })}</T>
                      </Card>
                    </Section>
                  ) : null}

                  <Section title="All ranks" style={{ marginTop: space.lg }}>
                    <Card style={{ paddingVertical: space.sm }}>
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

                  <Section title="Your rank" style={{ marginTop: space.lg }}>
                    <Card accent={current?.color}>
                      <T variant="lore" style={{ fontSize: 16, lineHeight: 22 }}>{getRank(rank.rankKey)?.lore ?? current?.lore}</T>
                      <T variant="tiny" style={{ marginTop: space.md }}>Rank is judged on rank power (your power computed from the best validated results you have ever shown), so it is not lost when you rest or change sport. Leaderboards use current power instead.</T>
                    </Card>
                  </Section>
                </>
              ) : null}
            </>
          );
        }}
      </Async>
    </Screen>
  );
}

function MiniStat({ label, value }: { label: string; value: number }) {
  return (
    <View style={{ flex: 1 }}>
      <T variant="numberSmall">{formatNumber(value)}</T>
      <T variant="label" numberOfLines={2}>{label}</T>
    </View>
  );
}
