// Adds the Ascensis Wear OS app (apps/mobile/wear) to the generated Android build.
//
// `android/` is regenerated on every prebuild, so the watch module lives outside
// it and is included by path. The watch app must have the phone app's
// application id (and signing key) for the Wearable Data Layer to connect them,
// so the id is passed from the Expo config through gradle.properties.
//
// Build the watch app with `./gradlew :wear:assembleDebug` in `android/`.
const { withGradleProperties, withSettingsGradle } = require('expo/config-plugins');

const MARKER = '// @ascensis/wear';

function withWearSettings(config) {
  return withSettingsGradle(config, (cfg) => {
    if (!cfg.modResults.contents.includes(MARKER)) {
      cfg.modResults.contents += `
${MARKER}
include ':wear'
project(':wear').projectDir = new File(rootDir, '../wear')
`;
    }
    return cfg;
  });
}

function withWearProperties(config) {
  return withGradleProperties(config, (cfg) => {
    const pkg = config.android?.package;
    if (!pkg) throw new Error('withWearApp: android.package must be set; the watch app shares it.');
    // Play needs every artifact in a release to have its own version code: the watch app sits above the phone's.
    const phoneCode = Number(config.android?.versionCode ?? 1);
    const values = {
      'ascensis.wear.applicationId': pkg,
      'ascensis.wear.versionName': config.version ?? '1.0.0',
      'ascensis.wear.versionCode': String(1_000_000 + phoneCode),
    };
    cfg.modResults = cfg.modResults.filter((item) => !(item.type === 'property' && item.key in values));
    for (const [key, value] of Object.entries(values)) cfg.modResults.push({ type: 'property', key, value });
    return cfg;
  });
}

module.exports = function withWearApp(config) {
  return withWearProperties(withWearSettings(config));
};
