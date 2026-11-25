import { View } from 'react-native';
import Svg, { Circle, G, Line, Path, Polygon, Text as SvgText } from 'react-native-svg';
import { colors } from '@/theme';
import { T } from '@/components/ui';
import { trMaybe } from '@/lib/i18n';

/**
 * Minimal line chart for a value over time. Draws up to two series (e.g.
 * current and peak) on a shared scale. Purely illustrative: exact values are
 * always listed alongside it.
 */
export function LineChart({ series, height = 120, min, max, label }: { series: { values: (number | null)[]; color: string; dashed?: boolean }[]; height?: number; min?: number; max?: number; label?: string }) {
  const all = series.flatMap((s) => s.values).filter((v): v is number => v !== null);
  if (all.length < 2) {
    return (
      <View style={{ height, alignItems: 'center', justifyContent: 'center' }}>
        <T variant="tiny" center>History appears here once there are a few data points.</T>
      </View>
    );
  }
  const lo = min ?? Math.min(...all);
  const hi = max ?? Math.max(...all);
  const span = hi - lo || 1;
  const W = 320;
  const H = height;
  const pad = 8;
  const count = Math.max(...series.map((s) => s.values.length));
  const x = (i: number) => pad + (count <= 1 ? 0 : (i / (count - 1)) * (W - pad * 2));
  const y = (v: number) => H - pad - ((v - lo) / span) * (H - pad * 2);

  return (
    <View accessibilityLabel={trMaybe(label ?? 'Chart')} accessibilityRole="image">
      <Svg width="100%" height={H} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none">
        {[0.25, 0.5, 0.75].map((f) => <Line key={f} x1={pad} x2={W - pad} y1={pad + f * (H - pad * 2)} y2={pad + f * (H - pad * 2)} stroke={colors.line} strokeWidth={1} />)}
        {series.map((s, k) => {
          let d = '';
          let started = false;
          let last: [number, number] | null = null;
          s.values.forEach((v, i) => {
            if (v === null) return;
            d += `${started ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)} `;
            started = true;
            last = [x(i), y(v)];
          });
          const end = last as [number, number] | null;
          return (
            <G key={k}>
              <Path d={d} stroke={s.color} strokeWidth={2} fill="none" strokeLinejoin="round" strokeLinecap="round" strokeDasharray={s.dashed ? '4 4' : undefined} />
              {end && !s.dashed ? <Circle cx={end[0]} cy={end[1]} r={3.5} fill={s.color} /> : null}
            </G>
          );
        })}
      </Svg>
    </View>
  );
}

export interface RadarAxis {
  label: string;
  /** Your score 0–100, or null when not assessed. */
  you: number | null;
  /** The reference score 0–100. */
  reference: number;
}

/**
 * Radar overlay of your profile on a reference one: the filled shape is the
 * reference, the outlined shape and dots are you. Unassessed axes get no dot
 * and a faint label, and your shape joins only the axes that are measured.
 * Exact values are always listed alongside it.
 */
export function RadarChart({ axes, color, size = 260, labels = true, label }: { axes: readonly RadarAxis[]; color: string; size?: number; labels?: boolean; label?: string }) {
  const n = axes.length;
  if (n < 3) return null;
  const pad = labels ? 46 : 4;
  const W = size + pad * 2;
  const c = W / 2;
  const r = size / 2;
  const angle = (i: number) => -Math.PI / 2 + (i / n) * Math.PI * 2;
  const at = (i: number, v: number): [number, number] => [c + Math.cos(angle(i)) * r * (Math.max(0, Math.min(100, v)) / 100), c + Math.sin(angle(i)) * r * (Math.max(0, Math.min(100, v)) / 100)];
  const points = (vals: [number, number][]) => vals.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  const mine = axes.map((a, i) => (a.you === null ? null : at(i, a.you))).filter((p): p is [number, number] => p !== null);
  const summary = label ?? axes.map((a) => `${trMaybe(a.label)} ${a.you === null ? '–' : Math.round(a.you)} / ${a.reference}`).join(', ');

  return (
    <View accessible accessibilityRole="image" accessibilityLabel={summary} style={labels ? { width: '100%', maxWidth: 360, aspectRatio: 1, alignSelf: 'center' } : { width: W, height: W }}>
      <Svg width="100%" height="100%" viewBox={`0 0 ${W} ${W}`}>
        {[0.25, 0.5, 0.75, 1].map((f) => (
          <Polygon key={f} points={points(axes.map((_, i) => at(i, f * 100)))} fill="none" stroke={colors.line} strokeWidth={1} />
        ))}
        {axes.map((_, i) => {
          const [x, y] = at(i, 100);
          return <Line key={i} x1={c} y1={c} x2={x} y2={y} stroke={colors.line} strokeWidth={1} />;
        })}
        <Polygon points={points(axes.map((a, i) => at(i, a.reference)))} fill={color} fillOpacity={0.18} stroke={color} strokeWidth={1.5} strokeLinejoin="round" />
        {mine.length >= 3 ? <Polygon points={points(mine)} fill={colors.text} fillOpacity={0.06} stroke={colors.text} strokeWidth={2} strokeLinejoin="round" /> : null}
        {mine.map(([x, y], i) => <Circle key={i} cx={x} cy={y} r={labels ? 3.5 : 2.5} fill={colors.text} />)}
        {labels
          ? axes.map((a, i) => {
              const cos = Math.cos(angle(i));
              const sin = Math.sin(angle(i));
              const x = c + cos * (r + 12);
              const y = c + sin * (r + 12) + (sin > 0.3 ? 9 : sin < -0.3 ? -2 : 4);
              const anchor = cos > 0.3 ? 'start' : cos < -0.3 ? 'end' : 'middle';
              return (
                <SvgText key={a.label} x={x} y={y} fontSize={11} fontWeight="600" fill={a.you === null ? colors.textFaint : colors.textMuted} textAnchor={anchor}>
                  {trMaybe(a.label)}
                </SvgText>
              );
            })
          : null}
      </Svg>
    </View>
  );
}
