import { appearanceOption, DEFAULT_APPEARANCE, getRace, normalizeAppearance, type Appearance } from '@ascensis/engine';
import { memo } from 'react';
import Svg, { Circle, Defs, Ellipse, G, LinearGradient, Path, RadialGradient, Rect, Stop } from 'react-native-svg';
import { colors } from '@/theme';
import { artFor } from '@/components/art/manifest';
import { Image, View } from 'react-native';

const OUTFITS: Record<string, { base: string; shade: string; trim: string }> = {
  trail: { base: '#4E6B70', shade: '#2C3F43', trim: '#9FC2C4' },
  training: { base: '#4A4A55', shade: '#2B2B33', trim: '#C9B27A' },
  city: { base: '#6A6478', shade: '#3E3A48', trim: '#BDB3CF' },
  studio: { base: '#B8AE9C', shade: '#6F685C', trim: '#E4DBC8' },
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
  /** Keep the polished painted variant on product surfaces; editor previews can opt into the live vector preview. */
  painted?: boolean;
}

/**
 * The in-app character portrait: an original layered vector bust driven by
 * the character's appearance keys and current form.
 *
 * It is the always-available fallback of the art pipeline. When a painted
 * portrait has been registered for the character's form in the art manifest
 * (see docs/ART_PIPELINE.md), that illustration is shown instead.
 */
/** Blend two #RRGGBB colours; t = 0 gives a, t = 1 gives b. */
function mix(a: string, b: string, t: number): string {
  const p = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const [x, y] = [p(a), p(b)];
  return `#${x.map((v, i) => Math.round(v + (y[i]! - v) * t).toString(16).padStart(2, '0')).join('')}`;
}

export const Portrait = memo(function Portrait({ appearance, raceKey = 'human', size = 160, round, painted = true }: PortraitProps) {
  const a: Appearance = normalizeAppearance({ ...DEFAULT_APPEARANCE, ...(appearance ?? {}) });
  const race = getRace(raceKey);
  // Product surfaces use the polished painted identity for supported forms.
  // Character creation/editing opts into the vector preview so each selected
  // trait remains visible before a matching painted variant exists.
  const paintedVariant = `${raceKey}-${a.presentation}`;
  const hasPaintedVariant = ['human', 'wakened', 'stoneblood', 'galeborn', 'emberheart'].includes(raceKey) && (a.presentation === 'masculine' || a.presentation === 'feminine');
  const paintedSource = painted && hasPaintedVariant ? artFor('portrait', paintedVariant) : null;
  const height = round ? size : Math.round(size * 1.2);

  if (paintedSource) {
    if (round) {
      // Painted portraits are 3:4 waist-up; in a circle, frame head and shoulders.
      return (
        <View style={{ width: size, height: size, borderRadius: size / 2, overflow: 'hidden', backgroundColor: colors.surfaceRaised }}>
          <Image source={paintedSource} style={{ position: 'absolute', left: -size * 0.15, top: -size * 0.04, width: size * 1.3, height: size * 1.3 * (4 / 3) }} resizeMode="cover" accessibilityLabel={`${race?.name ?? 'Character'} portrait`} />
        </View>
      );
    }
    return (
      <View style={{ width: size, height, borderRadius: round ? size / 2 : 16, overflow: 'hidden' }}>
        <Image source={paintedSource} style={{ width: size, height }} resizeMode="contain" accessibilityLabel={`${race?.name ?? 'Character'} portrait`} />
      </View>
    );
  }

  // A backlit, editorial bust: forms are modelled with light rather than
  // drawn with outlines, and the face is left to the imagination.
  const shadow = colors.bgDeep;
  const skinBase = appearanceOption('skinTone', a.skinTone)?.color ?? '#CFA27E';
  const skinLit = mix(skinBase, shadow, 0.58);
  const skinDark = mix(skinBase, shadow, 0.86);
  const hairBase = appearanceOption('hairColor', a.hairColor)?.color ?? '#4A3223';
  const hairColor = mix(hairBase, colors.textMuted, 0.12);
  const accent = appearanceOption('accentColor', a.accentColor)?.color ?? colors.lume;
  const outfit = OUTFITS[a.outfit] ?? OUTFITS.city!;
  const clothLit = mix(outfit.base, shadow, 0.35);
  const clothDark = mix(outfit.shade, shadow, 0.7);
  const glow = race?.palette.glow ?? colors.lume;
  const stage = race?.stage ?? 0;
  const rim = stage === 0 ? mix(colors.gold, colors.text, 0.3) : glow;
  const rimOpacity = 0.55 + stage * 0.15;
  const w = (SHOULDER[a.build] ?? 68) + (a.presentation === 'masculine' ? 8 : a.presentation === 'androgynous' ? 2 : -4);
  const id = `${raceKey}-${size}-${round ? 'r' : 'f'}`;

  return (
    <Svg width={size} height={height} viewBox={round ? '20 14 160 160' : '0 0 200 240'} accessibilityLabel={`${race?.name ?? 'Character'} portrait`}>
      <Defs>
        <LinearGradient id={`bg-${id}`} x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={colors.surfaceRaised} />
          <Stop offset="1" stopColor={colors.surfaceSunken} />
        </LinearGradient>
        <RadialGradient id={`aura-${id}`} cx="62%" cy="38%" rx="55%" ry="55%">
          <Stop offset="0" stopColor={glow} stopOpacity={0.08 + stage * 0.07} />
          <Stop offset="1" stopColor={glow} stopOpacity={0} />
        </RadialGradient>
        <LinearGradient id={`skin-${id}`} x1="0" y1="0" x2="1" y2="0.3">
          <Stop offset="0" stopColor={skinDark} />
          <Stop offset="0.7" stopColor={skinLit} />
          <Stop offset="1" stopColor={mix(skinLit, colors.text, 0.12)} />
        </LinearGradient>
        <LinearGradient id={`cloth-${id}`} x1="0" y1="0" x2="1" y2="0.2">
          <Stop offset="0" stopColor={clothDark} />
          <Stop offset="0.75" stopColor={clothLit} />
          <Stop offset="1" stopColor={mix(clothLit, colors.text, 0.08)} />
        </LinearGradient>
        <LinearGradient id={`fade-${id}`} x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0.7" stopColor={colors.surfaceSunken} stopOpacity={0} />
          <Stop offset="1" stopColor={colors.surfaceSunken} stopOpacity={0.9} />
        </LinearGradient>
      </Defs>

      {round ? <Circle cx={100} cy={94} r={80} fill={`url(#bg-${id})`} /> : <Rect x={0} y={0} width={200} height={240} fill={`url(#bg-${id})`} />}
      <Rect x={0} y={0} width={200} height={240} fill={`url(#aura-${id})`} />

      {/* Exalted forms: a thin halo (Solari) or an arc of stars (Nocturne). */}
      {raceKey === 'solari' ? <Circle cx={100} cy={86} r={58} stroke={glow} strokeWidth={1} fill="none" opacity={0.7} /> : null}
      {raceKey === 'nocturne'
        ? [0, 1, 2, 3, 4, 5, 6].map((i) => {
            const t = (Math.PI * (i + 0.5)) / 7 + Math.PI;
            return <Circle key={i} cx={100 + Math.cos(t) * 64} cy={92 + Math.sin(t) * 64} r={i % 2 ? 1 : 1.8} fill={glow} opacity={0.85} />;
          })
        : null}

      {/* Shoulders */}
      <Path d={`M${100 - w - 12} 240C${100 - w - 10} 192 ${100 - w + 8} 164 84 154L116 154C${100 + w - 8} 164 ${100 + w + 10} 192 ${100 + w + 12} 240Z`} fill={`url(#cloth-${id})`} />
      <Path d={`M116 154C${100 + w - 8} 164 ${100 + w + 10} 192 ${100 + w + 12} 240`} stroke={rim} strokeWidth={1.4} fill="none" opacity={rimOpacity} />
      <Path d="M87 158 100 174 113 158" stroke={mix(outfit.trim, shadow, 0.4)} strokeWidth={1.6} fill="none" strokeLinejoin="round" />
      {/* Outfit details: a zip line (trail), track stripes (training), a hood and drawstrings (city), long lapels (studio) */}
      {a.outfit === 'trail' ? <Path d="M100 160V240" stroke={mix(outfit.trim, shadow, 0.35)} strokeWidth={1.4} /> : null}
      {a.outfit === 'training' ? (
        <G stroke={mix(outfit.trim, shadow, 0.3)} strokeWidth={2.4} fill="none" strokeLinecap="round">
          <Path d={`M${100 - w + 2} 236C${100 - w + 4} 200 ${100 - w + 14} 176 ${100 - w + 26} 168`} />
          <Path d={`M${100 + w - 2} 236C${100 + w - 4} 200 ${100 + w - 14} 176 ${100 + w - 26} 168`} />
        </G>
      ) : null}
      {a.outfit === 'city' ? (
        <G>
          <Path d="M76 158C78 146 88 140 100 140s22 6 24 18c-8-6-16-8-24-8s-16 2-24 8Z" fill={mix(outfit.base, shadow, 0.5)} />
          <Path d="M94 160v18M106 160v18" stroke={mix(outfit.trim, shadow, 0.35)} strokeWidth={1.2} strokeLinecap="round" />
        </G>
      ) : null}
      {a.outfit === 'studio' ? <Path d="M86 158 100 196 114 158M100 196V240" stroke={mix(outfit.trim, shadow, 0.45)} strokeWidth={1.3} fill="none" strokeLinejoin="round" /> : null}
      <Path d="M100 170 105 177 100 184 95 177Z" fill={accent} opacity={0.9} />

      {/* Neck and head, lit from the right */}
      <Path d="M89 120h22v32c-6 7-16 7-22 0Z" fill={skinDark} />
      {a.hairStyle === 'long' ? hair('long', hairColor) : null}
      <Ellipse cx={100} cy={92} rx={31} ry={38} fill={`url(#skin-${id})`} />
      <Path d="M124 66c9 10 11 28 5 44-3 9-9 16-17 21" stroke={rim} strokeWidth={2} strokeLinecap="round" fill="none" opacity={rimOpacity} />
      {/* Minimal facial features keep edited eye colour and presentation visible. */}
      <Path d={a.presentation === 'masculine' ? 'M80 93c5-3 11-3 16 0M104 93c5-3 11-3 16 0' : 'M79 92c6-4 12-4 18 0M103 92c6-4 12-4 18 0'} stroke={shadow} strokeWidth={2} strokeLinecap="round" fill="none" opacity={0.55} />
      <Ellipse cx={88} cy={98} rx={4.2} ry={2.4} fill={appearanceOption('eyeColor', a.eyeColor)?.color ?? colors.lume} opacity={0.9} />
      <Ellipse cx={112} cy={98} rx={4.2} ry={2.4} fill={appearanceOption('eyeColor', a.eyeColor)?.color ?? colors.lume} opacity={0.9} />
      <Path d={a.presentation === 'masculine' ? 'M98 99 96 111 101 112' : 'M98 99 97 110 101 111'} stroke={skinDark} strokeWidth={1.2} fill="none" strokeLinecap="round" />
      <Path d="M92 119c5 3 11 3 16 0" stroke={mix(skinDark, colors.text, 0.12)} strokeWidth={1.3} fill="none" strokeLinecap="round" />
      <Path d={a.presentation === 'masculine' ? 'M77 108c6 14 15 21 24 22' : 'M76 108c7 15 16 21 24 22'} stroke={shadow} strokeWidth={6} strokeLinecap="round" fill="none" opacity={0.25} />

      {a.hairStyle === 'long' ? <Path d="M66 88C64 56 82 44 100 44s36 12 34 44c-4-14-14-24-34-24S70 74 66 88Z" fill={hairColor} /> : hair(a.hairStyle, hairColor)}

      {/* The Lume: once Wakened, the eyes and collarbone carry its light */}
      {stage >= 1 ? (
        <G opacity={0.5 + stage * 0.2}>
          <Circle cx={88} cy={96} r={1.6} fill={glow} />
          <Circle cx={112} cy={96} r={1.6} fill={glow} />
          <Path d="M92 152c-6 7-13 10-22 12M108 152c6 7 13 10 22 12" stroke={glow} strokeWidth={1} strokeLinecap="round" fill="none" />
        </G>
      ) : null}

      {round ? null : <Rect x={0} y={0} width={200} height={240} fill={`url(#fade-${id})`} />}
    </Svg>
  );
});
