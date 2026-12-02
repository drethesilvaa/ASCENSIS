import { getRace } from '@ascensis/engine';
import { router, useLocalSearchParams } from 'expo-router';
import { Image, View } from 'react-native';
import { useHeroes } from '@/api/hooks';
import type { Hero } from '@/api/types';
import { artFor } from '@/components/art/manifest';
import { RankBadge } from '@/components/art/Crest';
import { HeroAction } from '@/components/art/HeroAction';
import { RadarChart } from '@/components/ui/Chart';
import { Async, Button, Card, Divider, EmptyState, ListItem, Notice, Pill, ProgressBar, Row, Screen, Section, T } from '@/components/ui';
import { colors, confidenceColor, confidenceLabel, space } from '@/theme';
import { isReality } from '@/edition';
import { tr, trMaybe } from '@/lib/i18n';
import { catalogueHref, trackPromptTap } from '@/lib/assessmentLinks';

/**
 * One benchmark: how you compare (shape and level), where the gaps are and
 * what to do about them, then what this level looks like in real numbers.
 */
export default function HeroProfile() {
  const { key } = useLocalSearchParams<{ key: string }>();
  const heroes = useHeroes();

  return (
    <Screen title="Benchmark" back refreshing={heroes.isRefetching} onRefresh={() => void heroes.refetch()}>
      <Async query={heroes}>
        {({ heroes: list, minAssessed, notice }) => {
          const hero = list.find((item) => item.key === key);
          if (!hero) return <EmptyState icon="warning" title="Benchmark not found" body="This benchmark is no longer available." action="All benchmarks" onAction={() => router.replace('/heroes')} />;
          return (
            <>
              <Summary hero={hero} minAssessed={minAssessed} />
              <ShapeSection hero={hero} />
              <AttributeSection hero={hero} />
              <FocusSection hero={hero} />
              {hero.anchors.length ? (
                <Section title="What this level looks like">
                  <Card>
                    <View style={{ gap: space.sm }}>
                      {hero.anchors.map((a) => (
                        <Row key={a} align="flex-start" gap={space.sm}>
                          <View style={{ width: 6, height: 6, borderRadius: 3, marginTop: 8, backgroundColor: hero.palette.primary }} />
                          <T variant="body" style={{ flex: 1 }}>{a}</T>
                        </Row>
                      ))}
                    </View>
                    <T variant="tiny" style={{ marginTop: space.md }}>Typical figures. They vary with sex, age and weight class.</T>
                  </Card>
                </Section>
              ) : null}
              <Section title="About">
                <Card>
                  <T variant="small">{hero.lore}</T>
                  <T variant="lore" style={{ marginTop: space.md }}>“{hero.quote}”</T>
                </Card>
              </Section>
              <Notice>{notice}</Notice>
            </>
          );
        }}
      </Async>
    </Screen>
  );
}

function Summary({ hero, minAssessed }: { hero: Hero; minAssessed: number }) {
  const race = getRace(hero.raceKey);
  const heroArt = artFor('hero', hero.key);
  const missing = Math.max(0, minAssessed - hero.assessed);
  return (
    <Card style={{ padding: 0, overflow: 'hidden', marginTop: space.md }} accent={hero.palette.primary}>
      {isReality ? (
        <View style={{ height: 4, backgroundColor: hero.palette.primary }} />
      ) : (
        <View style={{ height: 238, alignItems: 'center', justifyContent: 'flex-end', backgroundColor: colors.surfaceRaised }}>
          <HeroAction heroKey={hero.key} size={260} style={{ position: 'absolute', bottom: -8 }} />
          {heroArt ? <Image source={heroArt} style={{ width: 72, height: 72, borderRadius: 36, position: 'absolute', top: space.lg, left: space.lg, backgroundColor: colors.surfaceSunken }} resizeMode="cover" accessibilityLabel={trMaybe(`${hero.name} portrait`)} /> : null}
        </View>
      )}
      <View style={{ padding: space.lg + 2 }}>
        <Row align="flex-start">
          <View style={{ flex: 1 }}>
            <T variant="title">{hero.name}</T>
            <T variant="lore" style={{ marginTop: space.xs }}>{hero.epithet}</T>
            <T variant="small" style={{ marginTop: space.xs }}>{hero.archetype}</T>
          </View>
          <RankBadge rankKey={hero.rankKey} size={56} />
        </Row>
        <Row gap={space.sm} style={{ marginTop: space.md, flexWrap: 'wrap' }}>
          <Pill label={race?.name ?? hero.raceKey} color={race?.palette.primary} />
          {hero.tier === 'club' ? <Pill label="Club level" color={colors.success} /> : null}
        </Row>
        <Divider />
        <Row gap={space.xl} align="flex-start">
          <Metric label="Shape match" value={hero.resemblance === null ? '–' : `${hero.resemblance}%`} hint="How alike your strongest and weakest attributes are" />
          <Metric label="Level" value={`${hero.progress}%`} hint="How far toward their numbers you are" />
        </Row>
        {missing > 0 ? (
          <>
            <T variant="small" style={{ marginTop: space.md }}>{`Assess ${missing} more attributes to see your shape match.`}</T>
            <Button label="Assess attributes" icon="ruler" small variant="secondary" onPress={() => { trackPromptTap('heroes', 'catalogue'); router.push(catalogueHref('heroes', 'new')); }} style={{ marginTop: space.sm, alignSelf: 'flex-start' }} />
          </>
        ) : null}
      </View>
    </Card>
  );
}

function Metric({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <View style={{ flex: 1 }} accessible accessibilityLabel={`${tr(label)}: ${value}. ${tr(hint)}`}>
      <T variant="title">{value}</T>
      <T variant="bodyStrong">{label}</T>
      <T variant="tiny">{hint}</T>
    </View>
  );
}

function ShapeSection({ hero }: { hero: Hero }) {
  return (
    <Section title="Your profile against theirs">
      <Card>
        <RadarChart axes={hero.comparison.map((c) => ({ label: c.name, you: c.you, reference: c.hero }))} color={hero.palette.primary} />
        <Row gap={space.lg} style={{ justifyContent: 'center', marginTop: space.sm }}>
          <Row gap={space.xs}>
            <View style={{ width: 12, height: 12, borderRadius: 3, backgroundColor: `${hero.palette.primary}55`, borderWidth: 1.5, borderColor: hero.palette.primary }} />
            <T variant="tiny">{hero.name}</T>
          </Row>
          <Row gap={space.xs}>
            <View style={{ width: 12, height: 12, borderRadius: 6, borderWidth: 2, borderColor: colors.text }} />
            <T variant="tiny">You</T>
          </Row>
        </Row>
      </Card>
    </Section>
  );
}

function AttributeSection({ hero }: { hero: Hero }) {
  return (
    <Section title="Attribute by attribute">
      <Card>
        <T variant="tiny" style={{ marginBottom: space.md }}>The line marks their level. Faded bars are provisional scores that firm up with standardised tests.</T>
        <View style={{ gap: space.lg }}>
          {hero.comparison.map((c) => {
            const you = c.you === null ? null : Math.round(c.you);
            const gap = you === null ? null : you - c.hero;
            const firm = c.confidenceLevel === 'established' || c.confidenceLevel === 'developing';
            const a11y = you === null ? `${c.name}: not assessed. Their level ${c.hero}.` : `${c.name}: you ${you}, their level ${c.hero}.`;
            return (
              <View key={c.key} accessible={you !== null} accessibilityLabel={trMaybe(a11y)}>
                <Row style={{ justifyContent: 'space-between' }}>
                  <Row gap={space.sm} style={{ flex: 1 }}>
                    <T variant="bodyStrong">{c.name}</T>
                    {you !== null && !firm ? <Pill label={confidenceLabel[c.confidenceLevel] ?? 'Provisional'} color={confidenceColor[c.confidenceLevel]} /> : null}
                  </Row>
                  {you === null ? (
                    <Button label="Assess" small variant="ghost" onPress={() => router.push(`/attributes/${c.key}`)} />
                  ) : (
                    <Row gap={space.sm}>
                      <T variant="small">{`${you} / ${c.hero}`}</T>
                      <T variant="small" color={gap! >= 0 ? colors.success : colors.textMuted} style={{ minWidth: 44, textAlign: 'right' }}>{gap! >= 0 ? 'Ahead' : `${gap}`}</T>
                    </Row>
                  )}
                </Row>
                <View style={{ marginTop: space.xs }}>
                  <ProgressBar value={you ?? 0} marker={c.hero} color={firm ? hero.palette.primary : `${hero.palette.primary}80`} height={6} />
                </View>
              </View>
            );
          })}
        </View>
      </Card>
    </Section>
  );
}

/** The two biggest gaps to close, and where you are already closest. */
function FocusSection({ hero }: { hero: Hero }) {
  const measured = hero.comparison.filter((c) => c.you !== null).map((c) => ({ ...c, gap: c.hero - c.you!, share: c.hero > 0 ? c.you! / c.hero : 0 }));
  if (!measured.length) return null;
  const gaps = measured.filter((c) => c.gap > 0).sort((a, b) => b.gap - a.gap).slice(0, 2);
  const best = [...measured].sort((a, b) => b.share - a.share)[0]!;
  const unassessed = hero.comparison.filter((c) => c.you === null);
  return (
    <Section title="Where to focus">
      <Card style={{ paddingVertical: space.xs }}>
        {gaps.map((c) => (
          <ListItem key={c.key} icon="flag" color={hero.palette.primary} title={c.name} detail={`${Math.round(c.gap)} points behind their level. See how to test and train it.`} onPress={() => router.push(`/attributes/${c.key}`)} />
        ))}
        {best.share >= 1 ? (
          <ListItem icon="check" color={colors.success} title={best.name} detail="You are already at their level here." onPress={() => router.push(`/attributes/${best.key}`)} />
        ) : (
          <ListItem icon="star" color={colors.gold} title={best.name} detail={`Your closest attribute: ${Math.round(best.share * 100)}% of their level.`} onPress={() => router.push(`/attributes/${best.key}`)} />
        )}
        {unassessed.length ? (
          <ListItem icon="ruler" title="Fill in the gaps" detail={`${unassessed.length} attributes not assessed yet. More tests make this comparison sharper.`} onPress={() => { trackPromptTap('heroes', 'catalogue'); router.push(catalogueHref('heroes', 'new')); }} />
        ) : null}
      </Card>
    </Section>
  );
}
