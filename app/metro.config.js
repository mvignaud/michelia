// Metro avec les identifiants de débogage Sentry (erreurs lisibles malgré le code compacté).
const { getSentryExpoConfig } = require('@sentry/react-native/metro');

module.exports = getSentryExpoConfig(__dirname);
