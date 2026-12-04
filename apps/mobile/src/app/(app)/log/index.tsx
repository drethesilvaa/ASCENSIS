import { ACTIVITY_TYPES, ADAPTIVE_ACTIVITY_TYPES, type ActivityCategory } from '@ascensis/engine';
import { useT } from '@/lib/i18n';
import { useTrainingPreferences } from '@/api/training';
import type { TrackAKey } from '@/locales/track-a';
import { router } from 'expo-router';
import { useState } from 'react';
import { Image, Pressable, StyleSheet, View } from 'react-native';
import { useActivities } from '@/api/hooks';
import { activityIcon, Button, Card, Field, Icon, Row, Screen, Section, T } from '@/components/ui';
import { colors, isDark, radius, space } from '@/theme';
import { sportHeader } from '@/components/art/sportHeaders';
import type { IconName } from '@/components/ui';
import { useLiveActivity } from '@/stores/liveActivity';
import { isTimedType, recentSportKeys } from '@/lib/recentSports';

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

/** The start screen's sport photo with its caption, then the button that opens it. */
function SessionHero({ typeKey, title, body, action, icon }: { typeKey: string; title: string; body: string; action: string; icon: IconName }) {
  const open = () => router.push('/start');
  return (
    <View>
      <Pressable accessibilityRole="button" accessibilityLabel={action} onPress={open} style={({ pressed }) => [styles.hero, pressed ? { opacity: 0.9 } : null]}>
        <Image source={sportHeader(typeKey, isDark ? 'dark' : 'light')} style={styles.heroImage} resizeMode="cover" accessibilityIgnoresInvertColors />
        <View style={styles.heroCaption}>
          <T variant="title" color={colors.text}>{title}</T>
          <T variant="small" color={colors.textMuted}>{body}</T>
        </View>
      </Pressable>
    </View>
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
  const liveType = useLiveActivity((state) => state.typeKey);
  // The photo of the sport the start screen will open on. Meals, sleep and water are not sessions.
  const heroType = recentSportKeys(recent.data?.items ?? [], isTimedType)[0] ?? liveType;
  const adaptiveKeys = ADAPTIVE_ACTIVITY_TYPES.filter((k) => !recentKeys.includes(k));

  return (
    <Screen title={t('a.log.title')} back="close" glow={false}>
      {liveActivity ? (
        <SessionHero typeKey={liveType} title={t('a.log.inProgress')} body={t('a.log.inProgressBody')} action={t('a.log.return')} icon="clock" />
      ) : null}
      {!liveActivity ? (
        <>
      <View style={{ marginBottom: space.lg }}>
        <SessionHero typeKey={heroType} title={t('a.log.startTitle')} body={t('a.log.startBody')} action={t('a.log.start')} icon="run" />
      </View>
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
        <Section title={t('a.log.adaptive')} style={recentKeys.length ? undefined : { marginTop: 0 }}>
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
  hero: { height: 196, borderRadius: 20, overflow: 'hidden', backgroundColor: colors.surface },
  heroImage: { position: 'absolute', top: 0, left: 0, width: '100%', height: '100%' },
  heroCaption: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: space.lg, paddingVertical: space.md, backgroundColor: isDark ? 'rgba(11,13,20,0.72)' : 'rgba(245,243,247,0.86)' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  tile: { width: '31.5%', minHeight: 84, borderRadius: radius.md, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center', padding: space.sm },
});
