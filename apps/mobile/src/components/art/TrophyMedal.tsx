import { Image, View } from 'react-native';
import Svg, { Defs, LinearGradient, Path, Stop } from 'react-native-svg';
import { hasIcon, Icon } from '@/components/ui';
import { colors } from '@/theme';
import { ACHIEVEMENT_ART } from './achievementArt';
import { CHALLENGE_ART } from './challengeArt';
import { practiceArt } from './practiceArt';
import { trMaybe } from '@/lib/i18n';

type Shape = 'scallop' | 'hexagon' | 'burst' | 'octagon' | 'sun';
type Palette = { top: string; bottom: string; rim: string; ink: string };

/**
 * Each family of achievement has its own silhouette and colour, so a shelf of
 * medals reads at a glance: what kind of thing was done, not just that
 * something was. The colours are artwork and stay the same in both themes.
 */
const STYLES: Record<string, { shape: Shape; palette: Palette }> = {
  journey: { shape: 'scallop', palette: { top: '#7A2E22', bottom: '#4A1A14', rim: '#E07A4E', ink: '#F4B184' } },
  craft: { shape: 'hexagon', palette: { top: '#5EC3C9', bottom: '#2E8F99', rim: '#1F4F57', ink: '#123338' } },
  measure: { shape: 'burst', palette: { top: '#24384A', bottom: '#131F2B', rim: '#5EC3C9', ink: '#8FE0E4' } },
  fellowship: { shape: 'octagon', palette: { top: '#3F6B4F', bottom: '#223D2C', rim: '#A9D18E', ink: '#D5EDC2' } },
  legacy: { shape: 'sun', palette: { top: '#D9A35B', bottom: '#94622C', rim: '#5A3A17', ink: '#3A2410' } },
  mind: { shape: 'burst', palette: { top: '#2C3E52', bottom: '#151E29', rim: '#9CC6E4', ink: '#CFE6F5' } },
};

export function trophyStyle(category: string) {
  return STYLES[category] ?? STYLES.journey!;
}

const C = 50;

function polar(r: number, angle: number): [number, number] {
  return [C + r * Math.cos(angle), C + r * Math.sin(angle)];
}

function polygon(points: number, outer: number, inner: number, rotate = -Math.PI / 2): string {
  const total = inner === outer ? points : points * 2;
  const parts: string[] = [];
  for (let i = 0; i < total; i++) {
    const r = inner === outer || i % 2 === 0 ? outer : inner;
    const [x, y] = polar(r, rotate + (i * 2 * Math.PI) / total);
    parts.push(`${i === 0 ? 'M' : 'L'}${x.toFixed(2)} ${y.toFixed(2)}`);
  }
  return `${parts.join(' ')}Z`;
}

/** A flower edge: `lobes` rounded bumps around a circle. */
function scallop(lobes: number, r: number, bump: number): string {
  const step = (2 * Math.PI) / lobes;
  const start = polar(r, -Math.PI / 2);
  let d = `M${start[0].toFixed(2)} ${start[1].toFixed(2)}`;
  for (let i = 0; i < lobes; i++) {
    const a = -Math.PI / 2 + i * step;
    const [cx, cy] = polar(r + bump, a + step / 2);
    const [x, y] = polar(r, a + step);
    d += ` Q${cx.toFixed(2)} ${cy.toFixed(2)} ${x.toFixed(2)} ${y.toFixed(2)}`;
  }
  return `${d}Z`;
}

function outline(shape: Shape, inset: number): string {
  switch (shape) {
    case 'scallop': return scallop(12, 40 - inset, 9 - inset * 0.3);
    case 'hexagon': return polygon(6, 46 - inset, 46 - inset);
    case 'burst': return polygon(12, 48 - inset, 39 - inset);
    case 'octagon': return polygon(8, 46 - inset, 46 - inset, -Math.PI / 2 + Math.PI / 8);
    case 'sun': return polygon(16, 48 - inset, 41 - inset);
  }
}

/**
 * A medal in the trophy room. Locked ones show what is still ahead: painted
 * art faded, vector medals as a silhouette in the surface colour, both locked.
 */
export function TrophyMedal({ kind, category, icon, size, locked = false, label, artKey }: {
  kind: 'achievement' | 'challenge';
  category: string;
  icon: string;
  size: number;
  locked?: boolean;
  label: string;
  /** The achievement key: when it has painted art, the medal shows that instead of the vector shape. Challenges find theirs by `category`. */
  artKey?: string;
}) {
  const layers = kind === 'achievement' ? practiceArt(artKey) : undefined;
  if (layers) {
    return (
      <View accessible accessibilityRole="image" accessibilityLabel={trMaybe(locked ? `${label}, locked` : label)} style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
        <Image source={layers.rim} style={{ position: 'absolute', width: size, height: size, opacity: locked ? 0.4 : 1 }} accessibilityIgnoresInvertColors />
        <Image source={layers.emblem} style={{ width: size * 0.64, height: size * 0.64, opacity: locked ? 0.4 : 1 }} resizeMode="contain" accessibilityIgnoresInvertColors />
        {layers.mark === 'hours' ? (
          <View style={{ position: 'absolute', left: 0, top: 0, width: size * 0.3, height: size * 0.3, borderRadius: size * 0.15, backgroundColor: colors.surfaceRaised, borderWidth: Math.max(1, size * 0.02), borderColor: colors.gold, alignItems: 'center', justifyContent: 'center', opacity: locked ? 0.5 : 1 }}>
            <Icon name="clock" size={size * 0.17} color={colors.gold} />
          </View>
        ) : null}
        {locked ? (
          <View style={{ position: 'absolute', right: 0, bottom: 0, width: size * 0.32, height: size * 0.32, borderRadius: size * 0.16, backgroundColor: colors.surfaceRaised, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="lock" size={size * 0.17} color={colors.textMuted} />
          </View>
        ) : null}
      </View>
    );
  }
  const art = kind === 'challenge' ? (CHALLENGE_ART[category] ?? CHALLENGE_ART.challenge) : artKey ? ACHIEVEMENT_ART[artKey] : undefined;
  if (art) {
    return (
      <View accessible accessibilityRole="image" accessibilityLabel={trMaybe(locked ? `${label}, locked` : label)} style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
        {/* Locked: the art stays visible but faded, with a small lock in the corner, like the locked badges. */}
        <Image source={art} style={{ position: 'absolute', width: size, height: size, opacity: locked ? 0.4 : 1 }} accessibilityIgnoresInvertColors />
        {locked ? (
          <View style={{ position: 'absolute', right: 0, bottom: 0, width: size * 0.32, height: size * 0.32, borderRadius: size * 0.16, backgroundColor: colors.surfaceRaised, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="lock" size={size * 0.17} color={colors.textMuted} />
          </View>
        ) : null}
      </View>
    );
  }
  const { shape, palette } = trophyStyle(category);
  const id = `g-${shape}-${category}-${locked ? 'l' : 'u'}`;
  const top = locked ? colors.surfaceRaised : palette.top;
  const bottom = locked ? colors.surfaceSunken : palette.bottom;
  const rim = locked ? colors.lineStrong : palette.rim;
  const ink = locked ? colors.textFaint : palette.ink;
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={trMaybe(locked ? `${label}, locked` : label)} style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size} viewBox="0 0 100 100" style={{ position: 'absolute' }}>
        <Defs>
          <LinearGradient id={id} x1="0" y1="0" x2="0.4" y2="1">
            <Stop offset="0" stopColor={top} />
            <Stop offset="1" stopColor={bottom} />
          </LinearGradient>
        </Defs>
        <Path d={outline(shape, 0)} fill={`url(#${id})`} stroke={rim} strokeWidth={3} strokeLinejoin="round" />
        <Path d={outline(shape, 7)} fill="none" stroke={ink} strokeOpacity={0.35} strokeWidth={1.5} strokeLinejoin="round" />
        {/* A soft highlight across the upper face. */}
        {!locked ? <Path d="M24 34 Q50 14 76 34" fill="none" stroke="#FFFFFF" strokeOpacity={0.18} strokeWidth={4} strokeLinecap="round" /> : null}
      </Svg>
      <Icon name={locked ? 'lock' : hasIcon(icon) ? icon : 'trophy'} size={size * 0.36} color={ink} strokeWidth={size > 80 ? 1.8 : 2} />
    </View>
  );
}
