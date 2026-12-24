module.exports = {
  preset: 'react-native',
  // Mesmo desvio do metro.config.js: este nome leva ao AsyncStorage real.
  moduleNameMapper: { '^raw-async-storage$': '@react-native-async-storage/async-storage' },
  transformIgnorePatterns: [
    'node_modules/(?!((jest-)?react-native|@react-native(-community)?)|expo(nent)?|@expo(nent)?/.*|@expo-google-fonts/.*|react-navigation|@react-navigation/.*|@sentry/react-native|native-base|react-native-svg)',
  ],
};