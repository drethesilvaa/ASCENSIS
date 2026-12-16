import { type FootballFormat, type Pitch, type PitchSport } from '@ascensis/engine';
import { type ReactNode, useState } from 'react';
import { View } from 'react-native';
import Svg, { Circle, G, Line, Path, Rect } from 'react-native-svg';
import { T } from '@/components/ui';
import { tr, trMaybe } from '@/lib/i18n';
import { colors, radius, space } from '@/theme';

/** Grass and chalk look the same in light and dark. */
const GRASS = '#2C7A43';
const STRIPE = '#317F48';
const LINE = 'rgba(255,255,255,0.75)';
const IN_GOAL_M = 8;

const chalk = { stroke: LINE, fill: 'none' } as const;

/** Rugby: in-goal areas and posts past the try lines, the 22 m, 10 m and 5 m lines. No boxes or centre circle. */
function RugbyMarkings({ length, width }: { length: number; width: number }) {
  const stroke = { ...chalk, strokeWidth: 0.6 };
  const mid = length / 2;
  const line = (x: number, dashed = false) => <Line key={x} x1={x} y1={0} x2={x} y2={width} {...stroke} strokeDasharray={dashed ? '3 3' : undefined} />;
  return (
    <G>
      {[-IN_GOAL_M, length].map((x) => <Rect key={x} x={x} y={0} width={IN_GOAL_M} height={width} {...stroke} fill="#256B39" />)}
      <Rect x={0} y={0} width={length} height={width} {...stroke} />
      {[mid, 22, length - 22].map((x) => line(x))}
      {[5, mid - 10, mid + 10, length - 5].map((x) => line(x, true))}
      {[5, 15, width - 15, width - 5].map((y) => <Line key={y} x1={0} y1={y} x2={length} y2={y} {...stroke} strokeDasharray="2 8" />)}
      {[0, length].map((x) => (
        <G key={x}>
          <Line x1={x} y1={width / 2 - 2.8} x2={x} y2={width / 2 + 2.8} stroke="#FFFFFF" strokeWidth={0.8} />
          <Circle cx={x} cy={width / 2 - 2.8} r={1.2} fill="#FFFFFF" />
          <Circle cx={x} cy={width / 2 + 2.8} r={1.2} fill="#FFFFFF" />
        </G>
      ))}
    </G>
  );
}

/** 11-a-side and 7-a-side: rectangular areas. 5-a-side: the futsal D around each goal. */
function FootballMarkings({ format, length, width }: { format: FootballFormat; length: number; width: number }) {
  const stroke = { ...chalk, strokeWidth: format === 5 ? 0.25 : format === 7 ? 0.35 : 0.6 };
  const mid = length / 2;
  const cy = width / 2;
  const { circle, spot, boxes, goal } = {
    5: { circle: 3, spot: 6, boxes: [], goal: 3 },
    7: { circle: 6, spot: 9, boxes: [[12, 26]], goal: 6 },
    11: { circle: 9.15, spot: 11, boxes: [[16.5, 40.3], [5.5, 18.3]], goal: 7.32 },
  }[format];
  /** The futsal area: quarter circles of 6 m from each post, joined in front of the goal. */
  const area = (end: number, into: 1 | -1) => {
    const top = cy - goal / 2;
    const bottom = cy + goal / 2;
    const out = end + into * 6;
    const turn = into === 1 ? 1 : 0;
    return `M${end} ${top - 6} A6 6 0 0 ${turn} ${out} ${top} L${out} ${bottom} A6 6 0 0 ${turn} ${end} ${bottom + 6}`;
  };
  return (
    <G>
      <Rect x={0} y={0} width={length} height={width} {...stroke} />
      <Line x1={mid} y1={0} x2={mid} y2={width} {...stroke} />
      <Circle cx={mid} cy={cy} r={circle} {...stroke} />
      <Circle cx={mid} cy={cy} r={stroke.strokeWidth} fill={LINE} />
      {boxes.map(([depth, span]) => [0, length - depth!].map((x) => <Rect key={`${depth}-${x}`} x={x} y={cy - span! / 2} width={depth} height={span} {...stroke} />))}
      {format === 5 ? <><Path d={area(0, 1)} {...stroke} /><Path d={area(length, -1)} {...stroke} /></> : null}
      {[spot, length - spot].map((x) => <Circle key={x} cx={x} cy={cy} r={stroke.strokeWidth} fill={LINE} />)}
      {[0, length].map((x) => <Line key={x} x1={x} y1={cy - goal / 2} x2={x} y2={cy + goal / 2} stroke="#FFFFFF" strokeWidth={stroke.strokeWidth * 2.5} />)}
    </G>
  );
}

/** A drawn pitch with a session on it; `children` are SVG shapes in pitch metres. */
export function PitchView({ sport, pitch, height, label, note = height >= 200, children }: { sport: PitchSport; pitch: Pitch; height: number; label: string; /** Say that the pitch is not the real one. */ note?: boolean; children: ReactNode }) {
  const [width, setWidth] = useState(0);
  // Room around the lines; rugby also needs its in-goal areas. Scaled to the pitch so a small one is not lost in grass.
  const margin = pitch.length * 0.04;
  const side = margin + (sport === 'rugby' ? IN_GOAL_M : 0);
  // As tall as the pitch needs at this width, up to the height asked for.
  const drawn = width ? Math.min(height, (width * (pitch.width + margin * 2)) / (pitch.length + side * 2)) : height;
  return (
    <View>
      <View accessible accessibilityLabel={trMaybe(label)} onLayout={(e) => setWidth(e.nativeEvent.layout.width)} style={{ height: drawn, borderRadius: radius.md, overflow: 'hidden', backgroundColor: GRASS }}>
        {width ? (
          <Svg width={width} height={drawn} viewBox={`${-side} ${-margin} ${pitch.length + side * 2} ${pitch.width + margin * 2}`}>
            {Array.from({ length: 5 }, (_, i) => <Rect key={i} x={(pitch.length / 10) * (i * 2)} y={0} width={pitch.length / 10} height={pitch.width} fill={STRIPE} />)}
            {pitch.format ? <FootballMarkings format={pitch.format} length={pitch.length} width={pitch.width} /> : <RugbyMarkings length={pitch.length} width={pitch.width} />}
            {children}
          </Svg>
        ) : null}
      </View>
      {note ? <T variant="tiny" color={colors.textMuted} style={{ marginTop: space.xs }}>{tr('The pitch is centred on the movement. It is not where the real touchlines were.')}</T> : null}
    </View>
  );
}
