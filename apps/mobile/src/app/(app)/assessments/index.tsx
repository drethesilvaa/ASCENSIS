import { ADAPTIVE_ASSESSMENTS, CORE_ATTRIBUTES, DISCIPLINES } from '@ascensis/engine';
import { useT } from '@/lib/i18n';
import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useAssessmentCatalog, useMe } from '@/api/hooks';
import { useTrainingPreferences } from '@/api/training';
import { Async, Card, Field, Icon, Pill, Row, Screen, Section, Segmented, T } from '@/components/ui';
import { formatAssessmentValue, relativeTime } from '@/lib/format';
import { useUnits } from '@/lib/units';
import { colors, space } from '@/theme';

type Tab = 'physical' | 'discipline';

/** The catalogue of tests, grouped by the attribute they measure. */
export default function Assessments() {
  const { t } = useT();
  const units = useUnits();
  const catalog = useAssessmentCatalog();
  const me = useMe();
  const [tab, setTab] = useState<Tab>('physical');
  const [query, setQuery] = useState('');
  const enrolled = new Set(me.data?.disciplines.map((d) => d.disciplineKey));
  const prefs = useTrainingPreferences();
  const adaptive = prefs.data?.adaptiveAthlete ?? false;
  const notApplicable = new Set(prefs.data?.notApplicableAttributes ?? []);

  return (
    <Screen title={t('a.asm.title')} subtitle={t('a.asm.subtitle')} back refreshing={catalog.isRefetching} onRefresh={() => void catalog.refetch()}>
      <Segmented<Tab> value={tab} onChange={setTab} options={[{ value: 'physical', label: t('a.asm.physical') }, { value: 'discipline', label: t('a.asm.disciplines') }]} />
      <Field label={t('a.asm.search')} value={query} onChangeText={setQuery} placeholder={t('a.asm.searchPlaceholder')} autoCorrect={false} returnKeyType="search" style={{ marginTop: space.md }} />
      <Async query={catalog}>
        {({ types }) => {
          const groups =
            tab === 'physical'
              ? CORE_ATTRIBUTES.map((a) => ({ key: a.key, name: a.name, indicators: a.indicators.map((i) => i.key) }))
              : DISCIPLINES.filter((d) => enrolled.has(d.key)).map((d) => ({ key: d.key, name: d.name, indicators: d.attributes.flatMap((a) => a.indicators.map((i) => i.key)) }));
          if (groups.length === 0) {
            return <Card style={{ marginTop: space.lg }}><T variant="small" center>{t('a.asm.noDiscipline')}</T></Card>;
          }
          return (
            <>
              {groups.map((g) => {
                const needle = query.trim().toLowerCase();
                if (notApplicable.has(g.key)) {
                  return needle ? null : <T key={g.key} variant="tiny" style={{ marginTop: space.md }}>{t('a.asm.na', { name: g.name })}</T>;
                }
                const items = types
                  .filter((t) => t.indicators.some((i) => g.indicators.includes(i.key)) && (t.standardized || t.inputKind === 'rating') && (!needle || `${t.name} ${g.name} ${t.key}`.toLowerCase().includes(needle)))
                  // Adaptive athletes see seated alternatives first (A14).
                  .sort((x, y) => (adaptive ? Number(ADAPTIVE_ASSESSMENTS.has(y.key)) - Number(ADAPTIVE_ASSESSMENTS.has(x.key)) : 0));
                if (items.length === 0) return null;
                return (
                  <Section key={g.key} title={g.name}>
                    <Card style={{ paddingVertical: space.xs }}>
                      {items.map((test, i) => (
                        <Row key={test.key} style={[{ paddingVertical: space.md }, i > 0 ? { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line } : null]}>
                          <View style={{ flex: 1 }}>
                            <T variant="bodyStrong" onPress={() => router.push(`/assessments/${test.key}`)} accessibilityRole="link">{test.name}</T>
                            <T variant="tiny">
                              {test.latest ? t('a.asm.latest', { value: formatAssessmentValue(test.latest.rawValue, test.latest.unit, units), score: Math.round(test.latest.score), when: relativeTime(test.latest.measuredAt) }) : test.standardized ? t('a.asm.notTaken') : t('a.asm.notRated')}
                            </T>
                          </View>
                          {ADAPTIVE_ASSESSMENTS.has(test.key) ? <Pill label={t('a.asm.seated')} color={colors.lume} /> : null}
                          {test.latest ? <Pill label={String(Math.round(test.latest.score))} color={colors.gold} /> : null}
                          <Icon name="chevronRight" size={16} color={colors.textFaint} />
                        </Row>
                      ))}
                    </Card>
                  </Section>
                );
              })}
              <T variant="tiny" center style={{ marginTop: space.lg }}>{t('a.asm.footer')}</T>
            </>
          );
        }}
      </Async>
    </Screen>
  );
}
