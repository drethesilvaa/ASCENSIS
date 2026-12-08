import { ADAPTIVE_ASSESSMENTS, baselineBattery, CORE_ATTRIBUTES, DISCIPLINES, NO_EQUIPMENT, testLogistics } from '@ascensis/engine';
import { trMaybe, useT } from '@/lib/i18n';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import { useAssessmentCatalog, useMe } from '@/api/hooks';
import { useTrainingPreferences } from '@/api/training';
import { Async, Card, Chip, Icon, Pill, Row, Screen, Section, Segmented, T } from '@/components/ui';
import { formatAssessmentValue, relativeTime, retestIn } from '@/lib/format';
import { useUnits } from '@/lib/units';
import { colors, radius, space } from '@/theme';
import { BASELINE_UNTIL, baselineHref, isProvisional, surfaceOf, testHref, trackPromptTap, useNextUnlock, usePromptSeen, useStandardizedCore } from '@/lib/assessmentLinks';

type Tab = 'physical' | 'discipline';
type Filter = 'all' | 'due' | 'new' | 'noeq';

const noEquipment = (key: string) => NO_EQUIPMENT.has(testLogistics(key)?.equipment ?? 'gym');

/** The catalogue of tests, grouped by the attribute they measure. */
export default function Assessments() {
  const { t } = useT();
  const units = useUnits();
  const catalog = useAssessmentCatalog();
  const me = useMe();
  const [tab, setTab] = useState<Tab>('physical');
  const params = useLocalSearchParams<{ from?: string; filter?: string }>();
  // Tests opened from here keep the surface that brought the athlete to the catalogue.
  const from = surfaceOf(params.from);
  const [filter, setFilter] = useState<Filter>(params.filter === 'due' || params.filter === 'new' || params.filter === 'noeq' ? params.filter : 'all');
  // The one test to suggest first: the next unmeasured attribute's starter test.
  const startHere = useNextUnlock()?.typeKey;
  // Until three core attributes have standardized results, the baseline is pinned on top.
  const standardized = useStandardizedCore();
  const offerBaseline = standardized !== null && standardized < BASELINE_UNTIL;
  usePromptSeen('catalogue', null, offerBaseline);
  const [query, setQuery] = useState('');
  const enrolled = new Set(me.data?.disciplines.map((d) => d.disciplineKey));
  const prefs = useTrainingPreferences();
  const adaptive = prefs.data?.adaptiveAthlete ?? false;
  const notApplicable = new Set(prefs.data?.notApplicableAttributes ?? []);

  return (
    <Screen title={t('a.asm.title')} back refreshing={catalog.isRefetching} onRefresh={() => void catalog.refetch()}>
      <Segmented<Tab> value={tab} onChange={setTab} options={[{ value: 'physical', label: t('a.asm.physical') }, { value: 'discipline', label: t('a.asm.disciplines') }]} />

      <View style={styles.search}>
        <Icon name="search" size={18} color={colors.textMuted} />
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder={trMaybe(t('a.asm.searchPlaceholder'))}
          accessibilityLabel={t('a.asm.search')}
          placeholderTextColor={colors.textMuted}
          selectionColor={colors.gold}
          autoCorrect={false}
          returnKeyType="search"
          clearButtonMode="while-editing"
          style={styles.searchInput}
        />
      </View>

      {offerBaseline && tab === 'physical' ? (
        <Card
          accent={colors.gold}
          label={t('a.base.catTitle')}
          onPress={() => { trackPromptTap('catalogue', 'baseline'); router.push(baselineHref('catalogue')); }}
          style={{ marginTop: space.md }}
        >
          <Row gap={space.sm}>
            <Icon name="ruler" color={colors.gold} />
            <View style={{ flex: 1 }}>
              <T variant="heading">{t('a.base.catTitle')}</T>
              <T variant="small">{t('a.base.catBody', { count: baselineBattery({ adaptive, notApplicable: [...notApplicable] }).length })}</T>
            </View>
            <Icon name="chevronRight" size={16} color={colors.textFaint} />
          </Row>
        </Card>
      ) : null}

      <Async query={catalog}>
        {({ types }) => {
          const groups =
            tab === 'physical'
              ? CORE_ATTRIBUTES.map((a) => ({ key: a.key, name: a.name, indicators: a.indicators.map((i) => i.key) }))
              : DISCIPLINES.filter((d) => enrolled.has(d.key)).map((d) => ({ key: d.key, name: d.name, indicators: d.attributes.flatMap((a) => a.indicators.map((i) => i.key)) }));
          if (groups.length === 0) {
            return <Card style={{ marginTop: space.lg }}><T variant="small" center>{t('a.asm.noDiscipline')}</T></Card>;
          }
          const needle = query.trim().toLowerCase();
          const applicable = groups.filter((g) => !notApplicable.has(g.key));
          const inGroup = (g: (typeof groups)[number]) =>
            types.filter((x) => x.indicators.some((i) => g.indicators.includes(i.key)) && (x.standardized || x.inputKind === 'rating'));
          // Counts for the whole tab, before search and filter, so the chips say what each filter holds.
          const tabTests = [...new Map(applicable.flatMap(inGroup).map((x) => [x.key, x])).values()];
          const dueCount = tabTests.filter((x) => retestIn(x.latest, x.retestDays) === 0).length;
          const newCount = tabTests.filter((x) => !x.latest).length;
          const noEqCount = tabTests.filter((x) => noEquipment(x.key)).length;
          const matches = (x: (typeof types)[number]) =>
            filter === 'due' ? retestIn(x.latest, x.retestDays) === 0 : filter === 'new' ? !x.latest : filter === 'noeq' ? noEquipment(x.key) : true;
          // A test that measures several attributes is listed once, under the first, with the rest as "Also …".
          const listed = new Set<string>();
          const otherGroups = (testKey: string, here: string) => {
            const x = types.find((y) => y.key === testKey);
            return applicable.filter((g) => g.key !== here && x?.indicators.some((i) => g.indicators.includes(i.key))).map((g) => g.name);
          };

          const sections = groups.map((g) => {
            if (notApplicable.has(g.key)) {
              return needle || filter !== 'all' ? null : <T key={g.key} variant="tiny" style={{ marginTop: space.md }}>{t('a.asm.na', { name: g.name })}</T>;
            }
            const items = inGroup(g)
              .filter((x) => matches(x) && (!needle || `${x.name} ${g.name} ${x.key}`.toLowerCase().includes(needle)))
              // Adaptive athletes see seated alternatives first (A14).
              .filter((x) => !listed.has(x.key))
              .sort((x, y) => (adaptive ? Number(ADAPTIVE_ASSESSMENTS.has(y.key)) - Number(ADAPTIVE_ASSESSMENTS.has(x.key)) : 0));
            items.forEach((x) => listed.add(x.key));
            if (items.length === 0) return null;
            return (
              <Section key={g.key} title={g.name} style={{ marginTop: space.lg }}>
                <Card style={{ paddingVertical: space.xs }}>
                  {items.map((test, i) => {
                    const wait = retestIn(test.latest, test.retestDays);
                    const minutes = testLogistics(test.key)?.minutes;
                    const also = otherGroups(test.key, g.key);
                    return (
                      <Pressable
                        key={test.key}
                        accessibilityRole="button"
                        accessibilityLabel={trMaybe(test.name)}
                        onPress={() => router.push(testHref(test.key, from === 'unknown' ? 'catalogue' : from))}
                        style={({ pressed }) => [styles.row, i > 0 ? styles.divider : null, pressed ? { opacity: 0.6 } : null]}>
                        <View style={{ flex: 1 }}>
                          <T variant="bodyStrong" numberOfLines={2}>{test.name}</T>
                          <T variant="tiny" numberOfLines={1}>
                            {test.latest
                              ? `${formatAssessmentValue(test.latest.rawValue, test.latest.unit, units)} · ${isProvisional(test.latest) ? t('a.confirm.provisional') : relativeTime(test.latest.measuredAt)}`
                              : test.standardized ? t('a.asm.notTaken') : t('a.asm.notRated')}
                            {minutes ? ` · ${t('a.asm.minutes', { min: minutes })}` : ''}
                          </T>
                          {also.length ? <T variant="tiny" color={colors.textFaint} numberOfLines={1}>{t('a.asm.also', { name: also.join(', ') })}</T> : null}
                        </View>
                        {test.key === startHere && !test.latest ? <Pill label={t('a.asm.startHere')} color={colors.gold} /> : null}
                        {ADAPTIVE_ASSESSMENTS.has(test.key) ? <Pill label={t('a.asm.seated')} color={colors.lume} /> : null}
                        {wait === 0 ? <Pill label={t('a.asm.due')} color={colors.success} icon="refresh" /> : null}
                        {test.latest ? <T variant="numberSmall" color={colors.gold} style={styles.score}>{Math.round(test.latest.score)}</T> : null}
                        <Icon name="chevronRight" size={16} color={colors.textFaint} />
                      </Pressable>
                    );
                  })}
                </Card>
              </Section>
            );
          });

          return (
            <>
              <Row gap={space.xs} style={{ flexWrap: 'wrap', marginTop: space.md }}>
                <Chip label={t('a.asm.fAll')} selected={filter === 'all'} onPress={() => setFilter('all')} />
                <Chip label={t('a.asm.fDue', { count: dueCount })} selected={filter === 'due'} onPress={() => setFilter('due')} />
                <Chip label={t('a.asm.fNew', { count: newCount })} selected={filter === 'new'} onPress={() => setFilter('new')} />
                {noEqCount > 0 ? <Chip label={`${t('a.asm.noEquipment')} (${noEqCount})`} selected={filter === 'noeq'} onPress={() => setFilter('noeq')} /> : null}
              </Row>
              {sections.some(Boolean) ? sections : (
                <Card style={{ marginTop: space.lg }}><T variant="small" center>{t('a.asm.noMatch')}</T></Card>
              )}
              <T variant="tiny" center style={{ marginTop: space.xl }}>{t('a.asm.subtitle')}</T>
              <T variant="tiny" center style={{ marginTop: space.xs }}>{t('a.asm.footer')}</T>
            </>
          );
        }}
      </Async>
    </Screen>
  );
}

const styles = StyleSheet.create({
  search: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginTop: space.md, paddingHorizontal: space.md, minHeight: 44, borderRadius: radius.md, borderWidth: 1, borderColor: colors.field, backgroundColor: colors.surfaceRaised },
  searchInput: { flex: 1, color: colors.text, fontSize: 16, paddingVertical: space.sm, textAlignVertical: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingVertical: space.md, minHeight: 56 },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line },
  score: { minWidth: 28, textAlign: 'right' },
});
