import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';

/** Longest side of an uploaded photo. Plenty for a profile circle on any screen. */
const SIDE = 512;

export interface PickedPhoto {
  /** Local preview, shown while the upload runs. */
  uri: string;
  /** JPEG bytes as base64, ready for `PUT /me/photo`. */
  base64: string;
}

/**
 * Lets the athlete choose a photo from their library and turns it into a
 * square ~512px JPEG. Re-encoding also drops the camera's EXIF data; the
 * server strips any metadata that survives, so location never leaks.
 * Resolves to null if they cancel.
 */
export async function pickProfilePhoto(): Promise<PickedPhoto | null> {
  const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], shape: 'oval', quality: 1, exif: false });
  const asset = result.canceled ? null : result.assets[0];
  if (!asset) return null;

  const context = ImageManipulator.manipulate(asset.uri);
  const { width, height } = asset;
  // Some platforms ignore the crop aspect, so make it square here as well.
  if (width > 0 && height > 0 && width !== height) {
    const side = Math.min(width, height);
    context.crop({ originX: Math.round((width - side) / 2), originY: Math.round((height - side) / 2), width: side, height: side });
  }
  const side = width > 0 && height > 0 ? Math.min(width, height) : SIDE;
  context.resize({ width: Math.max(64, Math.min(SIDE, side)) });
  const image = await context.renderAsync();
  const saved = await image.saveAsync({ format: SaveFormat.JPEG, compress: 0.82, base64: true });
  if (!saved.base64) throw new Error('The photo could not be prepared.');
  return { uri: saved.uri, base64: saved.base64.replace(/^data:image\/\w+;base64,/, '') };
}

/**
 * Instagram's feed limits: anything taller than 4:5 or wider than 1.91:1 is
 * centre-cropped to that bound; everything in between keeps its own shape.
 */
export const PHOTO_RATIO = { min: 4 / 5, max: 1.91 } as const;
export const clampPhotoRatio = (ratio: number): number => Math.min(PHOTO_RATIO.max, Math.max(PHOTO_RATIO.min, ratio));

/** Width of an uploaded event photo, as on Instagram (1080 × up to 1350). */
const EVENT_WIDTH = 1080;
/** The API refuses photos above 700 KB; stay under it with some margin. */
const EVENT_MAX_BYTES = 650 * 1024;

/**
 * Choose an event photo and keep its shape, Instagram-style. The native
 * editor is not used: on iOS it can only crop square. EXIF is removed
 * before upload.
 */
export async function pickEventPhoto(): Promise<PickedPhoto | null> {
  const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: false, quality: 1, exif: false });
  const asset = result.canceled ? null : result.assets[0];
  if (!asset) return null;

  const context = ImageManipulator.manipulate(asset.uri);
  const width = asset.width || EVENT_WIDTH;
  const height = asset.height || EVENT_WIDTH;
  const ratio = width / height;
  const target = clampPhotoRatio(ratio);
  if (ratio < target) {
    // Taller than 4:5: trim top and bottom.
    const h = Math.round(width / target);
    context.crop({ originX: 0, originY: Math.round((height - h) / 2), width, height: h });
  } else if (ratio > target) {
    // Wider than 1.91:1: trim the sides.
    const w = Math.round(height * target);
    context.crop({ originX: Math.round((width - w) / 2), originY: 0, width: w, height });
  }
  context.resize({ width: Math.min(EVENT_WIDTH, width) });
  const image = await context.renderAsync();
  for (const compress of [0.82, 0.7, 0.55]) {
    const saved = await image.saveAsync({ format: SaveFormat.JPEG, compress, base64: true });
    if (!saved.base64) throw new Error('The photo could not be prepared.');
    const base64 = saved.base64.replace(/^data:image\/\w+;base64,/, '');
    if (base64.length * 0.75 <= EVENT_MAX_BYTES || compress === 0.55) return { uri: saved.uri, base64 };
  }
  return null;
}
