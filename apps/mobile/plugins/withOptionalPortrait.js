const { withAndroidManifest } = require('expo/config-plugins');

/**
 * `orientation: "portrait"` makes Android infer a required
 * `android.hardware.screen.portrait` feature, which hides the app on Google
 * Play from some tablets, Chromebooks and XR devices. Marking it optional
 * keeps portrait as the preferred orientation without excluding them.
 */
module.exports = function withOptionalPortrait(config) {
  return withAndroidManifest(config, (mod) => {
    const manifest = mod.modResults.manifest;
    const features = (manifest['uses-feature'] = manifest['uses-feature'] ?? []);
    const name = 'android.hardware.screen.portrait';
    const existing = features.find((f) => f.$?.['android:name'] === name);
    if (existing) existing.$['android:required'] = 'false';
    else features.push({ $: { 'android:name': name, 'android:required': 'false' } });
    return mod;
  });
};
