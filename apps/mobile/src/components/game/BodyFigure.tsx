import type { Muscle } from '@ascensis/engine';
import Svg, { Ellipse, G, Path } from 'react-native-svg';
import { colors, isDark } from '@/theme';
import { trMaybe } from '@/lib/i18n';

/**
 * A front and a back figure with one shape per muscle, drawn on a 100×200
 * grid. Used by the body map (coloured by training) and by the custom
 * exercise muscle picker (tap a muscle to choose it).
 */
type Shape = { muscle: Muscle; d: string };

/** Mirror a path drawn on the left half (x < 50) onto the right half. */
const mirror = (d: string) => d.replace(/(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/g, (_, x: string, y: string) => `${100 - Number(x)},${y}`);
const pair = (muscle: Muscle, d: string): Shape[] => [{ muscle, d }, { muscle, d: mirror(d) }];

const SHOULDER = 'M36,34 Q27,33 23,42 L25,53 L34,48 Z';
const UPPER_ARM = 'M24,55 L34,51 L33,75 L24,76 Z';
const FOREARM = 'M23,78 L33,77 L30,101 L22,101 Z';

const FRONT: Shape[] = [
  ...pair('shoulders', SHOULDER),
  ...pair('chest', 'M37,35 L49,36 L49,54 Q42,57 35,52 L34,45 Z'),
  ...pair('biceps', UPPER_ARM),
  ...pair('forearms', FOREARM),
  { muscle: 'abs', d: 'M37,57 Q50,61 63,57 L61,92 Q50,96 39,92 Z' },
  ...pair('quads', 'M37,104 L49,105 L47,148 L38,148 Q35,126 37,104 Z'),
  ...pair('calves', 'M38,154 L47,154 L46,186 L40,186 Q37,170 38,154 Z'),
];

const BACK: Shape[] = [
  { muscle: 'upper_back', d: 'M37,34 L63,34 L66,48 L60,76 Q50,80 40,76 L34,48 Z' },
  ...pair('shoulders', SHOULDER),
  ...pair('triceps', UPPER_ARM),
  ...pair('forearms', FOREARM),
  { muscle: 'lower_back', d: 'M40,79 Q50,83 60,79 L61,94 Q50,97 39,94 Z' },
  { muscle: 'glutes', d: 'M37,97 Q50,100 63,97 L64,114 Q57,121 50,115 Q43,121 36,114 Z' },
  ...pair('hamstrings', 'M37,118 L49,119 L47,150 L38,150 Q35,134 37,118 Z'),
  ...pair('calves', 'M38,153 Q35,166 39,177 L46,177 L47,153 Z'),
];

export const FIGURE_MUSCLES: Record<'front' | 'back', readonly Muscle[]> = {
  front: [...new Set(FRONT.map((s) => s.muscle))],
  back: [...new Set(BACK.map((s) => s.muscle))],
};

/**
 * Untrained, then four clearly separate steps. Opaque colours that change in
 * lightness (darker on the light theme, brighter on the dark one), so
 * neighbouring steps never look alike.
 */
export const MUSCLE_HEAT = isDark
  ? [colors.line, '#5C4527', '#8F6533', '#C98F45', '#F4C46E']
  : [colors.surfaceSunken, '#EBCB9C', '#D49A55', '#A8692E', '#6E3F14'];

/** Heat step (0–4) for a muscle's sets, against the most-trained muscle. */
export const heatLevel = (sets: number, max: number) => (sets <= 0 || max <= 0 ? 0 : Math.min(4, Math.max(1, Math.ceil((sets / max) * 4))));

export function BodyFigure({
  side,
  fill,
  onPressMuscle,
  width = 88,
}: {
  side: 'front' | 'back';
  fill: (muscle: Muscle) => string;
  onPressMuscle?: (muscle: Muscle) => void;
  width?: number;
}) {
  const shapes = side === 'front' ? FRONT : BACK;
  const neutral = isDark ? colors.surfaceSunken : colors.line;
  return (
    <Svg width={width} height={width * 2} viewBox="0 0 100 200" accessibilityLabel={trMaybe(`${side} of body`)}>
      {/* Head, neck, hands, hips, knees and feet stay neutral. */}
      <Ellipse cx={50} cy={16} rx={10} ry={12} fill={neutral} />
      <Path d="M45,27 L55,27 L56,34 L44,34 Z" fill={neutral} />
      <Ellipse cx={26} cy={106} rx={4} ry={5} fill={neutral} />
      <Ellipse cx={74} cy={106} rx={4} ry={5} fill={neutral} />
      {side === 'front' ? <Path d="M39,94 Q50,98 61,94 L63,103 L37,103 Z" fill={neutral} /> : null}
      <Ellipse cx={43} cy={151} rx={4.5} ry={3} fill={neutral} />
      <Ellipse cx={57} cy={151} rx={4.5} ry={3} fill={neutral} />
      <Path d="M39,188 L47,188 L48,195 L37,195 Z" fill={neutral} />
      <Path d="M61,188 L53,188 L52,195 L63,195 Z" fill={neutral} />
      <G>
        {shapes.map((s, i) => (
          <Path
            key={`${s.muscle}-${i}`}
            d={s.d}
            fill={fill(s.muscle)}
            stroke={colors.surface}
            strokeWidth={0.8}
            onPress={onPressMuscle ? () => onPressMuscle(s.muscle) : undefined}
          />
        ))}
      </G>
    </Svg>
  );
}
