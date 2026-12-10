import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';

const run = (fn: () => Promise<void>) => {
  if (Platform.OS !== 'web') void fn().catch(() => undefined);
};

/** A light tick for choosing something (an hour, a mood, a month). */
export const tick = () => run(() => Haptics.selectionAsync());
/** Saved. */
export const saved = () => run(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success));
/** Removed. */
export const removed = () => run(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light));
