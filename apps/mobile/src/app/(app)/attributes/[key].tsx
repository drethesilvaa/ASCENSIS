import { isLadderAssessment } from '@ascensis/engine';
import { router, useLocalSearchParams } from 'expo-router';
import { View } from 'react-native';
import { errorMessage } from '@/api/client';
import { useApiMutation, useAttribute } from '@/api/hooks';
import { Async, Button, Card, Icon, ListItem, Notice, Pill, ProgressBar, Row, Screen, Section, T } from '@/components/ui';
import { LineChart } from '@/components/ui/Chart';
import { formatAssessmentValue, formatDate, sourceLabel } from '@/lib/format';
import { useUnits } from '@/lib/units';
import { colors, confidenceColor, confidenceLabel, freshnessLabel, space } from '@/theme';

function ValueBlock({ label, value, hint, color = colors.text }: { label: string; value: string; hint?: string; color?: string }) {
  return (
    <View style={{ flex: 1, alignItems: 'center' }}>
      <T variant="number" color={color} style={{ fontSize: 28, lineHeight: 34 }}>{value}</T>
      <T variant="label" center>{label}</T>
      {hint ? <T variant="tiny" center>{hint}</T> : null}
    </View>
  );
}

export default function AttributeDetail() {
  const units = useUnits();
  const { key } = useLocalSearchParams<{ key: string }>();
  const detail = useAttribute(key);
  const request = useApiMutation<string>((attributeKey) => ({ path: '/progression/reassessments', method: 'POST', body: { attributeKey } }));

  return (
    <Screen title={detail.data?.attribute.name ?? 'Attribute'} back refreshing={detail.isRefetching} onRefresh={() => void detail.refetch()}>
      <Async query={detail}>
        {({ attribute: a, definition, assessmentTypes, evidence, history, reassessment }) => {
          const lifestyle = a.layer === 'lifestyle';
          const assessed = a.current !== null;
          return (
            <>
              <T variant="small" style={{ marginBottom: space.lg }}>{definition?.description}</T>

              {/* The three independent values */}
              <Card>
                <Row align="flex-start">
                  <ValueBlock label="Current" value={assessed ? String(Math.round(a.current!)) : '—'} hint="What you can do now" color={colors.gold} />
                  <ValueBlock label="Peak" value={a.peak !== null ? String(Math.round(a.peak)) : '—'} hint={a.peakAt ? formatDate(a.peakAt, false) : 'Best ever shown'} />
                  <ValueBlock label="Mastery" value={String(Math.round(a.masteryHours))} hint={`${a.masteryUnit === 'days' ? 'days logged' : 'hours'} · ${a.masteryTier}`} color={colors.lume} />
                </Row>
                <View style={{ marginTop: space.lg }}>
                  <ProgressBar value={a.current ?? 0} marker={a.peak} height={8} />
                </View>
                <Row gap={space.sm} style={{ marginTop: space.md, flexWrap: 'wrap' }}>
                  <Pill label={confidenceLabel[a.confidenceLevel] ?? a.confidenceLevel} color={confidenceColor[a.confidenceLevel]} />
                  {!lifestyle ? <Pill label={freshnessLabel[a.freshness] ?? a.freshness} color={a.needsReassessment && assessed ? colors.warning : colors.textMuted} icon="clock" /> : null}
                  {!lifestyle && assessed ? <Pill label={`${Math.round(a.coverage * 100)}% of indicators measured`} color={colors.textMuted} /> : null}
                </Row>
                <T variant="tiny" style={{ marginTop: space.md }}>
                  {lifestyle
                    ? 'A consistency measure built from your logs over the last four weeks. It is not an athletic measurement.'
                    : 'Confidence is separate from the score: it says how much evidence is behind it. Old evidence lowers confidence, never the score — a value only changes when new results arrive.'}
                </T>
              </Card>

              {reassessment ? (
                <View style={{ marginTop: space.md }}>
                  <Notice tone="warning" title="Reassessment suggested">{reassessment.message}</Notice>
                </View>
              ) : null}

              {history.length > 1 ? (
                <Section title="Over time">
                  <Card>
                    <LineChart min={0} max={100} label={`${a.name} history`} series={[{ values: history.map((h) => h.peak), color: colors.textFaint, dashed: true }, { values: history.map((h) => h.current), color: colors.gold }]} />
                    <Row gap={space.lg} style={{ marginTop: space.sm, justifyContent: 'center' }}>
                      <Row gap={space.xs}><View style={{ width: 14, height: 2, backgroundColor: colors.gold }} /><T variant="tiny">Current</T></Row>
                      <Row gap={space.xs}><View style={{ width: 14, height: 2, backgroundColor: colors.textFaint }} /><T variant="tiny">Peak</T></Row>
                    </Row>
                  </Card>
                </Section>
              ) : null}

              {a.indicators.length > 0 ? (
                <Section title="What it is made of">
                  <Card style={{ paddingVertical: space.sm }}>
                    {a.indicators.map((i) => (
                      <View key={i.key} style={{ paddingVertical: space.sm }}>
                        <Row style={{ justifyContent: 'space-between' }}>
                          <T variant="bodyStrong" style={{ flex: 1 }}>{i.name}</T>
                          <T variant="numberSmall" color={i.current !== null ? colors.text : colors.textFaint}>{i.current !== null ? Math.round(i.current) : '—'}</T>
                        </Row>
                        <View style={{ marginTop: space.xs }}><ProgressBar value={i.current ?? 0} marker={i.peak !== null && i.current !== null && i.peak - i.current >= 1 ? i.peak : null} color={colors.lume} height={4} /></View>
                        <Row style={{ justifyContent: 'space-between', marginTop: 2 }}>
                          <T variant="tiny" color={confidenceColor[i.confidenceLevel]}>{confidenceLabel[i.confidenceLevel]}{i.bestSource ? ` · ${sourceLabel[i.bestSource]}` : ''}</T>
                          <T variant="tiny">{Math.round(i.weight * 100)}% of {a.name}</T>
                        </Row>
                        {i.conflicting ? <T variant="tiny" color={colors.warning}>Recent results disagree — one clean retest will settle it.</T> : null}
                      </View>
                    ))}
                  </Card>
                </Section>
              ) : null}

              {assessmentTypes.length > 0 ? (
                <Section title="Ways to measure it">
                  <Card style={{ paddingVertical: space.xs }}>
                    {assessmentTypes.filter((t) => !isLadderAssessment(t.key)).map((t) => (
                      <ListItem key={t.key} icon={t.standardized ? 'ruler' : 'edit'} title={t.name} detail={t.standardized ? 'Standardized test' : t.inputKind === 'rating' ? 'Rating — self-reported unless verified' : 'Measured from your logged activities'} onPress={() => router.push(`/assessments/${t.key}`)} />
                    ))}
                    {assessmentTypes.some((t) => isLadderAssessment(t.key)) ? <ListItem icon="crest" title="Belt rank" detail="Recorded as a milestone" onPress={() => router.push('/milestones')} /> : null}
                  </Card>
                </Section>
              ) : null}

              {evidence.length > 0 ? (
                <Section title="Evidence on record">
                  <Card style={{ paddingVertical: space.sm }}>
                    {evidence.slice(0, 20).map((e) => (
                      <Row key={e.id} style={{ paddingVertical: space.sm }} align="flex-start">
                        <Icon name={e.usedForCurrent ? 'check' : 'clock'} size={16} color={e.usedForCurrent ? colors.success : colors.textFaint} />
                        <View style={{ flex: 1 }}>
                          <T variant="body">{e.typeName} · {formatAssessmentValue(e.rawValue, e.unit, units)}</T>
                          <T variant="tiny">{formatDate(e.measuredAt, false)} · {sourceLabel[e.source] ?? e.source}{e.status === 'flagged' ? ' · held for review' : e.status === 'verified' ? ' · verified' : ''}</T>
                        </View>
                        <View style={{ alignItems: 'flex-end' }}>
                          <T variant="bodyStrong" color={e.usedForCurrent ? colors.gold : colors.textMuted}>{Math.round(e.score)}</T>
                          {e.ageGraded ? <T variant="tiny" accessibilityLabel={`Age-graded ${Math.round(e.ageGraded.gradedScore)}`}>AG {Math.round(e.ageGraded.gradedScore)}</T> : null}
                        </View>
                      </Row>
                    ))}
                    <T variant="tiny" style={{ marginTop: space.xs }}>A tick marks the results your current value is built from.</T>
                  </Card>
                </Section>
              ) : !lifestyle ? (
                <Section title="Evidence on record">
                  <Card><T variant="small" center>Nothing yet. Take one of the tests above, or log training that measures it.</T></Card>
                </Section>
              ) : null}

              {!lifestyle && assessed && !reassessment ? (
                <View style={{ marginTop: space.xl }}>
                  {request.error ? <Notice tone="danger">{errorMessage(request.error)}</Notice> : null}
                  <Button label="Ask to reassess this attribute" variant="ghost" icon="refresh" loading={request.isPending} onPress={() => request.mutate(a.key)} />
                </View>
              ) : null}
            </>
          );
        }}
      </Async>
    </Screen>
  );
}
