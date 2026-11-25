import { requireOptionalNativeModule } from 'expo';
import type { RefObject } from 'react';
import { type HostInstance, Platform, Share, TurboModuleRegistry } from 'react-native';
import { tr } from '@/lib/i18n';

/**
 * Turning a view into an image and handing it to the share sheet.
 *
 * Both native modules arrived after the first builds. An over-the-air update
 * can land on a binary without them, so check before use and hide the share
 * button instead of crashing.
 */
export const canShareImages: boolean = Platform.OS !== 'web'
  && !!TurboModuleRegistry.get('RNViewShot')
  && (Platform.OS === 'ios' || !!requireOptionalNativeModule('ExpoSharing'));

/** Pixel size of each format: Instagram's story (9:16) and portrait post (4:5). */
export const SHARE_FORMATS = {
  story: { width: 1080, height: 1920 },
  post: { width: 1080, height: 1350 },
} as const;
export type ShareFormat = keyof typeof SHARE_FORMATS;

/**
 * The sticker (only the stats, on a clear background) goes to the clipboard,
 * to paste over your own photo in an Instagram story. The clipboard module
 * arrived in a later build, so it is checked like the others.
 */
export const canCopySticker: boolean = canShareImages && !!requireOptionalNativeModule('ExpoClipboard');

/** Pixel width of the sticker; its height follows the drawn view. */
const STICKER_WIDTH = 1080;

async function captureSticker(ref: RefObject<HostInstance | null>, size: { width: number; height: number }, result: 'base64' | 'tmpfile') {
  const { captureRef } = await import('react-native-view-shot');
  // PNG keeps the transparency; JPEG would paint it black.
  return captureRef(ref, { format: 'png', result, width: STICKER_WIDTH, height: Math.round(STICKER_WIDTH * (size.height / size.width)) });
}

/** Copy the sticker to the clipboard, ready to paste into a story. */
export async function copyViewAsSticker(ref: RefObject<HostInstance | null>, size: { width: number; height: number }): Promise<void> {
  const base64 = await captureSticker(ref, size, 'base64');
  const Clipboard = await import('expo-clipboard');
  await Clipboard.setImageAsync(base64);
}

/** Hand the sticker to the share sheet as a PNG (to save it, or for apps that take stickers). */
export async function shareViewAsSticker(ref: RefObject<HostInstance | null>, size: { width: number; height: number }): Promise<'shared' | 'dismissed'> {
  const uri = await captureSticker(ref, size, 'tmpfile');
  const fileUri = uri.startsWith('file://') ? uri : `file://${uri}`;
  if (Platform.OS === 'ios') {
    const result = await Share.share({ url: fileUri });
    return result.action === Share.dismissedAction ? 'dismissed' : 'shared';
  }
  const Sharing = await import('expo-sharing');
  await Sharing.shareAsync(fileUri, { mimeType: 'image/png', dialogTitle: tr('Share your session'), UTI: 'public.png' });
  return 'shared';
}

/** Snapshot a view at the format's full resolution and open the system share sheet. */
export async function shareViewAsImage(ref: RefObject<HostInstance | null>, format: ShareFormat, message: string): Promise<'shared' | 'dismissed'> {
  const { captureRef } = await import('react-native-view-shot');
  const { width, height } = SHARE_FORMATS[format];
  const uri = await captureRef(ref, { format: 'jpg', quality: 0.92, result: 'tmpfile', width, height });
  const fileUri = uri.startsWith('file://') ? uri : `file://${uri}`;

  if (Platform.OS === 'ios') {
    // The iOS sheet takes the image and a caption together. Instagram keeps the
    // image; messaging apps keep both.
    const result = await Share.share({ url: fileUri, message });
    return result.action === Share.dismissedAction ? 'dismissed' : 'shared';
  }
  // Android's built-in Share only sends text, so files go through expo-sharing.
  const Sharing = await import('expo-sharing');
  await Sharing.shareAsync(fileUri, { mimeType: 'image/jpeg', dialogTitle: tr('Share your session'), UTI: 'public.jpeg' });
  return 'shared';
}
