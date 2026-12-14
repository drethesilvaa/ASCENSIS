import { Platform } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { colors, readable } from '@/theme';

/**
 * Icon set drawn for Ascensis: 24×24, 1.6px stroke, round joins.
 * One visual language across the app, and no icon-font dependency.
 */
const PATHS = {
  home: 'M3 11.5 12 4l9 7.5M5.5 10v9.5h13V10M10 19.5v-5h4v5',
  scroll: 'M7 4h10a2 2 0 0 1 2 2v12.5a1.5 1.5 0 0 1-3 0V18H5V6a2 2 0 0 1 2-2ZM5 18a2 2 0 0 0 2 2h10.5M9 9h6M9 13h6',
  plus: 'M12 5v14M5 12h14',
  banner: 'M6 3v18M6 4h12l-3 4 3 4H6',
  helm: 'M5 13a7 7 0 0 1 14 0v5H5v-5ZM12 6v12M5 14h4M15 14h4',
  sword: 'M19 4l-9 9M19 4h-4M19 4v4M8.5 11.5l4 4M6 18l3.5-3.5M4.5 19.5 6 18',
  shield: 'M12 3l7 3v5.5c0 4.2-2.9 7.6-7 9-4.1-1.4-7-4.8-7-9V6l7-3Z',
  flame: 'M12 3c1 3.5 5 5 5 9.5A5 5 0 0 1 7 12.5c0-1.6.7-2.7 1.6-3.6.3 1.4 1 2.1 1.9 2.4C10 8.5 10.7 5.5 12 3Z',
  bolt: 'M13 3 5.5 13.5H11L10 21l8-11h-5.5L13 3Z',
  moon: 'M19.5 14.5A8 8 0 0 1 9.5 4.5a8 8 0 1 0 10 10Z',
  drop: 'M12 3.5c3 4 6 6.8 6 10.5a6 6 0 0 1-12 0c0-3.7 3-6.5 6-10.5Z',
  leaf: 'M5 19c0-9 5-14 14-14 0 9-5 14-14 14ZM5 19l8-8',
  run: 'M14 5.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3ZM8 21l3-6-3-3 2.5-4.5 3.5 1 2 3h3M10.5 7.5 7 9v3M13 15l3 1.5V21',
  dumbbell: 'M3 10v4M6 7.5v9M18 7.5v9M21 10v4M6 12h12',
  bike: 'M6 17.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7ZM18 17.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7ZM6 14l3.5-7H14M18 14l-3-7M9.5 7 12 14h-6',
  swim: 'M3 17c1.5 1.3 3 1.3 4.5 0s3-1.3 4.5 0 3 1.3 4.5 0 3-1.3 4.5 0M3 13c1.5 1.3 3 1.3 4.5 0L11 9l3 3M16.5 8.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3Z',
  heart: 'M12 20s-7-4.3-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.7-7 10-7 10Z',
  clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM12 7.5V12l3 2',
  chevronRight: 'M9 5l7 7-7 7',
  more: 'M6 13.2a1.2 1.2 0 1 0 0-2.4 1.2 1.2 0 0 0 0 2.4ZM12 13.2a1.2 1.2 0 1 0 0-2.4 1.2 1.2 0 0 0 0 2.4ZM18 13.2a1.2 1.2 0 1 0 0-2.4 1.2 1.2 0 0 0 0 2.4Z',
  chevronLeft: 'M15 5l-7 7 7 7',
  chevronDown: 'M5 9l7 7 7-7',
  close: 'M6 6l12 12M18 6 6 18',
  backspace: 'M9 5.5h10a1.5 1.5 0 0 1 1.5 1.5v10a1.5 1.5 0 0 1-1.5 1.5H9L3.5 12 9 5.5ZM12 9.5l5 5M17 9.5l-5 5',
  check: 'M4.5 12.5 10 18 19.5 6.5',
  bell: 'M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2h-15l1.5-2ZM10 20.5a2 2 0 0 0 4 0',
  gear: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM19 12a7 7 0 0 0-.1-1.2l2-1.5-2-3.4-2.3.9a7 7 0 0 0-2.1-1.2L14 3h-4l-.5 2.6a7 7 0 0 0-2.1 1.2l-2.3-.9-2 3.4 2 1.5a7 7 0 0 0 0 2.4l-2 1.5 2 3.4 2.3-.9a7 7 0 0 0 2.1 1.2L10 21h4l.5-2.6a7 7 0 0 0 2.1-1.2l2.3.9 2-3.4-2-1.5c.1-.4.1-.8.1-1.2Z',
  trophy: 'M8 4h8v5a4 4 0 0 1-8 0V4ZM8 6H5v1.5A3 3 0 0 0 8 10.5M16 6h3v1.5a3 3 0 0 1-3 3M12 13v4M8.5 20h7M10 17h4',
  star: 'M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.8L12 16.9 6.8 19.6l1-5.8-4.3-4.1 5.9-.8L12 3.5Z',
  mail: 'M3.5 6h17v12h-17V6ZM4 6.5l8 6.5 8-6.5',
  lock: 'M7 11V8a5 5 0 0 1 10 0v3M5.5 11h13v9h-13v-9ZM12 14.5v2',
  info: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM12 11v5.5M12 7.8v.2',
  help: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM9.6 9.5a2.5 2.5 0 1 1 3.6 2.2c-.8.4-1.2 1-1.2 1.9M12 16.6v.2',
  trash: 'M5 7h14M10 7V4.5h4V7M7 7l.8 12.5h8.4L17 7M10 11v5M14 11v5',
  edit: 'M4 20h4L19 9l-4-4L4 16v4ZM13.5 6.5l4 4',
  mountain: 'M3 19 9.5 7l3.5 6 2.5-3.5L21 19H3ZM9.5 7l1.5 3-1.5 1-1.5-1',
  users: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7ZM3 20c0-3.3 2.7-6 6-6s6 2.7 6 6M16 4.2a3.5 3.5 0 0 1 0 6.6M17.5 14.3c2 .8 3.5 2.9 3.5 5.7',
  flag: 'M6 21V4M6 5h11l-2 3.5 2 3.5H6',
  compass: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM15.5 8.5l-2 5-5 2 2-5 5-2Z',
  ruler: 'M4 15 15 4l5 5L9 20l-5-5ZM8 11l2 2M11 8l2 2M14 5l2 2',
  book: 'M5 4.5h6a2 2 0 0 1 2 2V20a2 2 0 0 0-2-2H5V4.5ZM19 4.5h-4a2 2 0 0 0-2 2V20a2 2 0 0 1 2-2h4V4.5Z',
  ember: 'M12 21a5.5 5.5 0 0 0 5.5-5.5c0-3-2-4.5-3-7-1.5 1-2 2.5-2 3.5-1.5-1-2.5-3-2-5.5C8 8.5 6.5 11 6.5 15.5A5.5 5.5 0 0 0 12 21Z',
  crest: 'M12 3l7 2.5V11c0 4.5-3 8-7 10-4-2-7-5.5-7-10V5.5L12 3ZM12 8v8M8.5 12h7',
  footprint: 'M9 14c-2 0-3-1.6-3-4s1.2-5 3-5 3 2.2 3 5-1 4-3 4ZM8 16.5h3l-.5 3a1.5 1.5 0 0 1-3 0l.5-3ZM16 11.5c1.5 0 2.5-1.3 2.5-3.2S17.5 4.5 16 4.5s-2.5 1.8-2.5 3.8 1 3.2 2.5 3.2ZM15 14h2.5l-.4 2.5a1.3 1.3 0 0 1-2.6 0L15 14Z',
  sun: 'M12 16.5a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9ZM12 2.5v2.5M12 19v2.5M2.5 12H5M19 12h2.5M5.3 5.3 7 7M17 17l1.7 1.7M5.3 18.7 7 17M17 7l1.7-1.7',
  anchor: 'M12 8a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5ZM12 8v13M5 14a7 7 0 0 0 14 0M8.5 11.5h7',
  fork: 'M12 21v-8M12 13 6 7M12 13l6-6M6 7V4M18 7V4M6 4 4.5 5.5M6 4l1.5 1.5M18 4l-1.5 1.5M18 4l1.5 1.5',
  swords: 'M5 4l9 9M5 4h3.5M5 4v3.5M19 4l-9 9M19 4h-3.5M19 4v3.5M7 15l-2.5 2.5L6 19l2.5-2.5M17 15l2.5 2.5L18 19l-2.5-2.5',
  search: 'M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13ZM15.5 15.5 20 20',
  refresh: 'M19.5 12a7.5 7.5 0 0 1-13.2 4.9M4.5 12a7.5 7.5 0 0 1 13.2-4.9M17.5 3.5v4h-4M6.5 20.5v-4h4',
  share: 'M12 15V3.5M7.5 8 12 3.5 16.5 8M8 11.5H6v8.5h12v-8.5h-2',
  copy: 'M9 8.5h10v11.5H9zM15 8.5V4H5v11.5h4',
  download: 'M12 3.5V15M7.5 10.5 12 15l4.5-4.5M5 16v4h14v-4',
  link: 'M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7L12 6.3M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1',
  warning: 'M12 4 2.5 20h19L12 4ZM12 10v4.5M12 17.3v.2',
  puzzle: 'M5.5 4h13A1.5 1.5 0 0 1 20 5.5v13a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 18.5v-13A1.5 1.5 0 0 1 5.5 4ZM9.33 4v16M14.67 4v16M4 9.33h16M4 14.67h16',
  eye: 'M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12ZM12 14.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z',
  utensils: 'M7 3v7.5M4.5 3v4a2.5 2.5 0 0 0 5 0V3M7 10.5V21M17 3c-2 1.5-3 4-3 7.5h3V21',
  sparkle: 'M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3ZM18.5 16l.700 2 .800.3-.800.7-.700 2-.700-2-.800-.700.8-.300.7-2Z',
} as const;

export type IconName = keyof typeof PATHS;

// Icons are decorative: the control they sit in carries the label. (The
// native accessibility props are not valid DOM attributes, so web gets none.)
const DECORATIVE = Platform.OS === 'web' ? {} : ({ accessibilityElementsHidden: true, importantForAccessibility: 'no' } as const);

export const hasIcon = (name: string): name is IconName => name in PATHS;

export function Icon({ name, size = 22, color = colors.text, strokeWidth = 1.6 }: { name: IconName; size?: number; color?: string; strokeWidth?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" {...DECORATIVE}>
      <Path d={PATHS[name]} stroke={readable(color, 3)} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" />
      {name === 'compass' ? <Circle cx={12} cy={12} r={0.6} fill={readable(color, 3)} /> : null}
    </Svg>
  );
}

/** Icon for an activity type key. */
export function activityIcon(typeKey: string): IconName {
  const map: Record<string, IconName> = {
    strength_training: 'dumbbell', bodyweight_training: 'dumbbell', running: 'run', walking: 'footprint', cycling: 'bike', swimming: 'swim', core_training: 'shield',
    hiit: 'bolt', mobility: 'leaf', stretching: 'leaf', football: 'flag', basketball: 'star', tennis: 'compass', padel: 'compass', bjj: 'swords', martial_arts: 'sword',
    judo: 'swords', wrestling: 'swords', karate: 'sword', rowing: 'anchor', climbing: 'mountain', volleyball: 'star', rugby: 'shield', handball: 'star',
    skiing: 'mountain', surfing: 'drop', dance: 'sparkle', yoga: 'leaf', steps: 'footprint',
    wheelchair_racing: 'run', handcycling: 'bike', wheelchair_basketball: 'star', wheelchair_rugby: 'shield', sitting_volleyball: 'star', boccia: 'compass', para_swimming: 'swim', seated_strength: 'dumbbell',
    other_sport: 'trophy', sleep: 'moon', nutrition: 'utensils', hydration: 'drop', recovery: 'heart', habit: 'check',
  };
  return map[typeKey] ?? 'flame';
}

/** Icon for a core / lifestyle attribute key. */
export function attributeIcon(key: string): IconName {
  const map: Record<string, IconName> = {
    strength: 'dumbbell', endurance: 'mountain', speed: 'bolt', agility: 'compass', mobility: 'leaf', explosiveness: 'flame', coordination: 'star', recovery: 'heart',
    discipline: 'shield', sleep_consistency: 'moon', recovery_habits: 'heart', nutrition_consistency: 'utensils',
    focus: 'eye', quickness: 'bolt',
  };
  return map[key] ?? 'sparkle';
}
