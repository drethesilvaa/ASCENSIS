import { MAX_CUSTOM_MUSCLES, MUSCLES, type Muscle } from '@ascensis/engine';
import { View } from 'react-native';
import { BodyFigure, MUSCLE_HEAT } from '@/components/game/BodyFigure';
import { Chip, Row, T } from '@/components/ui';
import { useT } from '@/lib/i18n';
import { colors, space } from '@/theme';

/**
 * Pick the muscles a custom exercise works: tap them on the front and back
 * figures, or on the names below. Tapping again removes one. Up to four.
 */
export function MusclePicker({ value, onChange }: { value: Muscle[]; onChange: (next: Muscle[]) => void }) {
  const { t } = useT();
  const full = value.length >= MAX_CUSTOM_MUSCLES;
  const toggle = (k: Muscle) => {
    if (value.includes(k)) onChange(value.filter((m) => m !== k));
    else if (!full) onChange([...value, k]);
  };
  const fill = (k: Muscle) => (value.includes(k) ? colors.gold : MUSCLE_HEAT[0]!);
  return (
    <View>
      <T variant="label" style={{ marginBottom: space.xs }}>{t('a.sets.muscles')}</T>
      <T variant="tiny" style={{ marginBottom: space.sm }}>{t('a.sets.musclesHint', { max: String(MAX_CUSTOM_MUSCLES) })}</T>
      <Row style={{ justifyContent: 'center', gap: space.xl }}>
        <BodyFigure side="front" width={96} fill={fill} onPressMuscle={toggle} />
        <BodyFigure side="back" width={96} fill={fill} onPressMuscle={toggle} />
      </Row>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginTop: space.md }}>
        {MUSCLES.map((k) => (
          <Chip key={k} label={t(`a.muscle.${k}`)} selected={value.includes(k)} onPress={full && !value.includes(k) ? undefined : () => toggle(k)} />
        ))}
      </View>
      <T variant="tiny" style={{ marginTop: space.sm }} color={full ? colors.gold : colors.textMuted}>
        {t('a.sets.musclesPicked', { count: String(value.length), max: String(MAX_CUSTOM_MUSCLES) })}
      </T>
    </View>
  );
}
