const path = require('node:path');
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);
const webShim = path.resolve(__dirname, 'lib/serverStorage.ts');
const nativeShim = path.resolve(__dirname, 'lib/syncedStorage.ts');

// Web (PC): o armazenamento vai ao servidor local em vez do localStorage do navegador.
// Celular: AsyncStorage real com espelho na nuvem (lib/syncedStorage.ts); o próprio shim
// importa o módulo real, então não é redirecionado de volta para si mesmo.
config.resolver.resolveRequest = (context, moduleName, platform) => {
  if (moduleName === '@react-native-async-storage/async-storage') {
    if (platform === 'web') return { type: 'sourceFile', filePath: webShim };
    if (context.originModulePath !== nativeShim) return { type: 'sourceFile', filePath: nativeShim };
  }
  return context.resolveRequest(context, moduleName, platform);
};

module.exports = config;
