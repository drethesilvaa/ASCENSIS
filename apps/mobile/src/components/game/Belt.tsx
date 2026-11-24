import { getDiscipline, gradeLabel, ladderStep, maxStripesFor } from '@ascensis/engine';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { ClipPath, Defs, G, Rect } from 'react-native-svg';
import { colors } from '@/theme';
import { trMaybe } from '@/lib/i18n';

/**
 * A belt as it is worn: the colour, the bar near the end and the stripes or
 * degrees taped on it. Youth belts show their white or black centre band;
 * coral belts their alternating blocks. Drawn from the ladder's colours.
 */
export function Belt({ disciplineKey, stepKey, stripes = 0, width = 220, style }: { disciplineKey: string; stepKey: string; stripes?: number; width?: number; style?: StyleProp<ViewStyle> }) {
  const discipline = getDiscipline(disciplineKey);
  const step = discipline ? ladderStep(discipline, stepKey) : undefined;
  const look = step?.look ?? { base: colors.textFaint, bar: '#141414', mark: '#F2F0EA' };
  const label = discipline && step ? gradeLabel(discipline, stepKey, stripes) : stepKey;
  const h = Math.max(10, Math.round(width * 0.13));
  const r = Math.round(h * 0.18);
  const barX = width * 0.66;
  const barW = width * 0.22;
  const showMarks = (step?.marks ?? 'stripe') !== 'dan';
  const max = discipline && step ? maxStripesFor(discipline, stepKey) : 0;
  const n = showMarks ? Math.max(0, Math.min(max, stripes)) : 0;
  const markW = Math.max(2, barW / 14);
  const gap = (barW - n * markW) / (n + 1);
  const blocks = look.blocks ? Math.round(width / (h * 1.4)) : 0;
  const light = look.base.toUpperCase() === '#F2F0EA';
  const id = `belt-${disciplineKey}-${stepKey}-${width}`;

  return (
    <View accessible accessibilityRole="image" accessibilityLabel={trMaybe(label)} style={style}>
      <Svg width={width} height={h}>
        <Defs>
          <ClipPath id={id}>
            <Rect x={0} y={0} width={width} height={h} rx={r} />
          </ClipPath>
        </Defs>
        <G clipPath={`url(#${id})`}>
          <Rect x={0} y={0} width={width} height={h} fill={look.base} />
          {look.blocks
            ? Array.from({ length: blocks }, (_, i) => (i % 2 === 1 ? <Rect key={i} x={(i * width) / blocks} y={0} width={width / blocks} height={h} fill={look.blocks} /> : null))
            : null}
          {look.centre ? <Rect x={0} y={h / 3} width={width} height={h / 3} fill={look.centre} /> : null}
          {look.bar !== look.base || n > 0 ? <Rect x={barX} y={0} width={barW} height={h} fill={look.bar} /> : null}
          {Array.from({ length: n }, (_, i) => (
            <Rect key={`m${i}`} x={barX + gap + i * (markW + gap)} y={0} width={markW} height={h} fill={look.mark} />
          ))}
        </G>
        {/* A light belt needs an edge to show on a light surface. */}
        {light ? <Rect x={0.5} y={0.5} width={width - 1} height={h - 1} rx={r} fill="none" stroke={colors.lineStrong} strokeWidth={1} /> : null}
      </Svg>
    </View>
  );
}
