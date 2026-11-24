import { getClass, getRace, getRank } from '@ascensis/engine';
import { useLocalSearchParams } from 'expo-router';
import { Image, View } from 'react-native';
import { useHeroes } from '@/api/hooks';
import { artFor } from '@/components/art/manifest';
import { RankBadge } from '@/components/art/Crest';
import { HeroAction } from '@/components/art/HeroAction';
import { Async, Card, EmptyState, Icon, Notice, Pill, ProgressBar, Row, Screen, Section, T } from '@/components/ui';
import { colors, space } from '@/theme';
import { isReality } from '@/edition';
import { trMaybe } from '@/lib/i18n';

export default function HeroProfile() {
  const { key } = useLocalSearchParams<{ key: string }>();
  const heroes = useHeroes();

  return (
    <Screen title="Hero profile" back refreshing={heroes.isRefetching} onRefresh={() => void heroes.refetch()}>
      <Async query={heroes}>
        {({ heroes: list, notice }) => {
          const hero = list.find((item) => item.key === key);
          if (!hero) return <EmptyState icon="warning" title="Hero not found" body="This benchmark is no longer available." />;
          const race = getRace(hero.raceKey);
          const rank = getRank(hero.rankKey);
          const heroArt = artFor('hero', hero.key);
          return (
            <>
              <Card style={{ padding: 0, overflow: 'hidden' }} accent={hero.palette.primary}>
                {isReality ? null : <View style={{ height: 238, alignItems: 'center', justifyContent: 'flex-end', backgroundColor: colors.surfaceRaised }}>
                  <HeroAction heroKey={hero.key} size={260} style={{ position: 'absolute', bottom: -8 }} />
                  {heroArt ? <Image source={heroArt} style={{ width: 72, height: 72, borderRadius: 36, position: 'absolute', top: space.lg, left: space.lg, backgroundColor: colors.surfaceSunken }} resizeMode="cover" accessibilityLabel={trMaybe(`${hero.name} portrait`)} /> : null}
                  <View style={{ position: 'absolute', top: space.lg, right: space.lg }}><RankBadge rankKey={hero.rankKey} size={68} /></View>
                </View>}
                <View style={{ padding: space.lg + 2 }}>
                  {isReality ? (
                    <Row align="flex-start">
                      <T variant="title" color={hero.palette.primary} style={{ flex: 1 }}>{hero.name}</T>
                      <RankBadge rankKey={hero.rankKey} size={56} />
                    </Row>
                  ) : <T variant="title" color={hero.palette.primary}>{hero.name}</T>}
                  <T variant="lore" style={{ marginTop: space.xs }}>{hero.epithet}</T>
                  <T variant="small" style={{ marginTop: space.xs }}>{hero.archetype}</T>
                  <Row gap={space.sm} style={{ marginTop: space.md, flexWrap: 'wrap' }}>
                    <Pill label={race?.name ?? hero.raceKey} color={race?.palette.primary} />
                    <Pill label={getClass(hero.classKey)?.name ?? hero.classKey} color={getClass(hero.classKey)?.color} />
                    <Pill label={rank?.name ?? hero.rankKey} color={rank?.color} />
                  </Row>
                  <T variant="small" style={{ marginTop: space.lg }}>{hero.lore}</T>
                  <T variant="lore" style={{ marginTop: space.md }}>“{hero.quote}”</T>
                </View>
              </Card>

              <Section title="Benchmark profile">
                <Card>
                  <T variant="tiny" style={{ marginBottom: space.md }}>Your current validated attributes are compared with this fictional reference. Unassessed values remain unassessed.</T>
                  <View style={{ gap: space.md }}>
                    {hero.comparison.map((c) => (
                      <View key={c.key}>
                        <Row style={{ justifyContent: 'space-between' }}>
                          <T variant="bodyStrong">{c.name}</T>
                          <T variant="small">{c.you === null ? 'Not assessed' : `${Math.round(c.you)} / ${c.hero}`}</T>
                        </Row>
                        <ProgressBar value={c.you ?? 0} marker={c.hero} color={c.you === null ? colors.line : hero.palette.primary} height={6} />
                      </View>
                    ))}
                  </View>
                </Card>
              </Section>

              <Card accent={hero.palette.primary}>
                <Row align="flex-start">
                  <Icon name="sparkle" color={hero.palette.primary} />
                  <View style={{ flex: 1 }}>
                    <T variant="heading">Your resemblance</T>
                    <T variant="small" style={{ marginTop: space.xs }}>{hero.resemblance !== null ? `${hero.resemblance}% profile resemblance based on your assessed physical attributes.` : 'Assess three physical attributes to see how your profile compares.'}</T>
                  </View>
                </Row>
              </Card>
              <Notice>{notice}</Notice>
            </>
          );
        }}
      </Async>
    </Screen>
  );
}
