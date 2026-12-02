import { getRace } from '@ascensis/engine';
import { router } from 'expo-router';
import { Image, View } from 'react-native';
import { useHeroes } from '@/api/hooks';
import type { Hero } from '@/api/types';
import { artFor } from '@/components/art/manifest';
import { RankBadge } from '@/components/art/Crest';
import { Portrait } from '@/components/art/Portrait';
import { RadarChart } from '@/components/ui/Chart';
import { Async, Button, Card, Icon, Notice, Pill, Row, Screen, Section, T } from '@/components/ui';
import { colors, space } from '@/theme';
import { copy, isReality } from '@/edition';
import { trMaybe } from '@/lib/i18n';
import { catalogueHref, PromptSeen, trackPromptTap } from '@/lib/assessmentLinks';

/** Benchmarks: your closest match first, then a club-level stepping stone and the elite archetypes. */
export default function Heroes() {
  const heroes = useHeroes();

  return (
    <Screen title={copy.heroesTitle} subtitle={copy.heroesSubtitle} back refreshing={heroes.isRefetching} onRefresh={() => void heroes.refetch()}>
      <Async query={heroes}>
        {({ heroes: list, closest, minAssessed, notice }) => {
          const match = list.find((h) => h.key === closest);
          const assessed = list[0]?.assessed ?? 0;
          const total = list[0]?.comparison.length ?? 8;
          const club = list.filter((h) => h.tier === 'club');
          const elite = list.filter((h) => h.tier !== 'club');
          return (
            <>
              {match ? (
                <ClosestMatch hero={match} />
              ) : (
                <Card style={{ marginTop: space.md }}>
                  <Row align="flex-start">
                    <Icon name="ruler" color={colors.gold} />
                    <View style={{ flex: 1 }}>
                      <T variant="heading">Find your closest match</T>
                      <T variant="small" style={{ marginTop: space.xs }}>{`You have assessed ${assessed} of ${total} attributes. Assess ${Math.max(1, minAssessed - assessed)} more to see which benchmark you are built like.`}</T>
                    </View>
                  </Row>
                  <PromptSeen surface="heroes" />
                  <Button label="Assess attributes" icon="ruler" small variant="secondary" onPress={() => { trackPromptTap('heroes', 'catalogue'); router.push(catalogueHref('heroes', 'new')); }} style={{ marginTop: space.md, alignSelf: 'flex-start' }} />
                </Card>
              )}

              {club.length ? (
                <Section title="Stepping stone">
                  {club.map((h) => <BenchmarkCard key={h.key} hero={h} closest={false} />)}
                </Section>
              ) : null}
              <Section title="Elite">
                {elite.map((h) => <BenchmarkCard key={h.key} hero={h} closest={closest === h.key} />)}
              </Section>
              <Notice>{notice}</Notice>
            </>
          );
        }}
      </Async>
    </Screen>
  );
}

/** The elite archetype you are built most like, with the two numbers that matter. */
function ClosestMatch({ hero }: { hero: Hero }) {
  return (
    <Card onPress={() => router.push(`/heroes/${hero.key}`)} accent={hero.palette.primary} style={{ marginTop: space.md }} label={`Open ${hero.name}`}>
      <T variant="label" color={colors.textMuted}>Your closest match</T>
      <Row style={{ marginTop: space.sm }}>
        <RadarChart axes={hero.comparison.map((c) => ({ label: c.name, you: c.you, reference: c.hero }))} color={hero.palette.primary} size={84} labels={false} />
        <View style={{ flex: 1 }}>
          <T variant="heading">{hero.name}</T>
          <T variant="small">{hero.epithet}</T>
          <Row gap={space.lg} style={{ marginTop: space.sm }}>
            <Stat label="Shape match" value={`${hero.resemblance ?? 0}%`} />
            <Stat label="Level" value={`${hero.progress}%`} />
          </Row>
        </View>
        <Icon name="chevronRight" size={18} color={colors.textFaint} />
      </Row>
    </Card>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View>
      <T variant="heading">{value}</T>
      <T variant="tiny">{label}</T>
    </View>
  );
}

function BenchmarkCard({ hero: h, closest }: { hero: Hero; closest: boolean }) {
  const race = getRace(h.raceKey);
  const heroArt = artFor('hero', h.key);
  const summary = h.resemblance !== null ? `Shape match ${h.resemblance}% · Level ${h.progress}%` : h.progress > 0 ? `Level ${h.progress}%` : null;
  return (
    <Card onPress={() => router.push(`/heroes/${h.key}`)} style={{ marginBottom: space.md }} accent={closest ? h.palette.primary : undefined} label={`Open ${h.name}`}>
      <Row align="flex-start">
        {isReality ? (
          <View style={{ width: 4, alignSelf: 'stretch', borderRadius: 2, backgroundColor: h.palette.primary }} />
        ) : heroArt ? (
          <Image source={heroArt} style={{ width: 64, height: 64, borderRadius: 32, backgroundColor: colors.surfaceSunken }} resizeMode="cover" accessibilityLabel={trMaybe(`${h.name} portrait`)} />
        ) : (
          <Portrait raceKey={h.raceKey} size={64} round />
        )}
        <View style={{ flex: 1 }}>
          <T variant="heading">{h.name}</T>
          <T variant="small">{h.epithet}</T>
          <Row gap={space.sm} style={{ marginTop: space.sm, flexWrap: 'wrap' }}>
            <Pill label={race?.name ?? h.raceKey} color={race?.palette.primary} />
            {closest ? <Pill label="Most like you" color={colors.gold} icon="sparkle" /> : null}
          </Row>
          {summary ? <T variant="tiny" style={{ marginTop: space.sm }}>{summary}</T> : null}
        </View>
        <RankBadge rankKey={h.rankKey} size={40} />
        <View style={{ alignSelf: 'center' }}><Icon name="chevronRight" size={18} color={colors.textFaint} /></View>
      </Row>
    </Card>
  );
}
