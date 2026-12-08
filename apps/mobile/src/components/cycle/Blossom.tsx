import type { ReactNode } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Circle, Ellipse, G, Path, Rect } from 'react-native-svg';
import { T } from '@/components/ui';
import { isDark, radius, space } from '@/theme';

/**
 * The cycle screens' own soft rose look: a warmer, gentler corner of the app.
 * Used only inside the cycle screens (calendar, log sheet, consent). Anything
 * shown outside them, on Home or a lock screen, keeps the app's neutral look so
 * a glance at the phone never says what it is about.
 *
 * Contrast: `rose` carries text in `onRose` at 4.5:1 or more (white on #C2487A
 * is 4.7:1; in dark mode the app's dark ink on #F29BBE is well above that).
 */
export const cyclePalette = isDark
  ? {
      rose: '#F29BBE',
      onRose: '#0B0D14',
      roseSoft: 'rgba(242,155,190,0.16)',
      blush: 'rgba(242,155,190,0.09)',
      petal: '#F7B8D0',
      petalDeep: '#E07AA3',
      heart: '#F48FB5',
      hair: '#6B3550',
      skin: '#F3C6AE',
      cheek: '#F28AB0',
      top: '#E07AA3',
      ink: '#5A2A42',
      title: '#F6BCD3',
    }
  : {
      rose: '#C2487A',
      onRose: '#FFFFFF',
      roseSoft: 'rgba(194,72,122,0.12)',
      blush: '#FBEDF3',
      petal: '#F6B5CD',
      petalDeep: '#E583A9',
      heart: '#EE7FA8',
      hair: '#7A3B58',
      skin: '#F7CDB6',
      cheek: '#F49BBE',
      top: '#E583A9',
      ink: '#6A2F4B',
      title: '#6A2F4B',
    };

const P = cyclePalette;

/** A five-petal blossom. */
export function Blossom({ size = 18, color = P.petal, center = P.rose, style }: { size?: number; color?: string; center?: string; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={style} pointerEvents="none">
      <Svg width={size} height={size} viewBox="0 0 24 24">
        <G>
          {[0, 72, 144, 216, 288].map((a) => (
            <Ellipse key={a} cx="12" cy="6.6" rx="4.2" ry="5.6" fill={color} transform={`rotate(${a} 12 12)`} />
          ))}
          <Circle cx="12" cy="12" r="3.2" fill={center} />
        </G>
      </Svg>
    </View>
  );
}

/** A small heart. */
export function Heart({ size = 12, color = P.heart, style }: { size?: number; color?: string; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={style} pointerEvents="none">
      <Svg width={size} height={size} viewBox="0 0 24 24">
        <Path d="M12 21s-7.5-4.6-9.6-9.2C.9 8.4 3 4.5 6.7 4.5c2.2 0 3.9 1.3 5.3 3.1 1.4-1.8 3.1-3.1 5.3-3.1 3.7 0 5.8 3.9 4.3 7.3C19.5 16.4 12 21 12 21z" fill={color} />
      </Svg>
    </View>
  );
}

/** A friendly illustrated woman with a flower in her hair, eyes closed, at ease. */
export function CycleAvatar({ size = 88 }: { size?: number }) {
  return (
    <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Svg width={size} height={size} viewBox="0 0 120 120">
        <Circle cx="60" cy="60" r="58" fill={P.roseSoft} />
        {/* hair behind and bun */}
        <Ellipse cx="60" cy="60" rx="31" ry="33" fill={P.hair} />
        <Circle cx="60" cy="25" r="11" fill={P.hair} />
        {/* shoulders and top */}
        <Path d="M26 118 C26 97 41 88 60 88 C79 88 94 97 94 118 Z" fill={P.top} />
        <Path d="M50 89 Q60 99 70 89" fill="none" stroke={P.petal} strokeWidth="2.5" strokeLinecap="round" />
        {/* neck and face */}
        <Rect x="53" y="76" width="14" height="15" rx="6" fill={P.skin} />
        <Ellipse cx="60" cy="61" rx="22" ry="24" fill={P.skin} />
        {/* fringe */}
        <Path d="M37 58 C36 39 49 32 60 32 C73 32 84 40 83 58 C77 47 67 43 60 45 C52 47 43 51 37 58 Z" fill={P.hair} />
        {/* closed, smiling eyes and a smile */}
        <Path d="M48 63 Q52.5 67 57 63" fill="none" stroke={P.ink} strokeWidth="2.2" strokeLinecap="round" />
        <Path d="M63 63 Q67.5 67 72 63" fill="none" stroke={P.ink} strokeWidth="2.2" strokeLinecap="round" />
        <Path d="M55 73 Q60 77.5 65 73" fill="none" stroke={P.ink} strokeWidth="2.2" strokeLinecap="round" />
        {/* rosy cheeks */}
        <Circle cx="46" cy="70" r="4.2" fill={P.cheek} opacity="0.65" />
        <Circle cx="74" cy="70" r="4.2" fill={P.cheek} opacity="0.65" />
        {/* a blossom in her hair */}
        <G transform="translate(70 26) scale(1.15)">
          {[0, 72, 144, 216, 288].map((a) => (
            <Ellipse key={a} cx="12" cy="6.6" rx="4.2" ry="5.6" fill={P.petal} transform={`rotate(${a} 12 12)`} />
          ))}
          <Circle cx="12" cy="12" r="3.2" fill={P.rose} />
        </G>
      </Svg>
    </View>
  );
}

/** The strip at the top of the cycle screens: the avatar, a title and one line, and a few petals. Compact on purpose. */
export function CycleHero({ title, body, children }: { title: string; body?: string; children?: ReactNode }) {
  return (
    <View style={{ backgroundColor: P.blush, borderRadius: radius.lg, paddingVertical: space.md, paddingHorizontal: space.md, marginBottom: space.md, overflow: 'hidden' }}>
      <Blossom size={18} style={{ position: 'absolute', top: 8, right: 10 }} />
      <Heart size={10} style={{ position: 'absolute', bottom: 10, right: 12 }} />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
        <CycleAvatar size={60} />
        <View style={{ flex: 1, paddingRight: space.xl }}>
          <T variant="bodyStrong" color={P.title}>{title}</T>
          {body ? <T variant="small" style={{ marginTop: 2 }}>{body}</T> : null}
        </View>
      </View>
      {children}
    </View>
  );
}
