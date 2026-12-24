const path = require('node:path');
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);
const webShim = path.resolve(__dirname, 'lib/serverStorage.ts');
const nativeShim = path.resolve(__dirname, 'lib/syncedStorage.ts');

// Web (PC): o armazenamento vai ao servidor local em vez do localStorage do navegador.
// Celular: AsyncStorage real com espelho na nuvem (lib/syncedStorage.ts). O shim importa o módulo real
// por um nome só dele ('raw-async-storage'). Não decidir pelo arquivo de origem: o Metro guarda a resolução
// por PASTA + nome, e todos os arquivos de lib/ acabavam com o mesmo destino, conforme a ordem de leitura
// (ou gravavam sem sincronizar, ou o shim importava a si mesmo).
const REAL_STORAGE = '@react-native-async-storage/async-storage';
config.resolver.resolveRequest = (context, moduleName, platform) => {
  if (moduleName === 'raw-async-storage') return context.resolveRequest(context, REAL_STORAGE, platform);
  if (moduleName === REAL_STORAGE) {
    // antes: if (context.originModulePath !== nativeShim) return { type: 'sourceFile', filePath: nativeShim };
    return { type: 'sourceFile', filePath: platform === 'web' ? webShim : nativeShim };
  }
  return context.resolveRequest(context, moduleName, platform);
};

module.exports = config;
