const { withAndroidManifest } = require('expo/config-plugins');

module.exports = function withAscensisActivity(config) {
  return withAndroidManifest(config, (modConfig) => {
    const application = modConfig.modResults.manifest.application?.[0];
    if (!application) return modConfig;
    application.service = application.service ?? [];
    const existing = application.service.find((service) => service.$?.['android:name'] === '.AscensisActivityService');
    if (!existing) {
      application.service.push({
        $: {
          'android:name': '.AscensisActivityService',
          'android:exported': 'false',
          'android:foregroundServiceType': 'health',
          'android:stopWithTask': 'false',
        },
      });
    }
    return modConfig;
  });
};
