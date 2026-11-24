import { APPEARANCE_OPTIONS, type Appearance } from '@ascensis/engine';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Chip, T } from '@/components/ui';
import { colors, space } from '@/theme';
import { trMaybe } from '@/lib/i18n';

const LABELS: Record<keyof Appearance, string> = {
  presentation: 'Presentation',
  build: 'Build',
  skinTone: 'Skin',
  hairStyle: 'Hair',
  hairColor: 'Hair colour',
  eyeColor: 'Eyes',
  outfit: 'Outfit',
  accentColor: 'Accent',
  sigil: 'Sigil',
};

const ORDER: (keyof Appearance)[] = ['presentation', 'build', 'skinTone', 'hairStyle', 'hairColor', 'eyeColor', 'outfit', 'accentColor', 'sigil'];

/** Appearance pickers: colour swatches where the option is a colour, chips otherwise. */
export function AppearanceEditor({ value, onChange }: { value: Appearance; onChange: (next: Appearance) => void }) {
  return (
    <View>
      {ORDER.map((field) => {
        const options = APPEARANCE_OPTIONS[field];
        const swatches = options.every((o) => o.color);
        return (
          <View key={field} style={{ marginBottom: space.lg }}>
            <T variant="label" style={{ marginBottom: space.sm }}>{LABELS[field]}</T>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.sm, paddingRight: space.lg }}>
              {options.map((o) =>
                swatches ? (
                  <Pressable
                    key={o.key}
                    accessibilityRole="button"
                    accessibilityLabel={trMaybe(`${LABELS[field]}: ${o.name}`)}
                    accessibilityState={{ selected: value[field] === o.key }}
                    onPress={() => onChange({ ...value, [field]: o.key })}
                    style={[styles.swatchWrap, value[field] === o.key ? { borderColor: colors.gold } : null]}>
                    <View style={[styles.swatch, { backgroundColor: o.color }]} />
                  </Pressable>
                ) : (
                  <Chip key={o.key} label={o.name} selected={value[field] === o.key} onPress={() => onChange({ ...value, [field]: o.key })} />
                ),
              )}
            </ScrollView>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  swatchWrap: { width: 44, height: 44, borderRadius: 22, borderWidth: 2, borderColor: 'transparent', alignItems: 'center', justifyContent: 'center' },
  swatch: { width: 32, height: 32, borderRadius: 16, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.lineStrong },
});
