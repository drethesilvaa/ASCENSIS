import { useWindowDimensions } from 'react-native';
import { type EdgeInsets, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useOcclusionRegions } from '../../modules/ascensis-layout';
import { topOcclusion } from './occlusion';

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
