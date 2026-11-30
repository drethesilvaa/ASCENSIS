/**
 * Ascensis for Apple Watch: records workouts with the watch's sensors and
 * mirrors them live to the iPhone app (HealthKit workout mirroring, watchOS 10+).
 * Generated into the Xcode project by @bacons/apple-targets on `expo prebuild`.
 *
 * @type {import('@bacons/apple-targets/app.plugin').ConfigFunction}
 */
module.exports = () => ({
  type: 'watch',
  name: 'AscensisWatchApp',
  displayName: 'Ascensis',
  bundleIdentifier: '.watchkitapp',
  deploymentTarget: '10.0',
  icon: '../../assets/images/icon.png',
  colors: { $accent: { color: '#D9B76A', darkColor: '#D9B76A' } },
  frameworks: ['SwiftUI', 'HealthKit', 'CoreLocation'],
  entitlements: {
    'com.apple.developer.healthkit': true,
  },
});
