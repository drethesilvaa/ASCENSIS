const { withAndroidManifest } = require('expo/config-plugins');

/**
 * Hardware Android would otherwise infer as required, hiding the app on Google
 * Play from devices without it:
 * - `orientation: "portrait"` implies `android.hardware.screen.portrait` (some
 *   tablets, Chromebooks and XR devices).
 * - the location permissions imply `android.hardware.location(.gps|.network)`
 *   (tablets without GPS). GPS is only used for live distance sessions; the rest
 *   of the app works without it.
 * Marking them optional keeps the behaviour without excluding those devices.
 */
const OPTIONAL = [
  'android.hardware.screen.portrait',
  'android.hardware.location',
  'android.hardware.location.gps',
  'android.hardware.location.network',
];

module.exports = function withOptionalPortrait(config) {
  return withAndroidManifest(config, (mod) => {
    const manifest = mod.modResults.manifest;
    const features = (manifest['uses-feature'] = manifest['uses-feature'] ?? []);
    for (const name of OPTIONAL) {
      const existing = features.find((f) => f.$?.['android:name'] === name);
      if (existing) existing.$['android:required'] = 'false';
      else features.push({ $: { 'android:name': name, 'android:required': 'false' } });
    }
    return mod;
  });
};
