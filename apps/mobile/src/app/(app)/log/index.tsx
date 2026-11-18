import { ACTIVITY_TYPES, ADAPTIVE_ACTIVITY_TYPES, type ActivityCategory } from '@ascensis/engine';
import { useT } from '@/lib/i18n';
import { useTrainingPreferences } from '@/api/training';
import type { TrackAKey } from '@/locales/track-a';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useActivities } from '@/api/hooks';
import { activityIcon, Button, Card, Field, Icon, Row, Screen, Section, T } from '@/components/ui';
import { colors, radius, space } from '@/theme';
import { useLiveActivity } from '@/stores/liveActivity';

const GROUPS: { category: ActivityCategory; title: TrackAKey }[] = [
  { category: 'fitness', title: 'a.log.group.fitness' },
  { category: 'sport', title: 'a.log.group.sport' },
  { category: 'lifestyle', title: 'a.log.group.lifestyle' },
];

function Tile({ typeKey, name }: { typeKey: string; name: string }) {
  const { t } = useT();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={t('a.log.tile', { name })} onPress={() => router.push(`/log/${typeKey}`)} style={({ pressed }) => [styles.tile, pressed ? { backgroundColor: colors.surfaceRaised } : null]}>
      <Icon name={activityIcon(typeKey)} size={24} color={colors.textMuted} />
      <T variant="small" color={colors.text} center numberOfLines={2} style={{ marginTop: space.xs }}>{name}</T>
    </Pressable>
  );
}

/** One tap from anywhere to here, one more to the form. Recently used types come first. */
export default function LogPicker() {
  const { t } = useT();
  const liveActivity = useLiveActivity((state) => state.startedAt !== null);
  const recent = useActivities();
  const [query, setQuery] = useState('');
  const needle = query.trim().toLowerCase();
  const matches = (name: string, key: string) => !needle || `${name} ${key}`.toLowerCase().includes(needle);
  const recentKeys = [...new Set((recent.data?.items ?? []).map((a) => a.typeKey))].slice(0, 4);
  const adaptive = useTrainingPreferences().data?.adaptiveAthlete ?? false;
  const adaptiveKeys = ADAPTIVE_ACTIVITY_TYPES.filter((k) => !recentKeys.includes(k));

  return (
    <Screen title={t('a.log.title')} back="close" glow={false}>
      {liveActivity ? (
        <Card accent={colors.gold}>
          <T variant="heading">{t('a.log.inProgress')}</T>
          <T variant="small" color={colors.textMuted} style={{ marginTop: space.xs }}>{t('a.log.inProgressBody')}</T>
          <Button label={t('a.log.return')} icon="clock" onPress={() => router.push('/start')} style={{ marginTop: space.md }} />
        </Card>
      ) : null}
      {!liveActivity ? (
        <>
      <Card accent={colors.gold} style={{ marginBottom: space.lg, overflow: 'hidden', minHeight: 168 }}>
        <T variant="heading">{t('a.log.startTitle')}</T>
        <T variant="small" color={colors.textMuted} style={{ marginTop: space.xs }}>{t('a.log.startBody')}</T>
        <Button label={t('a.log.start')} icon="run" onPress={() => router.push('/start')} style={{ marginTop: space.md }} />
      </Card>
      <Row gap={space.sm} style={{ marginBottom: space.md }}>
        <Button label={t('a.log.week')} icon="scroll" variant="secondary" small onPress={() => router.push('/log/week')} style={{ flex: 1 }} />
        <Button label={t('a.log.brick')} icon="bolt" variant="secondary" small onPress={() => router.push('/log/brick')} style={{ flex: 1 }} />
      </Row>
      <Field label={t('a.log.search')} value={query} onChangeText={setQuery} placeholder={t('a.log.searchPlaceholder')} autoCorrect={false} returnKeyType="search" style={{ marginTop: space.md }} />
      {recentKeys.length > 0 ? (
        <Section title={t('a.log.recent')} style={{ marginTop: 0 }}>
          <View style={styles.grid}>
            {recentKeys.map((key) => {
              const type = ACTIVITY_TYPES.find((t) => t.key === key);
              return type && matches(type.name, type.key) ? <Tile key={key} typeKey={key} name={type.name} /> : null;
            })}
          </View>
        </Section>
      ) : null}
      {adaptive && adaptiveKeys.some((k) => matches(ACTIVITY_TYPES.find((t) => t.key === k)?.name ?? k, k)) ? (
        <Section title={t('a.log.adaptive')} style={{ marginTop: recentKeys.length ? undefined : 0 }}>
          <View style={styles.grid}>
            {adaptiveKeys.map((key) => {
              const type = ACTIVITY_TYPES.find((t) => t.key === key);
              return type && matches(type.name, type.key) ? <Tile key={key} typeKey={key} name={type.name} /> : null;
            })}
          </View>
        </Section>
      ) : null}
      {GROUPS.map((g, i) => (
        <Section key={g.category} title={t(g.title)} style={i === 0 && recentKeys.length === 0 ? { marginTop: 0 } : undefined}>
          <View style={styles.grid}>
            {ACTIVITY_TYPES.filter((t) => t.category === g.category && matches(t.name, t.key)).map((t) => <Tile key={t.key} typeKey={t.key} name={t.name} />)}
          </View>
        </Section>
      ))}
        </>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  tile: { width: '31.5%', minHeight: 84, borderRadius: radius.md, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center', padding: space.sm },
});
