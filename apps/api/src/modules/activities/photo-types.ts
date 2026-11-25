import { PHOTO_CATEGORIES, PHOTO_LIFESTYLE_TYPES } from '@ascensis/engine';

/**
 * Activity filter for sessions that can carry an event photo: training and
 * sport, plus meals and recovery. Keep in step with `canHavePhoto` in the engine.
 */
export const photoCapable = {
  OR: [{ category: { in: [...PHOTO_CATEGORIES] } }, { typeKey: { in: [...PHOTO_LIFESTYLE_TYPES] } }],
};
