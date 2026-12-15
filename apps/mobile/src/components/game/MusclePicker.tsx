import { MAX_CUSTOM_MUSCLES, MAX_CUSTOM_SECONDARY_MUSCLES, MUSCLES, type Muscle } from '@ascensis/engine';
import { View } from 'react-native';
import { BodyFigure, MUSCLE_HEAT } from '@/components/game/BodyFigure';
import { Chip, Row, T } from '@/components/ui';
import { tick } from '@/lib/cycleHaptics';
import { useT } from '@/lib/i18n';
import { cycleMuscle, roleOf, type MusclePick } from '@/lib/musclePick';
import { colors, space } from '@/theme';

/**
 * Pick the muscles a custom exercise works, as the catalogue does: tap a
 * muscle on the front and back figures, or on the names below. One tap makes
 * it a main muscle (a full set each), a second makes it a helper (half a
 * set), a third clears it. Up to four main and eight helping.
 */
export function MusclePicker({ value, onChange }: { value: MusclePick; onChange: (next: MusclePick) => void }) {
  const { t } = useT();
  const toggle = (k: Muscle) => {
    const next = cycleMuscle(value, k);
    if (next === value) return;
    tick();
    onChange(next);
  };
  const fill = (k: Muscle) => {
    const role = roleOf(value, k);
    return role === 'primary' ? colors.gold : role === 'secondary' ? `${colors.gold}66` : MUSCLE_HEAT[0]!;
  };
  const stateLabel = (k: Muscle) => {
    const role = roleOf(value, k);
    const name = t(`a.muscle.${k}`);
    return role === 'primary' ? t('a.sets.musclePrimaryLabel', { name }) : role === 'secondary' ? t('a.sets.muscleSecondaryLabel', { name }) : name;
  };
  return (
    <View>
      <T variant="label" style={{ marginBottom: space.xs }}>{t('a.sets.muscles')}</T>
      <T variant="tiny" style={{ marginBottom: space.sm }}>{t('a.sets.musclesHint2', { main: String(MAX_CUSTOM_MUSCLES), help: String(MAX_CUSTOM_SECONDARY_MUSCLES) })}</T>
      <Row style={{ justifyContent: 'center', gap: space.xl }}>
        <BodyFigure side="front" width={96} fill={fill} onPressMuscle={toggle} />
        <BodyFigure side="back" width={96} fill={fill} onPressMuscle={toggle} />
      </Row>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginTop: space.md }}>
        {MUSCLES.map((k) => {
          const role = roleOf(value, k);
          return (
            <Chip
              key={k}
              label={t(`a.muscle.${k}`)}
              accessibilityLabel={stateLabel(k)}
              selected={role !== null}
              color={role === 'secondary' ? colors.textMuted : colors.gold}
              haptic={false}
              onPress={() => toggle(k)}
            />
          );
        })}
      </View>
      <T variant="tiny" style={{ marginTop: space.sm }} color={value.primary.length >= MAX_CUSTOM_MUSCLES ? colors.gold : colors.textMuted}>
        {t('a.sets.musclesPicked2', { main: String(value.primary.length), mainMax: String(MAX_CUSTOM_MUSCLES), help: String(value.secondary.length), helpMax: String(MAX_CUSTOM_SECONDARY_MUSCLES) })}
      </T>
    </View>
  );
}
