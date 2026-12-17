// Armazenamento do app no celular: AsyncStorage de verdade + espelho na nuvem (lib/cloudSync.ts).
// O metro.config.js usa este módulo no lugar de '@react-native-async-storage/async-storage'
// nas plataformas nativas; o import abaixo (feito a partir deste arquivo) vai ao módulo real.
import RawAsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { AppState } from 'react-native';
import { CloudConfig, ConfigStore, createCloudClient } from './cloudClient';
import { createCloudSync, isReserved } from './cloudSync';

const CONFIG_KEY = 'horizonte_cloud_session';

const configStore: ConfigStore = {
  async get() {
    try { const text = await SecureStore.getItemAsync(CONFIG_KEY); return text ? (JSON.parse(text) as CloudConfig) : null; }
    catch { return null; }
  },
  async set(config) {
    if (config) await SecureStore.setItemAsync(CONFIG_KEY, JSON.stringify(config));
    else await SecureStore.deleteItemAsync(CONFIG_KEY);
  },
};

export const cloudClient = createCloudClient(configStore);
export const cloudSync = createCloudSync(RawAsyncStorage, cloudClient);

const visible = (keys: readonly string[]) => keys.filter(key => !isReserved(key));

// As gravações passam pela mesma fila da sincronização, para nunca se cruzarem com um download.
const AsyncStorage = {
  getItem: (key: string) => RawAsyncStorage.getItem(key),
  async getAllKeys() { return visible(await RawAsyncStorage.getAllKeys()); },
  multiGet: (keys: readonly string[]) => RawAsyncStorage.multiGet(keys),
  setItem: (key: string, value: string) => cloudSync.enqueue(() => RawAsyncStorage.setItem(key, value)).then(() => cloudSync.track({ set: [key] })),
  removeItem: (key: string) => cloudSync.enqueue(() => RawAsyncStorage.removeItem(key)).then(() => cloudSync.track({ remove: [key] })),
  multiSet: (pairs: readonly (readonly [string, string])[]) => cloudSync.enqueue(() => RawAsyncStorage.multiSet(pairs.map(([k, v]) => [k, v] as [string, string]))).then(() => cloudSync.track({ set: pairs.map(([k]) => k) })),
  multiRemove: (keys: readonly string[]) => cloudSync.enqueue(() => RawAsyncStorage.multiRemove([...keys])).then(() => cloudSync.track({ remove: keys })),
  async clear() {
    const keys = visible(await RawAsyncStorage.getAllKeys());
    await cloudSync.enqueue(() => RawAsyncStorage.multiRemove(keys));
    await cloudSync.track({ remove: keys });
  },
};

/** Sincroniza ao abrir o app e sempre que ele volta ao primeiro plano. */
export function startAutoSync(syncNow = true) {
  if (syncNow) void cloudSync.sync();
  const subscription = AppState.addEventListener('change', state => { if (state === 'active') void cloudSync.sync(); });
  return () => subscription.remove();
}

export default AsyncStorage;
