const path = require('node:path');
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);
const shim = path.resolve(__dirname, 'lib/serverStorage.ts');

// App só para PC: o armazenamento vai ao servidor local em vez do localStorage do navegador.
config.resolver.resolveRequest = (context, moduleName, platform) => {
  if (moduleName === '@react-native-async-storage/async-storage') return { type: 'sourceFile', filePath: shim };
  return context.resolveRequest(context, moduleName, platform);
};

module.exports = config;
