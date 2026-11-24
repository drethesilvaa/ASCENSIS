import { Image, View } from 'react-native';
import Svg, { Defs, G, LinearGradient, Path, Stop } from 'react-native-svg';
import { hasIcon, Icon, type IconName } from '@/components/ui';
import { colors } from '@/theme';
import { ACHIEVEMENT_ART } from './achievementArt';
import { trMaybe } from '@/lib/i18n';

type Shape = 'scallop' | 'hexagon' | 'burst' | 'octagon' | 'sun' | 'rosette';
type Palette = { top: string; bottom: string; rim: string; ink: string };

/**
 * Each family of trophy has its own silhouette and colour, so a shelf of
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
  // Completed challenges: one rosette, tinted by what the challenge asked for.
  distance_km: { shape: 'rosette', palette: { top: '#E86A3A', bottom: '#A8401C', rim: '#5C1F0B', ink: '#FFE3D3' } },
  activity_minutes: { shape: 'rosette', palette: { top: '#4C7BD9', bottom: '#2B4E9C', rim: '#152A57', ink: '#DCE7FF' } },
  step_days: { shape: 'rosette', palette: { top: '#9A6AD6', bottom: '#63409A', rim: '#321E52', ink: '#EDE0FF' } },
  challenge: { shape: 'rosette', palette: { top: '#C9534A', bottom: '#8A2E28', rim: '#4A1411', ink: '#FFE0DC' } },
};

/** The emblem for each challenge objective. */
const CHALLENGE_ICONS: Record<string, IconName> = {
  distance_km: 'run',
  activity_minutes: 'clock',
  activity_count: 'flag',
  active_days: 'sun',
  rest_days: 'moon',
  habit_days: 'leaf',
  sleep_regularity: 'moon',
  assessment_completed: 'ruler',
  personal_record: 'trophy',
  step_days: 'footprint',
};

export function trophyStyle(kind: 'achievement' | 'challenge', category: string) {
  return STYLES[category] ?? (kind === 'challenge' ? STYLES.challenge! : STYLES.journey!);
}

export function trophyIcon(kind: 'achievement' | 'challenge', category: string, icon: string): IconName {
  if (kind === 'challenge') return CHALLENGE_ICONS[category] ?? 'flag';
  return hasIcon(icon) ? icon : 'trophy';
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
    case 'rosette': return scallop(18, 42 - inset, 6 - inset * 0.2);
  }
}

/** Two ribbon tails that hang behind a challenge rosette. */
const RIBBONS = 'M30 62 L18 96 L28 90 L34 99 L44 66Z M70 62 L82 96 L72 90 L66 99 L56 66Z';

/**
 * A medal in the trophy room. Locked medals keep their silhouette, drawn in
 * the surface colour with a lock, so friends can see what is still ahead.
 */
export function TrophyMedal({ kind, category, icon, size, locked = false, label, artKey }: {
  kind: 'achievement' | 'challenge';
  category: string;
  icon: string;
  size: number;
  locked?: boolean;
  label: string;
  /** The achievement key: when it has painted art, the medal shows that instead of the vector shape. */
  artKey?: string;
}) {
  const art = kind === 'achievement' && artKey ? ACHIEVEMENT_ART[artKey] : undefined;
  if (art) {
    return (
      <View accessible accessibilityRole="image" accessibilityLabel={trMaybe(locked ? `${label}, locked` : label)} style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
        {/* Locked: the medallion's silhouette in the surface colour, with a lock, like the vector medals. */}
        <Image source={art} style={{ position: 'absolute', width: size, height: size }} tintColor={locked ? colors.surfaceRaised : undefined} accessibilityIgnoresInvertColors />
        {locked ? <Icon name="lock" size={size * 0.36} color={colors.textFaint} strokeWidth={size > 80 ? 1.8 : 2} /> : null}
      </View>
    );
  }
  const { shape, palette } = trophyStyle(kind, category);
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
        {shape === 'rosette' ? <Path d={RIBBONS} fill={rim} opacity={locked ? 0.5 : 1} /> : null}
        {/* A rosette sits a little smaller and higher so its ribbons show beneath. */}
        <G transform={shape === 'rosette' ? 'translate(8 0) scale(0.84)' : undefined}>
          <Path d={outline(shape, 0)} fill={`url(#${id})`} stroke={rim} strokeWidth={3} strokeLinejoin="round" />
          <Path d={outline(shape, 7)} fill="none" stroke={ink} strokeOpacity={0.35} strokeWidth={1.5} strokeLinejoin="round" />
          {/* A soft highlight across the upper face. */}
          {!locked ? <Path d="M24 34 Q50 14 76 34" fill="none" stroke="#FFFFFF" strokeOpacity={0.18} strokeWidth={4} strokeLinecap="round" /> : null}
        </G>
      </Svg>
      <View style={{ marginTop: shape === 'rosette' ? -size * 0.16 : 0 }}>
        <Icon name={locked ? 'lock' : trophyIcon(kind, category, icon)} size={size * 0.36} color={ink} strokeWidth={size > 80 ? 1.8 : 2} />
      </View>
    </View>
  );
}
