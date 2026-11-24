import { View } from 'react-native';
import Svg, { Circle, G, Line, Path } from 'react-native-svg';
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
