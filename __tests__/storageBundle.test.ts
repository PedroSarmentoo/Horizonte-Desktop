// O destino do armazenamento não pode depender de qual arquivo importa: o Metro guarda a resolução por pasta.
import path from 'node:path';
import { createCloudSync, STATE_KEY } from '../lib/cloudSync';
jest.mock('expo/metro-config', () => ({ getDefaultConfig: () => ({ resolver: {} }) }));
const config = require('../metro.config.js');
const REAL = '@react-native-async-storage/async-storage';
const root = path.resolve(__dirname, '..');
const resolve = (from: string, name: string, platform: string) => config.resolver.resolveRequest(
  { originModulePath: path.join(root, from), resolveRequest: (_: unknown, n: string) => ({ type: 'real', name: n }) }, name, platform);

it('no celular todos usam o armazenamento sincronizado, e só o nome próprio leva ao real', () => {
  for (const from of ['lib/syncedStorage.ts', 'lib/ledgerStorage.ts', 'lib/receivables.ts', 'hooks/useStore.ts'])
    expect(resolve(from, REAL, 'android')).toEqual({ type: 'sourceFile', filePath: path.join(root, 'lib', 'syncedStorage.ts') });
  expect(resolve('lib/syncedStorage.ts', 'raw-async-storage', 'android')).toEqual({ type: 'real', name: REAL });
  expect(resolve('lib/ledgerStorage.ts', REAL, 'web')).toEqual({ type: 'sourceFile', filePath: path.join(root, 'lib', 'serverStorage.ts') });
});

it('lançamento gravado sem marca de pendente é enviado, não apagado', async () => {
  const TX = '@horizonte:transactions';
  const data: Record<string, string> = { [TX]: '[{"id":"cel"},{"id":"a"}]', [STATE_KEY]: JSON.stringify({ versions: { [TX]: 5 }, dirty: {}, conflicts: [] }) };
  const raw: any = { getItem: async (k: string) => data[k] ?? null, setItem: async (k: string, v: string) => { data[k] = v; }, removeItem: async (k: string) => { delete data[k]; }, getAllKeys: async () => Object.keys(data), multiGet: async (ks: string[]) => ks.map(k => [k, data[k] ?? null]) };
  const row = { value: '[{"id":"a"}]', version: 5 };
  const cloud: any = { enabled: async () => true, fetchAll: async () => [{ key: TX, ...row }], put: async (_: string, v: string, e: number) => { row.value = v; return (row.version = e + 1); }, remove: async () => undefined };
  await createCloudSync(raw, cloud).sync();
  expect(JSON.parse(data[TX]).map((t: any) => t.id)).toEqual(['cel', 'a']);
  expect(row).toEqual({ value: data[TX], version: 6 });
});
