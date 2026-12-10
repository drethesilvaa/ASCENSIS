import { CYCLE_MOODS, type CycleMood } from '@ascensis/engine';
import { Image, Pressable, View } from 'react-native';
import { T } from '@/components/ui';
import { tick } from '@/lib/cycleHaptics';
import { useT } from '@/lib/i18n';
import { colors, radius, space } from '@/theme';
import { cyclePalette as P } from './Blossom';

/** The mascot's face for each mood (assets/stickers/moods, 192px). */
export const MOOD_STICKERS: Record<CycleMood, number> = {
  happy: require('../../../assets/stickers/moods/happy.webp'),
  calm: require('../../../assets/stickers/moods/calm.webp'),
  tired: require('../../../assets/stickers/moods/tired.webp'),
  low: require('../../../assets/stickers/moods/low.webp'),
  irritable: require('../../../assets/stickers/moods/irritable.webp'),
  anxious: require('../../../assets/stickers/moods/anxious.webp'),
};

/** "How are you feeling?": the mascot's moods, one tap to pick and the same tap to clear. */
export function MoodPicker({ value, onChange }: { value: CycleMood | null; onChange: (mood: CycleMood | null) => void }) {
  const { t } = useT();
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.xs }}>
      {CYCLE_MOODS.map((mood) => {
        const selected = value === mood;
        return (
          <Pressable
            key={mood}
            accessibilityRole="button"
            accessibilityState={{ selected }}
            accessibilityLabel={t(`c.mood.${mood}`)}
            onPress={() => { tick(); onChange(selected ? null : mood); }}
            style={{
              width: 76,
              alignItems: 'center',
              paddingVertical: space.xs,
              borderRadius: radius.md,
              borderWidth: 1.5,
              borderColor: selected ? P.rose : colors.line,
              backgroundColor: selected ? `${P.rose}22` : 'transparent',
            }}
          >
            <Image source={MOOD_STICKERS[mood]} style={{ width: 48, height: 48 }} resizeMode="contain" fadeDuration={0} accessibilityIgnoresInvertColors />
            <T variant="tiny" color={selected ? P.rose : colors.textMuted} center>{t(`c.mood.${mood}`)}</T>
          </Pressable>
        );
      })}
    </View>
  );
}
