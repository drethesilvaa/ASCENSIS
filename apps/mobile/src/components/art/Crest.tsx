import { APPEARANCE_OPTIONS, bracketForRank, getRank } from '@ascensis/engine';
import { memo } from 'react';
import { Image, type ImageSourcePropType, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { Icon, type IconName } from '@/components/ui/Icon';
import { colors } from '@/theme';

const RANK_ARTWORK: Record<string, ImageSourcePropType> = {
  foothills: require('@/assets/art/ranks/foothills.png'),
  ridges: require('@/assets/art/ranks/ridges.png'),
  heights: require('@/assets/art/ranks/heights.png'),
  summit: require('@/assets/art/ranks/summit.png'),
};

// The current art set contains one illustrated seal for each major bracket.
// Do not stretch one seal across every rank in that bracket: intermediate
// ranks use their own deterministic vector crest until dedicated artwork is
// available.
const ILLUSTRATED_RANKS: Record<string, string> = {
  dormant: 'foothills',
  ridgewalker: 'ridges',
  stormcrest: 'heights',
  skyreach: 'summit',
};

/**
 * Rank crest. The shape grows with the tier: chevrons for every two tiers,
 * a star from Skyreach, and a crown of points at Apex Ascendant.
 */
export const RankCrest = memo(function RankCrest({ rankKey, size = 56, dim }: { rankKey: string; size?: number; dim?: boolean }) {
  const rank = getRank(rankKey);
  const color = dim ? colors.textFaint : (rank?.color ?? colors.textMuted);
  const tier = rank?.tier ?? 1;
  const chevrons = Math.min(4, Math.ceil(tier / 2));
  return (
    <Svg width={size} height={size} viewBox="0 0 64 64" accessibilityLabel={`${rank?.name ?? 'Rank'} crest`}>
      <Path d="M32 5 54 13v17c0 14-9 24-22 29C19 54 10 44 10 30V13L32 5Z" fill={`${color}1F`} stroke={color} strokeWidth={2} strokeLinejoin="round" />
      <Path d="M32 10 49 16.5v13.5c0 11-7 19.5-17 23.5-10-4-17-12.5-17-23.5V16.5L32 10Z" fill="none" stroke={color} strokeWidth={0.8} opacity={0.5} />
      {Array.from({ length: chevrons }, (_, i) => {
        const y = 44 - i * 6.5;
        return <Path key={i} d={`M23 ${y}l9-6 9 6`} stroke={color} strokeWidth={2.2} fill="none" strokeLinecap="round" strokeLinejoin="round" />;
      })}
      {tier >= 8 ? <Path d="M32 15l1.8 3.8 4.2.500-3.1 2.9.800 4.1L32 24.3 28.3 26.3l.800-4.1-3.1-2.9 4.2-.500L32 15Z" fill={color} /> : tier >= 5 ? <Circle cx={32} cy={20} r={2.5} fill={color} /> : null}
      {tier === 10 ? <Path d="M20 8l3 4M32 2v5M44 8l-3 4" stroke={color} strokeWidth={2} strokeLinecap="round" /> : null}
    </Svg>
  );
});

/**
 * The painterly rank artwork is used on hero surfaces and milestone moments.
 * Compact lists keep the lightweight vector crest for clarity and performance.
 */
export const RankBadge = memo(function RankBadge({ rankKey, size = 112, dim }: { rankKey: string; size?: number; dim?: boolean }) {
  const illustratedBracket = ILLUSTRATED_RANKS[rankKey];
  if (!illustratedBracket) return <RankCrest rankKey={rankKey} size={size} dim={dim} />;
  const source = RANK_ARTWORK[illustratedBracket] ?? RANK_ARTWORK[bracketForRank(rankKey)];
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Image
        source={source}
        style={{ width: size, height: size, opacity: dim ? 0.45 : 1 }}
        resizeMode="contain"
        accessibilityLabel={`${getRank(rankKey)?.name ?? 'Rank'} artwork`}
      />
    </View>
  );
});

const SIGIL_ICON: Record<string, IconName> = { spire: 'mountain', flame: 'flame', wave: 'drop', wing: 'leaf', star: 'star', knot: 'link' };

export const sigilIcon = (sigil: string): IconName => SIGIL_ICON[sigil] ?? 'mountain';
export const accentColor = (key: string): string => APPEARANCE_OPTIONS.accentColor.find((c) => c.key === key)?.color ?? colors.gold;

/** Guild emblem: a banner disc carrying the guild's sigil in its colour. */
export function Emblem({ sigil, color, size = 48 }: { sigil: string; color: string; size?: number }) {
  const c = accentColor(color);
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, borderWidth: 1.5, borderColor: c, backgroundColor: `${c}1F`, alignItems: 'center', justifyContent: 'center' }}>
      <Icon name={sigilIcon(sigil)} size={size * 0.5} color={c} />
    </View>
  );
}
