import { getClass, getRace, getRank } from '@ascensis/engine';
import { useState } from 'react';
import { Image, View } from 'react-native';
import { useHeroes } from '@/api/hooks';
import { RankCrest } from '@/components/art/Crest';
import { Portrait } from '@/components/art/Portrait';
import { artFor } from '@/components/art/manifest';
import { Async, Card, Notice, Pill, ProgressBar, Row, Screen, T } from '@/components/ui';
import { colors, space } from '@/theme';

/** Heroes: fictional benchmarks. Their appearance is derived from their form, like every character's. */
export default function Heroes() {
  const heroes = useHeroes();
  const [open, setOpen] = useState<string | null>(null);

  return (
    <Screen title="Heroes of Ilvaren" subtitle="Legends of the Ascent. Measure your attributes against theirs." back refreshing={heroes.isRefetching} onRefresh={() => void heroes.refetch()}>
      <Async query={heroes}>
        {({ heroes: list, closest, notice }) => (
          <>
            {list.map((h) => {
              const expanded = open === h.key;
              const race = getRace(h.raceKey);
              const heroArt = artFor('hero', h.key);
              return (
                <Card key={h.key} onPress={() => setOpen(expanded ? null : h.key)} style={{ marginBottom: space.md }} accent={closest === h.key ? h.palette.primary : undefined} label={h.name}>
                  <Row align="flex-start">
                    {heroArt ? <Image source={heroArt} style={{ width: 64, height: 64, borderRadius: 32 }} resizeMode="cover" accessibilityLabel={`${h.name} portrait`} /> : <Portrait raceKey={h.raceKey} size={64} round appearance={{ accentColor: 'gilt', hairStyle: h.key.length % 2 ? 'long' : 'tied', hairColor: ['raven', 'auburn', 'frost', 'chestnut', 'umber', 'wheat'][h.name.length % 6], outfit: h.classKey === 'pathfinder' ? 'trail' : h.classKey === 'stillhand' ? 'studio' : h.classKey === 'shadeblade' ? 'city' : 'training' }} />}
                    <View style={{ flex: 1 }}>
                      <T variant="heading" color={h.palette.primary}>{h.name}</T>
                      <T variant="lore" style={{ fontSize: 15, lineHeight: 19 }}>{h.epithet}</T>
                      <T variant="tiny">{h.archetype}</T>
                    </View>
                    <RankCrest rankKey={h.rankKey} size={36} />
                  </Row>
                  <Row gap={space.sm} style={{ marginTop: space.sm, flexWrap: 'wrap' }}>
                    <Pill label={race?.name ?? h.raceKey} color={race?.palette.primary} />
                    <Pill label={getClass(h.classKey)?.name ?? h.classKey} color={getClass(h.classKey)?.color} />
                    <Pill label={getRank(h.rankKey)?.name ?? h.rankKey} color={getRank(h.rankKey)?.color} />
                    {closest === h.key ? <Pill label="Most like you" color={h.palette.primary} icon="sparkle" /> : null}
                  </Row>

                  {expanded ? (
                    <View style={{ marginTop: space.md }}>
                      <T variant="small">{h.lore}</T>
                      <T variant="lore" style={{ marginTop: space.sm }}>“{h.quote}”</T>
                    </View>
                  ) : null}

                  <View style={{ marginTop: space.md, gap: space.sm }}>
                    {h.comparison.map((c) => (
                      <View key={c.key}>
                        <Row style={{ justifyContent: 'space-between' }}>
                          <T variant="tiny" color={colors.textMuted}>{c.name}</T>
                          <T variant="tiny">{c.you === null ? 'not assessed' : Math.round(c.you)} / {c.hero}</T>
                        </Row>
                        <ProgressBar value={c.you ?? 0} marker={c.hero} color={c.you === null ? colors.line : h.palette.primary} height={5} />
                      </View>
                    ))}
                  </View>
                  <Row style={{ justifyContent: 'space-between', marginTop: space.md }}>
                    <T variant="tiny">{h.resemblance !== null ? `Profile resemblance ${h.resemblance}%` : 'Assess three attributes to see how alike you are'}</T>
                    <T variant="tiny">{expanded ? 'Tap to close' : 'Tap for their story'}</T>
                  </Row>
                </Card>
              );
            })}
            <Notice>{notice}</Notice>
          </>
        )}
      </Async>
    </Screen>
  );
}
