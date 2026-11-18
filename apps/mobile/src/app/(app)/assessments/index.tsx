import { ADAPTIVE_ASSESSMENTS, CORE_ATTRIBUTES, DISCIPLINES } from '@ascensis/engine';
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
    <Screen title="Assessments" subtitle="What you show is what the ledger records. Repeat a test and its result becomes established." back refreshing={catalog.isRefetching} onRefresh={() => void catalog.refetch()}>
      <Segmented<Tab> value={tab} onChange={setTab} options={[{ value: 'physical', label: 'Physical' }, { value: 'discipline', label: 'My disciplines' }]} />
      <Field label="Search assessments" value={query} onChangeText={setQuery} placeholder="Search tests or attributes" autoCorrect={false} returnKeyType="search" style={{ marginTop: space.md }} />
      <Async query={catalog}>
        {({ types }) => {
          const groups =
            tab === 'physical'
              ? CORE_ATTRIBUTES.map((a) => ({ key: a.key, name: a.name, indicators: a.indicators.map((i) => i.key) }))
              : DISCIPLINES.filter((d) => enrolled.has(d.key)).map((d) => ({ key: d.key, name: d.name, indicators: d.attributes.flatMap((a) => a.indicators.map((i) => i.key)) }));
          if (groups.length === 0) {
            return <Card style={{ marginTop: space.lg }}><T variant="small" center>Add a discipline in your profile to see its tests here.</T></Card>;
          }
          return (
            <>
              {groups.map((g) => {
                const needle = query.trim().toLowerCase();
                if (notApplicable.has(g.key)) {
                  return needle ? null : <T key={g.key} variant="tiny" style={{ marginTop: space.md }}>{g.name}: not applicable — left out of your power and rank.</T>;
                }
                const items = types
                  .filter((t) => t.indicators.some((i) => g.indicators.includes(i.key)) && (t.standardized || t.inputKind === 'rating') && (!needle || `${t.name} ${g.name} ${t.key}`.toLowerCase().includes(needle)))
                  // Adaptive athletes see seated alternatives first (A14).
                  .sort((x, y) => (adaptive ? Number(ADAPTIVE_ASSESSMENTS.has(y.key)) - Number(ADAPTIVE_ASSESSMENTS.has(x.key)) : 0));
                if (items.length === 0) return null;
                return (
                  <Section key={g.key} title={g.name}>
                    <Card style={{ paddingVertical: space.xs }}>
                      {items.map((t, i) => (
                        <Row key={t.key} style={[{ paddingVertical: space.md }, i > 0 ? { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line } : null]}>
                          <View style={{ flex: 1 }}>
                            <T variant="bodyStrong" onPress={() => router.push(`/assessments/${t.key}`)} accessibilityRole="link">{t.name}</T>
                            <T variant="tiny">
                              {t.latest ? `${formatAssessmentValue(t.latest.rawValue, t.latest.unit, units)} · score ${Math.round(t.latest.score)} · ${relativeTime(t.latest.measuredAt)}` : t.standardized ? 'Standardized test · not taken yet' : 'Rating · not recorded yet'}
                            </T>
                          </View>
                          {ADAPTIVE_ASSESSMENTS.has(t.key) ? <Pill label="Seated" color={colors.lume} /> : null}
                          {t.latest ? <Pill label={String(Math.round(t.latest.score))} color={colors.gold} /> : null}
                          <Icon name="chevronRight" size={16} color={colors.textFaint} />
                        </Row>
                      ))}
                    </Card>
                  </Section>
                );
              })}
              <T variant="tiny" center style={{ marginTop: space.lg }}>Scores are game scores from reference tables — a way to see your own progress, not a clinical measurement.</T>
            </>
          );
        }}
      </Async>
    </Screen>
  );
}
