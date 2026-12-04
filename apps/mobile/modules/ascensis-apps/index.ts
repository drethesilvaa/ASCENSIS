import { requireOptionalNativeModule } from 'expo';
import { Linking } from 'react-native';

interface Native {
  installed(packageNames: string[]): string[];
  open(packageName: string): boolean;
}

/** Android only, and absent from builds made before the setup guide: everything then falls back to the Play Store. */
const native = requireOptionalNativeModule<Native>('AscensisApps');

export const installedApps = (packageNames: string[]): string[] => native?.installed(packageNames) ?? [];

export async function openStore(packageName: string): Promise<void> {
  await Linking.openURL(`market://details?id=${packageName}`).catch(() => Linking.openURL(`https://play.google.com/store/apps/details?id=${packageName}`));
}

/** Open the app, or its Play Store page when it is not installed. */
export async function openApp(packageName: string): Promise<void> {
  if (!native?.open(packageName)) await openStore(packageName);
}
