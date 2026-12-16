import { useWindowDimensions } from 'react-native';
import { type EdgeInsets, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useOcclusionRegions } from '../../modules/ascensis-layout';
import { cornerOcclusion, topOcclusion } from './occlusion';

/**
 * Safe-area insets that also clear system regions outside the safe area, like
 * the iPhone Duo's corner status bubble. Use this instead of useSafeAreaInsets
 * for anything anchored to the top of the screen.
 */
export function useScreenInsets(): EdgeInsets {
  const insets = useSafeAreaInsets();
  const regions = useOcclusionRegions();
  const { height } = useWindowDimensions();
  if (regions.length === 0) return insets;
  return { ...insets, top: Math.max(insets.top, topOcclusion(regions, height)) };
}

/**
 * Right padding for a header row that stays at the top and moves its controls
 * beside a corner region instead of below it (hero headers over a photo).
 * `base` is the row's usual padding, kept when nothing is in the way.
 */
export function useHeaderEndPadding(base: number): number {
  const { top } = useSafeAreaInsets();
  const regions = useOcclusionRegions();
  const { width } = useWindowDimensions();
  const taken = cornerOcclusion(regions, width, top);
  return taken > 0 ? taken + 8 : base;
}
