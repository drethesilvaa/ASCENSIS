// Sentry's Metro config adds debug ids to the JS bundle so uploaded source maps match crash reports.
// It wraps Expo's default config, which already handles this pnpm monorepo.
const { getSentryExpoConfig } = require('@sentry/react-native/metro');

module.exports = getSentryExpoConfig(__dirname);
