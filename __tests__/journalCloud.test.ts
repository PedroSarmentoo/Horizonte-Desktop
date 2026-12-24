// Diários de gravação são deste aparelho: não podem passar pela nuvem nem desfazer lançamentos de outro.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createCloudSync, STATE_KEY } from '../lib/cloudSync';
import { commitLedger, recoverLedgerWrite } from '../lib/ledgerStorage';

const mockRaw = (() => {
  const data: Record<string, string> = {};
  return {
    data,
    async getItem(k: string) { return k in data ? data[k] : null; },
    async setItem(k: string, v: string) { data[k] = v; },
    async removeItem(k: string) { delete data[k]; },
    async getAllKeys() { return Object.keys(data); },
    async multiGet(keys: readonly string[]) { return keys.map(k => [k, k in data ? data[k] : null] as [string, string | null]); },
    async multiSet(pairs: [string, string][]) { for (const [k, v] of pairs) data[k] = v; },
    async multiRemove(keys: string[]) { for (const k of keys) delete data[k]; },
  };
})();
const mockHolder: { sync: any } = { sync: null };
// Mesmo comportamento de lib/syncedStorage.ts.
jest.mock('@react-native-async-storage/async-storage', () => ({
  __esModule: true,
  default: {
    getItem: (k: string) => mockRaw.getItem(k),
    multiGet: (keys: string[]) => mockRaw.multiGet(keys),
    setItem: (k: string, v: string) => mockHolder.sync.write(() => mockRaw.setItem(k, v), { set: [k] }),
    removeItem: (k: string) => mockHolder.sync.write(() => mockRaw.removeItem(k), { remove: [k] }),
    multiSet: (p: [string, string][]) => mockHolder.sync.write(() => mockRaw.multiSet(p), { set: p.map(([k]) => k) }),
    multiRemove: (keys: string[]) => mockHolder.sync.write(() => mockRaw.multiRemove(keys), { remove: keys }),
  },
}));
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { createStorage } = require('../server/storage');

const TX = '@horizonte:transactions';
const ACC = '@horizonte:accounts';
const JOURNAL = '@horizonte:ledger_journal';
const list = (...ids: string[]) => JSON.stringify(ids.map(id => ({ id })));
const journal = (before: string, after: string) => JSON.stringify({ previous: [[TX, before], [ACC, '[]']], next: [[TX, after], [ACC, '[]']] });
const wait = (ms: number) => new Promise(r => setTimeout(r, ms));
const ids = () => JSON.parse(mockRaw.data[TX]).map((t: any) => t.id);

function seedCloud() {
  const rows = new Map([[TX, { value: list('base'), version: 1 }], [ACC, { value: '[]', version: 1 }]]);
  return {
    rows,
    async fetchAll() { return [...rows].map(([key, r]) => ({ key, ...r })); },
    async put(key: string, value: string, expected: number) {
      if ((rows.get(key)?.version ?? 0) !== expected) throw Object.assign(new Error('conflito'), { kind: 'conflict' });
      rows.set(key, { value, version: expected + 1 }); return expected + 1;
    },
    async remove(key: string) { rows.delete(key); },
  };
}
const phone = (cloud: any) => createCloudSync(mockRaw as any, { ...cloud, enabled: async () => true }, { pushDelay: 0 });
const tempDir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'hz-'));
const pcOn = (dir: string, cloud: any) => createStorage(dir, { cloud: { ...cloud, enabled: () => true } });
beforeEach(() => { for (const k of Object.keys(mockRaw.data)) delete mockRaw.data[k]; });

it('celular: diário deixado na nuvem pelo PC não desfaz o lançamento, que chega à nuvem', async () => {
  const cloud = seedCloud(); mockHolder.sync = phone(cloud);
  await mockHolder.sync.sync();
  cloud.rows.set(JOURNAL, { value: journal(list('base'), list('pc', 'base')), version: 1 });
  await commitLedger([{ id: 'cel' }, { id: 'base' }] as any, []);
  await mockHolder.sync.sync();
  await recoverLedgerWrite(); // o que recarregar os dados faz
  await wait(20); await mockHolder.sync.sync();
  expect(ids()).toEqual(['cel', 'base']);
  expect(cloud.rows.get(TX)?.value).toBe(list('cel', 'base'));
});

it('PC: o diário nunca sobe, mesmo se o app fechar no meio da gravação', async () => {
  const cloud = seedCloud(); const dir = tempDir(); const pc = pcOn(dir, cloud);
  await pc.sync();
  await pc.apply({ set: [[JOURNAL, journal(list('base'), list('pc', 'base'))]] });
  await wait(20); await pc.sync();
  expect(cloud.rows.has(JOURNAL)).toBe(false);
  expect(pc.readAll()[JOURNAL]).toBeDefined(); // segue no PC para recuperar
  await pc.apply({ remove: [JOURNAL] });
  expect(pc.cloudStatus().pending).toBe(0);
});

it('PC: ignora o diário que outro aparelho deixou na nuvem', async () => {
  const cloud = seedCloud(); const pc = pcOn(tempDir(), cloud);
  cloud.rows.set(JOURNAL, { value: journal(list('velho'), list('novo')), version: 1 });
  await pc.sync();
  expect(pc.readAll()[JOURNAL]).toBeUndefined();
});

it('celular: ao atualizar o app, descarta o diário já baixado de outro aparelho', async () => {
  Object.assign(mockRaw.data, { [TX]: list('cel', 'base'), [ACC]: '[]', [JOURNAL]: journal(list('base'), list('pc', 'base')) });
  mockRaw.data[STATE_KEY] = JSON.stringify({ versions: { [TX]: 1, [ACC]: 1, [JOURNAL]: 4 }, dirty: { [TX]: 'set' }, conflicts: [JOURNAL] });
  mockHolder.sync = phone(seedCloud());
  await mockHolder.sync.prepare();
  await recoverLedgerWrite();
  expect(ids()).toEqual(['cel', 'base']);
  expect(JSON.parse(mockRaw.data[STATE_KEY])).toEqual({ versions: { [TX]: 1, [ACC]: 1 }, dirty: { [TX]: 'set' }, conflicts: [] });
});

it('PC: ao atualizar o app, descarta o diário já baixado e mantém os dados', () => {
  const dir = tempDir();
  fs.writeFileSync(path.join(dir, 'horizonte.json'), JSON.stringify({ [TX]: list('a'), [JOURNAL]: 'x' }));
  fs.writeFileSync(path.join(dir, 'cloud-state.json'), JSON.stringify({ versions: { [TX]: 1, [JOURNAL]: 2 }, dirty: {}, conflicts: [] }));
  const pc = pcOn(dir, seedCloud());
  expect(pc.readAll()).toEqual({ [TX]: list('a') });
  expect(JSON.parse(fs.readFileSync(path.join(dir, 'cloud-state.json'), 'utf8')).versions).toEqual({ [TX]: 1 });
});

it('diário deste aparelho continua desfazendo uma gravação interrompida', async () => {
  // Só os lançamentos foram gravados; as contas ainda são as antigas.
  const next = [[TX, list('novo', 'base')], [ACC, '[{"id":"c"}]']];
  Object.assign(mockRaw.data, { [TX]: list('novo', 'base'), [ACC]: '[]', [JOURNAL]: JSON.stringify({ previous: [[TX, list('base')], [ACC, '[]']], next }) });
  mockHolder.sync = phone(seedCloud());
  await mockHolder.sync.prepare();
  await recoverLedgerWrite();
  expect(ids()).toEqual(['base']);
  expect(JOURNAL in mockRaw.data).toBe(false);
});
