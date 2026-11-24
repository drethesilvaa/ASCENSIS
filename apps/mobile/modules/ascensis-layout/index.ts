import { useEffect, useState } from 'react';
import { Platform, useWindowDimensions } from 'react-native';
import { requireOptionalNativeModule } from 'expo-modules-core';

import type { Region } from '../../src/lib/occlusion';

export type { Region };

type NativeLayoutModule = { occlusionRegions(): Promise<Region[]> };

const NativeLayout = Platform.OS === 'ios' ? requireOptionalNativeModule<NativeLayoutModule>('AscensisLayout') : null;

/**
 * Areas of the screen the system draws over that are not part of the safe-area
 * insets, such as the iPhone Duo's corner status bubble (iOS 27.1+). Empty on
 * every other device. Re-read whenever the window changes size (fold, unfold,
 * rotation).
 */
export function useOcclusionRegions(): Region[] {
  const { width, height } = useWindowDimensions();
  const [regions, setRegions] = useState<Region[]>([]);
  useEffect(() => {
    if (!NativeLayout) return;
    let live = true;
    // The bubble settles after the first layout pass, so read again shortly after.
    const read = () => NativeLayout.occlusionRegions().then((r) => live && setRegions(r)).catch(() => undefined);
    void read();
    const timer = setTimeout(read, 500);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [width, height]);
  return regions;
}
