import { isLadderAssessment } from '@ascensis/engine';
import { useT } from '@/lib/i18n';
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
  const { t } = useT();
  const units = useUnits();
  const { key } = useLocalSearchParams<{ key: string }>();
  const detail = useAttribute(key);
  const request = useApiMutation<string>((attributeKey) => ({ path: '/progression/reassessments', method: 'POST', body: { attributeKey } }));

  return (
    <Screen title={detail.data?.attribute.name ?? t('a.attr.title')} back refreshing={detail.isRefetching} onRefresh={() => void detail.refetch()}>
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
                  <ValueBlock label={t('a.attr.current')} value={assessed ? String(Math.round(a.current!)) : '—'} hint={t('a.attr.currentHint')} color={colors.gold} />
                  <ValueBlock label={t('a.attr.peak')} value={a.peak !== null ? String(Math.round(a.peak)) : '—'} hint={a.peakAt ? formatDate(a.peakAt, false) : t('a.attr.peakHint')} />
                  <ValueBlock label={t('a.attr.mastery')} value={String(Math.round(a.masteryHours))} hint={`${a.masteryUnit === 'days' ? t('a.attr.days') : t('a.attr.hours')} · ${a.masteryTier}`} color={colors.lume} />
                </Row>
                <View style={{ marginTop: space.lg }}>
                  <ProgressBar value={a.current ?? 0} marker={a.peak} height={8} />
                </View>
                <Row gap={space.sm} style={{ marginTop: space.md, flexWrap: 'wrap' }}>
                  <Pill label={confidenceLabel[a.confidenceLevel] ?? a.confidenceLevel} color={confidenceColor[a.confidenceLevel]} />
                  {!lifestyle ? <Pill label={freshnessLabel[a.freshness] ?? a.freshness} color={a.needsReassessment && assessed ? colors.warning : colors.textMuted} icon="clock" /> : null}
                  {!lifestyle && assessed ? <Pill label={t('a.attr.coverage', { pct: Math.round(a.coverage * 100) })} color={colors.textMuted} /> : null}
                </Row>
                <T variant="tiny" style={{ marginTop: space.md }}>
                  {lifestyle
                    ? t('a.attr.lifestyleNote')
                    : t('a.attr.confidenceNote')}
                </T>
              </Card>

              {reassessment ? (
                <View style={{ marginTop: space.md }}>
                  <Notice tone="warning" title={t('a.attr.reassess')}>{reassessment.message}</Notice>
                </View>
              ) : null}

              {history.length > 1 ? (
                <Section title={t('a.attr.overTime')}>
                  <Card>
                    <LineChart min={0} max={100} label={`${a.name} history`} series={[{ values: history.map((h) => h.peak), color: colors.textFaint, dashed: true }, { values: history.map((h) => h.current), color: colors.gold }]} />
                    <Row gap={space.lg} style={{ marginTop: space.sm, justifyContent: 'center' }}>
                      <Row gap={space.xs}><View style={{ width: 14, height: 2, backgroundColor: colors.gold }} /><T variant="tiny">{t('a.attr.current')}</T></Row>
                      <Row gap={space.xs}><View style={{ width: 14, height: 2, backgroundColor: colors.textFaint }} /><T variant="tiny">{t('a.attr.peak')}</T></Row>
                    </Row>
                  </Card>
                </Section>
              ) : null}

              {a.indicators.length > 0 ? (
                <Section title={t('a.attr.madeOf')}>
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
                          <T variant="tiny">{t('a.attr.weight', { pct: Math.round(i.weight * 100), name: a.name })}</T>
                        </Row>
                        {i.conflicting ? <T variant="tiny" color={colors.warning}>{t('a.attr.conflicting')}</T> : null}
                      </View>
                    ))}
                  </Card>
                </Section>
              ) : null}

              {assessmentTypes.length > 0 ? (
                <Section title={t('a.attr.ways')}>
                  <Card style={{ paddingVertical: space.xs }}>
                    {assessmentTypes.filter((test) => !isLadderAssessment(test.key)).map((test) => (
                      <ListItem key={test.key} icon={test.standardized ? 'ruler' : 'edit'} title={test.name} detail={test.standardized ? t('a.attr.standardized') : test.inputKind === 'rating' ? t('a.attr.rating') : t('a.attr.derived')} onPress={() => router.push(`/assessments/${test.key}`)} />
                    ))}
                    {assessmentTypes.some((test) => isLadderAssessment(test.key)) ? <ListItem icon="crest" title={t('a.attr.belt')} detail={t('a.attr.beltDetail')} onPress={() => router.push('/milestones')} /> : null}
                  </Card>
                </Section>
              ) : null}

              {evidence.length > 0 ? (
                <Section title={t('a.attr.evidence')}>
                  <Card style={{ paddingVertical: space.sm }}>
                    {evidence.slice(0, 20).map((e) => (
                      <Row key={e.id} style={{ paddingVertical: space.sm }} align="flex-start">
                        <Icon name={e.usedForCurrent ? 'check' : 'clock'} size={16} color={e.usedForCurrent ? colors.success : colors.textFaint} />
                        <View style={{ flex: 1 }}>
                          <T variant="body">{e.typeName} · {formatAssessmentValue(e.rawValue, e.unit, units)}</T>
                          <T variant="tiny">{formatDate(e.measuredAt, false)} · {sourceLabel[e.source] ?? e.source}{e.status === 'flagged' ? t('a.attr.held') : e.status === 'verified' ? t('a.attr.verified') : ''}</T>
                        </View>
                        <View style={{ alignItems: 'flex-end' }}>
                          <T variant="bodyStrong" color={e.usedForCurrent ? colors.gold : colors.textMuted}>{Math.round(e.score)}</T>
                          {e.ageGraded ? <T variant="tiny" accessibilityLabel={t('a.attr.agLabel', { score: Math.round(e.ageGraded.gradedScore) })}>{t('a.attr.ag', { score: Math.round(e.ageGraded.gradedScore) })}</T> : null}
                        </View>
                      </Row>
                    ))}
                    <T variant="tiny" style={{ marginTop: space.xs }}>{t('a.attr.tick')}</T>
                  </Card>
                </Section>
              ) : !lifestyle ? (
                <Section title={t('a.attr.evidence')}>
                  <Card><T variant="small" center>{t('a.attr.nothing')}</T></Card>
                </Section>
              ) : null}

              {!lifestyle && assessed && !reassessment ? (
                <View style={{ marginTop: space.xl }}>
                  {request.error ? <Notice tone="danger">{errorMessage(request.error)}</Notice> : null}
                  <Button label={t('a.attr.ask')} variant="ghost" icon="refresh" loading={request.isPending} onPress={() => request.mutate(a.key)} />
                </View>
              ) : null}
            </>
          );
        }}
      </Async>
    </Screen>
  );
}
