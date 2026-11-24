import { getClass, getRace, getRank } from '@ascensis/engine';
import { router } from 'expo-router';
import { useState } from 'react';
import { Image, View } from 'react-native';
import { useHeroes } from '@/api/hooks';
import { artFor } from '@/components/art/manifest';
import { RankBadge } from '@/components/art/Crest';
import { Portrait } from '@/components/art/Portrait';
import { Async, Card, Field, Icon, Notice, Pill, Row, Screen, T } from '@/components/ui';
import { colors, space } from '@/theme';
import { copy, isReality } from '@/edition';
import { trMaybe } from '@/lib/i18n';

/** Heroes: a scannable index of fictional benchmarks. Each hero opens a focused profile. */
export default function Heroes() {
  const heroes = useHeroes();
  const [query, setQuery] = useState('');

  return (
    <Screen title={copy.heroesTitle} subtitle={copy.heroesSubtitle} back refreshing={heroes.isRefetching} onRefresh={() => void heroes.refetch()}>
      <Field label={copy.heroesSearchLabel} value={query} onChangeText={setQuery} placeholder={trMaybe('Name, archetype or story')} autoCorrect={false} returnKeyType="search" style={{ marginTop: space.md }} />
      <Async query={heroes}>
        {({ heroes: list, closest, notice }) => (
          <>
            {list.filter((h) => {
              const needle = query.trim().toLowerCase();
              return !needle || `${h.name} ${h.epithet} ${h.archetype} ${h.lore}`.toLowerCase().includes(needle);
            }).map((h) => {
              const race = getRace(h.raceKey);
              const heroArt = artFor('hero', h.key);
              return (
                <Card key={h.key} onPress={() => router.push(`/heroes/${h.key}`)} style={{ marginBottom: space.md }} accent={closest === h.key ? h.palette.primary : undefined} label={`Open ${h.name}`}>
                  <Row align="flex-start">
                    {isReality ? null : heroArt ? (
                      <Image source={heroArt} style={{ width: 72, height: 72, borderRadius: 36, backgroundColor: colors.surfaceSunken }} resizeMode="cover" accessibilityLabel={trMaybe(`${h.name} portrait`)} />
                    ) : (
                      <Portrait raceKey={h.raceKey} size={64} round appearance={{ accentColor: 'gilt', hairStyle: h.key.length % 2 ? 'long' : 'tied', hairColor: ['raven', 'auburn', 'frost', 'chestnut', 'umber', 'wheat'][h.name.length % 6], outfit: h.classKey === 'pathfinder' ? 'trail' : h.classKey === 'stillhand' ? 'studio' : h.classKey === 'shadeblade' ? 'city' : 'training' }} />
                    )}
                    <View style={{ flex: 1 }}>
                      <T variant="heading" color={h.palette.primary}>{h.name}</T>
                      <T variant="lore" style={{ fontSize: 15, lineHeight: 19 }}>{h.epithet}</T>
                      <T variant="tiny">{h.archetype}</T>
                    </View>
                    <RankBadge rankKey={h.rankKey} size={46} />
                    <Icon name="chevronRight" size={18} color={colors.textFaint} />
                  </Row>
                  <Row gap={space.sm} style={{ marginTop: space.sm, flexWrap: 'wrap' }}>
                    <Pill label={race?.name ?? h.raceKey} color={race?.palette.primary} />
                    <Pill label={getClass(h.classKey)?.name ?? h.classKey} color={getClass(h.classKey)?.color} />
                    <Pill label={getRank(h.rankKey)?.name ?? h.rankKey} color={getRank(h.rankKey)?.color} />
                    {closest === h.key ? <Pill label="Most like you" color={h.palette.primary} icon="sparkle" /> : null}
                  </Row>
                  <Row style={{ justifyContent: 'space-between', marginTop: space.md }}>
                    <T variant="tiny">{h.resemblance !== null ? `Profile resemblance ${h.resemblance}%` : 'Assess three attributes to compare'}</T>
                    <T variant="tiny">View profile</T>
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
