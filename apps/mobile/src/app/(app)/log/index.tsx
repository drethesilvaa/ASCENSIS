import { ACTIVITY_TYPES, ADAPTIVE_ACTIVITY_TYPES, type ActivityCategory } from '@ascensis/engine';
import { useTrainingPreferences } from '@/api/training';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useActivities } from '@/api/hooks';
import { activityIcon, Button, Card, Field, Icon, Row, Screen, Section, T } from '@/components/ui';
import { colors, radius, space } from '@/theme';
import { useLiveActivity } from '@/stores/liveActivity';

const GROUPS: { category: ActivityCategory; title: string }[] = [
  { category: 'fitness', title: 'Training' },
  { category: 'sport', title: 'Sports' },
  { category: 'lifestyle', title: 'Rest and fuel' },
];

function Tile({ typeKey, name }: { typeKey: string; name: string }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`Log ${name}`} onPress={() => router.push(`/log/${typeKey}`)} style={({ pressed }) => [styles.tile, pressed ? { backgroundColor: colors.surfaceRaised } : null]}>
      <Icon name={activityIcon(typeKey)} size={24} color={colors.textMuted} />
      <T variant="small" color={colors.text} center numberOfLines={2} style={{ marginTop: space.xs }}>{name}</T>
    </Pressable>
  );
}

/** One tap from anywhere to here, one more to the form. Recently used types come first. */
export default function LogPicker() {
  const liveActivity = useLiveActivity((state) => state.startedAt !== null);
  const recent = useActivities();
  const [query, setQuery] = useState('');
  const needle = query.trim().toLowerCase();
  const matches = (name: string, key: string) => !needle || `${name} ${key}`.toLowerCase().includes(needle);
  const recentKeys = [...new Set((recent.data?.items ?? []).map((a) => a.typeKey))].slice(0, 4);
  const adaptive = useTrainingPreferences().data?.adaptiveAthlete ?? false;
  const adaptiveKeys = ADAPTIVE_ACTIVITY_TYPES.filter((k) => !recentKeys.includes(k));

  return (
    <Screen title="Log an activity" back="close" glow={false}>
      {liveActivity ? (
        <Card accent={colors.gold}>
          <T variant="heading">Activity already in progress</T>
          <T variant="small" color={colors.textMuted} style={{ marginTop: space.xs }}>Finish your current session before starting or logging another activity.</T>
          <Button label="Return to activity" icon="clock" onPress={() => router.push('/start')} style={{ marginTop: space.md }} />
        </Card>
      ) : null}
      {!liveActivity ? (
        <>
      <Card accent={colors.gold} style={{ marginBottom: space.lg, overflow: 'hidden', minHeight: 168 }}>
        <T variant="heading">Start a session</T>
        <T variant="small" color={colors.textMuted} style={{ marginTop: space.xs }}>Track the time live, then add the details when you finish.</T>
        <Button label="Start activity" icon="run" onPress={() => router.push('/start')} style={{ marginTop: space.md }} />
      </Card>
      <Row gap={space.sm} style={{ marginBottom: space.md }}>
        <Button label="Log the week" icon="scroll" variant="secondary" small onPress={() => router.push('/log/week')} style={{ flex: 1 }} />
        <Button label="Brick / multi-sport" icon="bolt" variant="secondary" small onPress={() => router.push('/log/brick')} style={{ flex: 1 }} />
      </Row>
      <Field label="Search activities" value={query} onChangeText={setQuery} placeholder="Run, lifting, sleep…" autoCorrect={false} returnKeyType="search" style={{ marginTop: space.md }} />
      {recentKeys.length > 0 ? (
        <Section title="Recent" style={{ marginTop: 0 }}>
          <View style={styles.grid}>
            {recentKeys.map((key) => {
              const type = ACTIVITY_TYPES.find((t) => t.key === key);
              return type && matches(type.name, type.key) ? <Tile key={key} typeKey={key} name={type.name} /> : null;
            })}
          </View>
        </Section>
      ) : null}
      {adaptive && adaptiveKeys.some((k) => matches(ACTIVITY_TYPES.find((t) => t.key === k)?.name ?? k, k)) ? (
        <Section title="Adaptive sports" style={{ marginTop: recentKeys.length ? undefined : 0 }}>
          <View style={styles.grid}>
            {adaptiveKeys.map((key) => {
              const type = ACTIVITY_TYPES.find((t) => t.key === key);
              return type && matches(type.name, type.key) ? <Tile key={key} typeKey={key} name={type.name} /> : null;
            })}
          </View>
        </Section>
      ) : null}
      {GROUPS.map((g, i) => (
        <Section key={g.category} title={g.title} style={i === 0 && recentKeys.length === 0 ? { marginTop: 0 } : undefined}>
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
