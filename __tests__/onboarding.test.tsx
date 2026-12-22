import React from 'react';
import { act, fireEvent, waitFor } from '@testing-library/react-native';
import RawStorage from '@react-native-async-storage/async-storage/jest/async-storage-mock';

// O expo-router precisa do módulo nativo do Expo, que não existe no jest.
jest.mock('expo-modules-core', () => {
  class EventEmitter { addListener() { return { remove() {} }; } removeAllListeners() {} emit() {} }
  return { EventEmitter, NativeModule: EventEmitter, SharedObject: EventEmitter, Platform: { OS: 'android', select: (o: any) => o.android ?? o.native ?? o.default },
    requireNativeModule: () => new Proxy({}, { get: () => () => undefined }), requireOptionalNativeModule: () => null, requireNativeViewManager: () => 'View',
    UnavailabilityError: Error, CodedError: Error, createPermissionHook: () => () => [null] };
});
jest.mock('expo', () => ({ requireOptionalNativeModule: () => null, requireNativeModule: () => ({}), isRunningInExpoGo: () => false }));
jest.mock('expo-constants', () => ({ __esModule: true, default: { expoConfig: {} }, ExecutionEnvironment: {} }));
jest.mock('expo-linking', () => ({ createURL: (p: string) => 'horizonte://' + p, parse: () => ({}), getLinkingURL: () => null, addEventListener: () => ({ remove() {} }), resolveScheme: () => 'horizonte', collectManifestSchemes: () => [] }));
jest.mock('expo-secure-store', () => ({ getItemAsync: async () => null, setItemAsync: async () => undefined, deleteItemAsync: async () => undefined }));
// Mesmo caminho do celular: o app grava pelo armazenamento ligado à nuvem.
jest.mock('@react-native-async-storage/async-storage', () => {
  const raw = require('@react-native-async-storage/async-storage/jest/async-storage-mock');
  const { createCloudSync } = require('../lib/cloudSync');
  const sync = createCloudSync(raw, { enabled: async () => false });
  return { ...raw, __sync: sync, setItem: (k: string, v: string) => sync.write(() => raw.setItem(k, v), { set: [k] }), multiRemove: (ks: string[]) => sync.write(() => raw.multiRemove(ks), { remove: ks }) };
});
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('../components/DesktopShell', () => ({ DesktopShell: () => { const { Text } = require('react-native'); return <Text>TELA PRINCIPAL</Text>; } }));

const { renderRouter } = require('expo-router/testing-library');
const { Stack } = require('expo-router');
const { StoreProvider } = require('../context/StoreContext');
const { ThemeProvider } = require('../context/ThemeContext');

const Home = require('../app/index').default;
const Onboarding = require('../app/onboarding').default;

const cloudSync = require('@react-native-async-storage/async-storage').__sync;
let reload: () => Promise<unknown>;
const Probe = () => { reload = require('../context/StoreContext').useStoreContext().reloadData; return null; };
const Root = () => <ThemeProvider><StoreProvider><Probe /><Stack screenOptions={{ headerShown: false }} /></StoreProvider></ThemeProvider>;

async function openLastStep() {
  const view = renderRouter({ _layout: Root, index: Home, onboarding: Onboarding }, { initialUrl: '/' });
  await waitFor(() => expect(view.getByText('Próximo')).toBeTruthy());
  for (let i = 0; i < 3; i++) fireEvent.press(view.getByText('Próximo'));
  return view;
}
beforeEach(() => RawStorage.clear());

it('Começar leva à tela principal e grava que as boas-vindas foram vistas', async () => {
  const view = await openLastStep();
  await act(async () => { fireEvent.press(view.getByText('Começar')); });
  await waitFor(() => expect(view.getByText('TELA PRINCIPAL')).toBeTruthy());
  await waitFor(async () => expect(await RawStorage.getItem('@horizonte:onboarding')).toBe('true'));
}, 40000);

it('Começar não espera um download da nuvem em andamento', async () => {
  const view = await openLastStep();
  let release = () => {};
  void cloudSync.enqueue(() => new Promise<void>(resolve => { release = resolve; }));
  try {
    await act(async () => { fireEvent.press(view.getByText('Começar')); });
    expect(view.queryByText('TELA PRINCIPAL')).toBeTruthy();
  } finally { await act(async () => { release(); }); }
  await waitFor(async () => expect(await RawStorage.getItem('@horizonte:onboarding')).toBe('true'));
}, 40000);

it('recarregar os dados antes de a gravação terminar não traz as boas-vindas de volta', async () => {
  const view = await openLastStep();
  let release = () => {};
  void cloudSync.enqueue(() => new Promise<void>(resolve => { release = resolve; }));
  let reloading: Promise<unknown> = Promise.resolve();
  await act(async () => { fireEvent.press(view.getByText('Começar')); reloading = reload(); });
  await act(async () => { release(); await reloading; });
  expect(view.queryByText('TELA PRINCIPAL')).toBeTruthy();
}, 40000);

it('Começar abre o app mesmo se a gravação falhar', async () => {
  const view = await openLastStep();
  const error = jest.spyOn(console, 'error').mockImplementation(() => undefined);
  (RawStorage.setItem as jest.Mock).mockRejectedValueOnce(new Error('disco cheio'));
  await act(async () => { fireEvent.press(view.getByText('Começar')); });
  expect(view.queryByText('TELA PRINCIPAL')).toBeTruthy();
  error.mockRestore();
}, 40000);
