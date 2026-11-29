import { getClass } from '@ascensis/engine';
import { Image, type ImageSourcePropType, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { trMaybe } from '@/lib/i18n';

type BadgeKind = 'profile' | 'class';

/**
 * Painted badges. Every PNG is square with the art centred and the same small
 * margin (see tools/clean-badges.py), so each one is drawn at full size.
 */
type BadgeArt = { source: ImageSourcePropType };

const PROFILE_BADGES: Record<string, BadgeArt> = {
  human: { source: require('../../../assets/badges/everyday-athlete.webp') },
  wakened: { source: require('../../../assets/badges/trained-athlete.webp') },
  stoneblood: { source: require('../../../assets/badges/strength-athlete.webp') },
  galeborn: { source: require('../../../assets/badges/endurance-athlete.webp') },
  tidewoven: { source: require('../../../assets/badges/mobility-athlete.webp') },
  emberheart: { source: require('../../../assets/badges/power-athlete.webp') },
  duskstrider: { source: require('../../../assets/badges/agility-athlete.webp') },
  solari: { source: require('../../../assets/badges/complete-athlete.webp') },
  nocturne: { source: require('../../../assets/badges/specialist.webp') },
};

const CLASS_BADGES: Record<string, BadgeArt> = {
  vanguard: { source: require('../../../assets/badges/powerhouse.webp') },
  bulwark: { source: require('../../../assets/badges/workhorse.webp') },
  shadeblade: { source: require('../../../assets/badges/speedster.webp') },
  pathfinder: { source: require('../../../assets/badges/distance-specialist.webp') },
  lumenweaver: { source: require('../../../assets/badges/habit-builder.webp') },
  stillhand: { source: require('../../../assets/badges/mover.webp') },
  seer: { source: require('../../../assets/badges/strategist.webp') },
};

/** The Mind badge (Focus and games). */
export const MIND_BADGE: ImageSourcePropType = require('../../../assets/badges/mind.webp');

export function ProgressionBadge({ kind, badgeKey, size, label }: { kind: BadgeKind; badgeKey: string; size: number; label: string }) {
  const art = (kind === 'profile' ? PROFILE_BADGES : CLASS_BADGES)[badgeKey];
  if (!art) return kind === 'class' && getClass(badgeKey) ? <DrawnClassBadge classKey={badgeKey} size={size} label={label} /> : null;
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={trMaybe(`${label} badge`)} style={{ width: size, height: size }}>
      <Image source={art.source} style={{ width: size, height: size }} />
    </View>
  );
}

/** Emblems for classes whose painted badge has not been made yet. */
const EMBLEMS: Record<string, string> = {
  // An open eye: the mind class.
  seer: 'M5 12S7.8 7 12 7s7 5 7 5-2.8 5-7 5-7-5-7-5ZM12 14.2a2.2 2.2 0 1 0 0-4.4 2.2 2.2 0 0 0 0 4.4Z',
};

/** A vector medallion in the class colour, used until the class has painted art. */
function DrawnClassBadge({ classKey, size, label }: { classKey: string; size: number; label: string }) {
  const color = getClass(classKey)?.color ?? '#888888';
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={trMaybe(`${label} badge`)} style={{ width: size, height: size }}>
      <Svg width={size} height={size} viewBox="0 0 24 24">
        <Circle cx={12} cy={12} r={11.2} fill={color} />
        <Circle cx={12} cy={12} r={9.4} fill="none" stroke="#FFFFFF" strokeOpacity={0.55} strokeWidth={0.6} />
        <Path d={EMBLEMS[classKey] ?? 'M12 6.5l1.7 3.6 3.9.5-2.9 2.7.8 3.9L12 15.3l-3.5 1.9.8-3.9-2.9-2.7 3.9-.5L12 6.5Z'} fill="none" stroke="#FFFFFF" strokeWidth={1.3} strokeLinecap="round" strokeLinejoin="round" />
      </Svg>
    </View>
  );
}
