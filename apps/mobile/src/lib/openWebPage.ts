import { requireOptionalNativeModule } from 'expo';
import { Linking } from 'react-native';
import { tr } from '@/lib/i18n';
import { dialog } from '@/lib/dialog';

/**
 * Open one of our web pages (privacy policy, terms, support) inside the app.
 * `Linking.openURL` hands https links to the default browser, and iOS refuses
 * that on some devices (seen on App Review's device), so the in-app browser
 * comes first and the system browser is only the fallback. Never throws.
 */
export async function openWebPage(url: string): Promise<void> {
  // Builds made before expo-web-browser was added lack the native module.
  if (requireOptionalNativeModule('ExpoWebBrowser')) {
    try {
      const WebBrowser = await import('expo-web-browser');
      await WebBrowser.openBrowserAsync(url, { presentationStyle: WebBrowser.WebBrowserPresentationStyle.PAGE_SHEET });
      return;
    } catch {
      // Fall through to the system browser.
    }
  }
  try {
    await Linking.openURL(url);
  } catch {
    dialog.alert(tr('Could not open the link'), url);
  }
}
