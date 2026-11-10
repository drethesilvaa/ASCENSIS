// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

module.exports = defineConfig([
  expoConfig,
  {
    // Stated explicitly: the React plugin's version auto-detection does not run under ESLint 10.
    settings: { react: { version: '19.3' } },
  },
  {
    ignores: ['dist/*', '.expo/*', 'ios/*', 'android/*'],
  },
]);
