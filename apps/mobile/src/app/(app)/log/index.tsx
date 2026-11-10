import { ACTIVITY_TYPES, type ActivityCategory } from '@ascensis/engine';
import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';
import { useActivities } from '@/api/hooks';
import { activityIcon, Icon, Screen, Section, T } from '@/components/ui';
import { colors, radius, space } from '@/theme';

const GROUPS: { category: ActivityCategory; title: string }[] = [
  { category: 'fitness', title: 'Training' },
  { category: 'sport', title: 'Sports' },
  { category: 'lifestyle', title: 'Rest and fuel' },
];

function Tile({ typeKey, name }: { typeKey: string; name: string }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`Log ${name}`} onPress={() => router.push(`/log/${typeKey}`)} style={({ pressed }) => [styles.tile, pressed ? { backgroundColor: colors.surfaceRaised } : null]}>
      <Icon name={activityIcon(typeKey)} size={24} color={colors.gold} />
      <T variant="small" color={colors.text} center numberOfLines={2} style={{ marginTop: space.xs }}>{name}</T>
    </Pressable>
  );
}

/** One tap from anywhere to here, one more to the form. Recently used types come first. */
export default function LogPicker() {
  const recent = useActivities();
  const recentKeys = [...new Set((recent.data?.items ?? []).map((a) => a.typeKey))].slice(0, 4);

  return (
    <Screen title="Log an activity" back="close" glow={false}>
      {recentKeys.length > 0 ? (
        <Section title="Recent" style={{ marginTop: 0 }}>
          <View style={styles.grid}>
            {recentKeys.map((key) => {
              const type = ACTIVITY_TYPES.find((t) => t.key === key);
              return type ? <Tile key={key} typeKey={key} name={type.name} /> : null;
            })}
          </View>
        </Section>
      ) : null}
      {GROUPS.map((g, i) => (
        <Section key={g.category} title={g.title} style={i === 0 && recentKeys.length === 0 ? { marginTop: 0 } : undefined}>
          <View style={styles.grid}>
            {ACTIVITY_TYPES.filter((t) => t.category === g.category).map((t) => <Tile key={t.key} typeKey={t.key} name={t.name} />)}
          </View>
        </Section>
      ))}
    </Screen>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  tile: { width: '31.5%', minHeight: 84, borderRadius: radius.md, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.line, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center', padding: space.sm },
});
