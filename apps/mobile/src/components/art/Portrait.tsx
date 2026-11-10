import { appearanceOption, DEFAULT_APPEARANCE, getRace, type Appearance } from '@ascensis/engine';
import { memo } from 'react';
import Svg, { Circle, Defs, Ellipse, G, Path, RadialGradient, Rect, Stop } from 'react-native-svg';
import { colors } from '@/theme';
import { artFor } from '@/components/art/manifest';
import { Image, View } from 'react-native';

const OUTFITS: Record<string, { base: string; shade: string; trim: string }> = {
  wayfarer: { base: '#5A4636', shade: '#3B2E24', trim: '#8A6F52' },
  warden: { base: '#6E7686', shade: '#454B59', trim: '#A9B1C2' },
  courier: { base: '#2F6B66', shade: '#1E4542', trim: '#5FA39C' },
  adept: { base: '#3C3A6B', shade: '#26244A', trim: '#7773B8' },
};

const SHOULDER: Record<string, number> = { lean: 60, athletic: 68, broad: 80, compact: 74 };

function hair(style: string, color: string) {
  switch (style) {
    case 'shaved':
      return <Path d="M67 86C66 58 82 46 100 46s34 12 33 40c-4-14-14-22-33-22s-29 8-33 22Z" fill={color} opacity={0.35} />;
    case 'swept':
      return <Path d="M63 92C58 54 84 38 106 41c22 3 36 20 31 52-4-17-12-26-26-30-17-5-36 4-48 29Z" fill={color} />;
    case 'long':
      return (
        <Path d="M62 94C57 52 82 39 100 39s43 13 38 55l5 58c-9 2-15-2-15-10l2-46c-2-20-12-32-30-32S72 76 70 96l2 46c0 8-6 12-15 10l5-58Z" fill={color} />
      );
    case 'tied':
      return (
        <G>
          <Circle cx={100} cy={37} r={11} fill={color} />
          <Path d="M66 88C64 57 82 45 100 45s36 12 34 43c-4-14-14-23-34-23S70 74 66 88Z" fill={color} />
        </G>
      );
    case 'braided':
      return (
        <G>
          <Path d="M65 90C62 56 82 43 100 43s38 13 35 47c-4-15-14-25-35-25S69 75 65 90Z" fill={color} />
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <Ellipse key={i} cx={137 + (i % 2 ? 2 : -1)} cy={98 + i * 11} rx={6} ry={7} fill={color} />
          ))}
        </G>
      );
    case 'curls':
      return (
        <G>
          {[
            [72, 70, 13], [86, 56, 14], [102, 50, 14], [118, 56, 14], [130, 70, 13], [68, 86, 10], [134, 86, 10], [94, 64, 12], [110, 64, 12],
          ].map(([cx, cy, r], i) => (
            <Circle key={i} cx={cx} cy={cy} r={r} fill={color} />
          ))}
        </G>
      );
    default:
      return <Path d="M66 88C64 56 82 44 100 44s36 12 34 44c-4-14-14-24-34-24S70 74 66 88Z" fill={color} />;
  }
}

export interface PortraitProps {
  appearance?: Partial<Appearance> | null;
  raceKey?: string;
  size?: number;
  /** Draw only the bust inside a circle (lists, cards). */
  round?: boolean;
}

/**
 * The in-app character portrait: an original layered vector bust driven by
 * the character's appearance keys and current form.
 *
 * It is the always-available fallback of the art pipeline. When a painted
 * portrait has been registered for the character's form in the art manifest
 * (see docs/ART_PIPELINE.md), that illustration is shown instead.
 */
export const Portrait = memo(function Portrait({ appearance, raceKey = 'human', size = 160, round }: PortraitProps) {
  const a: Appearance = { ...DEFAULT_APPEARANCE, ...(appearance ?? {}) };
  const race = getRace(raceKey);
  const painted = artFor('portrait', raceKey);
  const height = round ? size : Math.round(size * 1.2);

  if (painted) {
    return (
      <View style={{ width: size, height, borderRadius: round ? size / 2 : 12, overflow: 'hidden' }}>
        <Image source={painted} style={{ width: size, height }} resizeMode="cover" accessibilityLabel={`${race?.name ?? 'Character'} portrait`} />
      </View>
    );
  }

  const skin = appearanceOption('skinTone', a.skinTone)?.color ?? '#CFA27E';
  const hairColor = appearanceOption('hairColor', a.hairColor)?.color ?? '#4A3223';
  const eye = appearanceOption('eyeColor', a.eyeColor)?.color ?? '#6C7A89';
  const accent = appearanceOption('accentColor', a.accentColor)?.color ?? colors.lume;
  const outfit = OUTFITS[a.outfit] ?? OUTFITS.wayfarer!;
  const glow = race?.palette.glow ?? colors.lume;
  const stage = race?.stage ?? 0;
  const w = SHOULDER[a.build] ?? 68;
  const id = `${raceKey}-${size}-${round ? 'r' : 'f'}`;

  return (
    <Svg width={size} height={height} viewBox={round ? '20 14 160 160' : '0 0 200 240'} accessibilityLabel={`${race?.name ?? 'Character'} portrait`}>
      <Defs>
        <RadialGradient id={`aura-${id}`} cx="50%" cy="42%" rx="60%" ry="60%">
          <Stop offset="0" stopColor={glow} stopOpacity={0.1 + stage * 0.09} />
          <Stop offset="1" stopColor={glow} stopOpacity={0} />
        </RadialGradient>
        <RadialGradient id={`face-${id}`} cx="42%" cy="38%" rx="70%" ry="70%">
          <Stop offset="0" stopColor="#FFFFFF" stopOpacity={0.16} />
          <Stop offset="1" stopColor="#000000" stopOpacity={0.14} />
        </RadialGradient>
      </Defs>

      {round ? <Circle cx={100} cy={94} r={80} fill={colors.surfaceRaised} /> : null}
      <Rect x={0} y={0} width={200} height={240} fill={`url(#aura-${id})`} />

      {/* Exalted forms: a halo (Solari) or a ring of stars (Nocturne). */}
      {raceKey === 'solari' ? <Circle cx={100} cy={84} r={62} stroke={glow} strokeWidth={2} fill="none" opacity={0.8} /> : null}
      {raceKey === 'nocturne'
        ? [0, 1, 2, 3, 4, 5, 6].map((i) => {
            const t = (Math.PI * (i + 0.5)) / 7 + Math.PI;
            return <Circle key={i} cx={100 + Math.cos(t) * 66} cy={90 + Math.sin(t) * 66} r={i % 2 ? 1.6 : 2.6} fill={glow} />;
          })
        : null}

      {/* Cloak and shoulders */}
      <Path d={`M${100 - w - 14} 240C${100 - w - 12} 190 ${100 - w + 6} 162 82 152L118 152C${100 + w - 6} 162 ${100 + w + 12} 190 ${100 + w + 14} 240Z`} fill={outfit.shade} />
      <Path d={`M${100 - w} 240C${100 - w + 2} 196 ${100 - w + 14} 170 86 158L100 176 114 158C${100 + w - 14} 170 ${100 + w - 2} 196 ${100 + w} 240Z`} fill={outfit.base} />
      <Path d={`M86 158 100 176 114 158`} stroke={outfit.trim} strokeWidth={3} fill="none" strokeLinejoin="round" />
      {a.outfit === 'warden' ? (
        <G>
          <Path d={`M${100 - w - 6} 196C${100 - w - 2} 176 ${100 - w + 12} 166 ${100 - w + 26} 168L${100 - w + 22} 190Z`} fill={outfit.trim} opacity={0.85} />
          <Path d={`M${100 + w + 6} 196C${100 + w + 2} 176 ${100 + w - 12} 166 ${100 + w - 26} 168L${100 + w - 22} 190Z`} fill={outfit.trim} opacity={0.85} />
        </G>
      ) : null}
      {a.outfit === 'courier' ? <Path d={`M${100 - w + 8} 236 ${100 + w - 20} 178`} stroke={accent} strokeWidth={6} strokeLinecap="round" opacity={0.85} /> : null}
      {a.outfit === 'adept' ? <Path d="M100 176V240" stroke={outfit.trim} strokeWidth={2} /> : null}

      {/* Clasp carrying the accent colour */}
      <Path d="M100 168 107 178 100 188 93 178Z" fill={accent} />

      {/* Neck and head */}
      <Path d="M88 122h24v30c-6 8-18 8-24 0Z" fill={skin} />
      <Path d="M88 136c8 6 16 6 24 0v6c-8 6-16 6-24 0Z" fill="#000" opacity={0.16} />
      {a.hairStyle === 'long' ? hair('long', hairColor) : null}
      <Ellipse cx={100} cy={92} rx={34} ry={40} fill={skin} />
      <Ellipse cx={100} cy={92} rx={34} ry={40} fill={`url(#face-${id})`} />
      <Ellipse cx={66} cy={96} rx={4} ry={8} fill={skin} />
      <Ellipse cx={134} cy={96} rx={4} ry={8} fill={skin} />

      {/* Face: restrained — eyes and brows only */}
      <Ellipse cx={87} cy={95} rx={5} ry={3} fill="#F4F1EA" />
      <Ellipse cx={113} cy={95} rx={5} ry={3} fill="#F4F1EA" />
      <Circle cx={87} cy={95} r={2.6} fill={eye} />
      <Circle cx={113} cy={95} r={2.6} fill={eye} />
      <Circle cx={87} cy={95} r={1.1} fill="#0B0D14" />
      <Circle cx={113} cy={95} r={1.1} fill="#0B0D14" />
      <Path d="M80 88c4-3 9-3 13-1M107 87c4-2 9-2 13 1" stroke={hairColor} strokeWidth={2} strokeLinecap="round" fill="none" opacity={0.85} />
      <Path d="M99 100c-1 5-2 8-1 10" stroke="#000" strokeWidth={1.2} strokeLinecap="round" fill="none" opacity={0.18} />
      <Path d="M93 116c5 2 9 2 14 0" stroke="#000" strokeWidth={1.4} strokeLinecap="round" fill="none" opacity={0.28} />

      {a.hairStyle === 'long' ? <Path d="M66 88C64 56 82 44 100 44s36 12 34 44c-4-14-14-24-34-24S70 74 66 88Z" fill={hairColor} /> : hair(a.hairStyle, hairColor)}

      {/* Lume: threads at the collarbone once Wakened, brighter with each stage */}
      {stage >= 1 ? (
        <G opacity={0.55 + stage * 0.15}>
          <Path d="M90 150c-6 8-14 12-24 14M110 150c6 8 14 12 24 14" stroke={glow} strokeWidth={1.4} strokeLinecap="round" fill="none" />
          <Path d="M94 154c-3 6-8 10-14 12M106 154c3 6 8 10 14 12" stroke={glow} strokeWidth={1} strokeLinecap="round" fill="none" />
        </G>
      ) : null}
      {stage >= 2 ? (
        <G opacity={0.8}>
          <Path d="M72 104c-2 6-1 12 3 17M128 104c2 6 1 12-3 17" stroke={glow} strokeWidth={1.3} strokeLinecap="round" fill="none" />
          <Circle cx={100} cy={70} r={2} fill={glow} />
        </G>
      ) : null}
    </Svg>
  );
});
