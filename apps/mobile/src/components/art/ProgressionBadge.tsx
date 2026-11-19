import { Image, type ImageSourcePropType, View } from 'react-native';

type BadgeKind = 'profile' | 'class';

/**
 * A badge image and the square around its visible artwork, as fractions of the
 * image: [left, top, side]. The source PNGs carry very different amounts of
 * transparent padding, so cropping to the art makes every badge fill its size.
 */
type BadgeArt = { source: ImageSourcePropType; crop: readonly [number, number, number] };

const PROFILE_BADGES: Record<string, BadgeArt> = {
  human: { source: require('../../../assets/badges/everyday-athlete.png'), crop: [0.209, 0.21, 0.579] },
  wakened: { source: require('../../../assets/badges/trained-athlete.png'), crop: [0.16, 0.159, 0.678] },
  stoneblood: { source: require('../../../assets/badges/strength-athlete.png'), crop: [0.111, 0.111, 0.776] },
  galeborn: { source: require('../../../assets/badges/endurance-athlete.png'), crop: [0, 0, 1] },
  tidewoven: { source: require('../../../assets/badges/mobility-athlete.png'), crop: [0.053, 0.108, 0.892] },
  emberheart: { source: require('../../../assets/badges/power-athlete.png'), crop: [0.188, 0.162, 0.627] },
  duskstrider: { source: require('../../../assets/badges/agility-athlete.png'), crop: [0, 0, 1] },
  solari: { source: require('../../../assets/badges/complete-athlete.png'), crop: [0, 0, 1] },
  nocturne: { source: require('../../../assets/badges/specialist.png'), crop: [0.06, 0.063, 0.866] },
};

const CLASS_BADGES: Record<string, BadgeArt> = {
  vanguard: { source: require('../../../assets/badges/powerhouse.png'), crop: [0.179, 0.298, 0.501] },
  bulwark: { source: require('../../../assets/badges/workhorse.png'), crop: [0.121, 0.123, 0.764] },
  shadeblade: { source: require('../../../assets/badges/speedster.png'), crop: [0.047, 0.077, 0.844] },
  pathfinder: { source: require('../../../assets/badges/distance-specialist.png'), crop: [0, 0, 1] },
  lumenweaver: { source: require('../../../assets/badges/habit-builder.png'), crop: [0, 0, 1] },
  stillhand: { source: require('../../../assets/badges/mover.png'), crop: [0.105, 0.108, 0.787] },
};

export function ProgressionBadge({ kind, badgeKey, size, label }: { kind: BadgeKind; badgeKey: string; size: number; label: string }) {
  const art = (kind === 'profile' ? PROFILE_BADGES : CLASS_BADGES)[badgeKey];
  if (!art) return null;
  const [left, top, side] = art.crop;
  const full = size / side;
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={`${label} badge`} style={{ width: size, height: size, overflow: 'hidden' }}>
      <Image source={art.source} style={{ position: 'absolute', width: full, height: full, left: -left * full, top: -top * full }} />
    </View>
  );
}
