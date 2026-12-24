// Celular e PC criando, editando e excluindo ao mesmo tempo, com rede lenta e telas desatualizadas:
// no fim os três lados têm a mesma lista, nada criado some e nada excluído volta.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createCloudSync } from '../lib/cloudSync';
import { commitLedger, recoverLedgerWrite } from '../lib/ledgerStorage';

const mockRaw = (() => {
  const data: Record<string, string> = {};
  const lag = () => new Promise(r => setTimeout(r, Math.random() * 2));
  return {
    data,
    async getItem(k: string) { await lag(); return k in data ? data[k] : null; },
    async setItem(k: string, v: string) { await lag(); data[k] = v; },
    async removeItem(k: string) { await lag(); delete data[k]; },
    async getAllKeys() { return Object.keys(data); },
    async multiGet(keys: readonly string[]) { await lag(); return keys.map(k => [k, k in data ? data[k] : null] as [string, string | null]); },
    async multiSet(pairs: [string, string][]) { await lag(); for (const [k, v] of pairs) data[k] = v; },
    async multiRemove(keys: string[]) { await lag(); for (const k of keys) delete data[k]; },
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
const wait = (ms: number) => new Promise(r => setTimeout(r, ms));

type Tx = { id: string; amount: number };
const RUNS = Number(process.env.SIM_RUNS) || 10;
const FIRST = Number(process.env.SIM_SEED) || 1;
const UNSAFE = process.env.SIM_UNSAFE === '1'; // sem a proteção contra tela desatualizada: tem que perder dados
const accountsFor = (txs: Tx[]) => [{ id: 'principal', balance: txs.reduce((s, t) => s + t.amount, 0) }, { id: 'outra', balance: 0 }];

async function run(seed: number) {
  let n = seed; const rnd = () => { n = (n * 1103515245 + 12345) & 0x7fffffff; return n / 0x7fffffff; };
  const net = () => wait(rnd() * 8);
  for (const k of Object.keys(mockRaw.data)) delete mockRaw.data[k];
  const first: Tx[] = Array.from({ length: 12 }, (_, i) => ({ id: 'b' + i, amount: 1 }));
  const rows = new Map<string, { value: string; version: number }>([
    [TX, { value: JSON.stringify(first), version: 1 }], [ACC, { value: JSON.stringify(accountsFor(first)), version: 1 }]]);
  const check = (key: string, expected: number) => { if ((rows.get(key)?.version ?? 0) !== expected) throw Object.assign(new Error('conflito'), { kind: 'conflict' }); };
  const cloud = {
    async fetchAll() { await net(); const r = [...rows].map(([key, x]) => ({ key, ...x })); await net(); return r; },
    async put(key: string, value: string, e: number) { await net(); check(key, e); rows.set(key, { value, version: e + 1 }); await net(); return e + 1; },
    async remove(key: string, e: number) { await net(); if (rows.has(key)) check(key, e); rows.delete(key); await net(); },
  };
  const makeQueue = () => { let q: Promise<any> = Promise.resolve(); return <T,>(f: () => Promise<T>) => { const r = q.then(f); q = r.catch(() => undefined); return r; }; };

  // PC: servidor de verdade; a tela tem lista própria e só recarrega quando percebe a revisão nova.
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hz-'));
  const pc = createStorage(dir, { cloud: { ...cloud, enabled: () => true } });
  await pc.sync();
  let cache: Record<string, string> = pc.readAll(), pcMem: Tx[] = JSON.parse(cache[TX]), revision = pc.cloudStatus().revision;
  const pcQueue = makeQueue();
  const post = async (change: any) => {
    const base = Object.fromEntries((change.set || []).filter(([k]: any) => k !== JOURNAL).map(([k]: any) => [k, cache[k]]));
    await wait(rnd() * 2); await pc.apply(UNSAFE ? change : { ...change, base });
    for (const [k, v] of change.set || []) cache[k] = v; for (const k of change.remove || []) delete cache[k];
  };
  const pcWrite = (f: (l: Tx[]) => Tx[]) => pcQueue(async () => {
    const next = f(pcMem), set = [[TX, JSON.stringify(next)], [ACC, JSON.stringify(accountsFor(next))]];
    await post({ set: [[JOURNAL, JSON.stringify({ previous: [[TX, cache[TX]], [ACC, cache[ACC]]], next: set })]] });
    await post({ set }); await post({ remove: [JOURNAL] }); pcMem = next;
  });
  const pcPoll = () => { const r = pc.cloudStatus().revision; if (r === revision) return Promise.resolve(); return pcQueue(async () => { cache = pc.readAll(); pcMem = JSON.parse(cache[TX]); revision = r; }); };

  // Celular: motor e diário de verdade; fila e lista em memória como em hooks/useStore.ts.
  const sync = createCloudSync(mockRaw as any, { ...cloud, enabled: async () => true } as any, { pushDelay: 3 });
  mockHolder.sync = sync; await sync.prepare(); await sync.sync();
  let mem: Tx[] = []; const queue = makeQueue();
  const reload = (before?: () => Promise<boolean>) => queue(async () => { if (before && !(await before())) return false; await recoverLedgerWrite(); mem = JSON.parse((await mockRaw.getItem(TX)) || '[]'); return true; });
  if (UNSAFE) sync.onRemoteChange(() => { void reload(); }); else sync.setGate(job => reload(job));
  await reload();
  const write = (f: (l: Tx[]) => Tx[]) => queue(async () => { const next = f(mem); await commitLedger(next as any, accountsFor(next) as any); mem = next; });

  const expected = new Map(first.map(t => [t.id, t.amount])); const jobs: Promise<any>[] = [];
  for (let i = 0; i < 12; i++) {
    const onPc = rnd() < 0.5, save = onPc ? pcWrite : write, a = rnd();
    // Cada lado mexe em itens antigos diferentes: não há conflito verdadeiro nesta simulação.
    const id = 'b' + ((Math.floor(rnd() * 6) * 2) + (onPc ? 0 : 1));
    if (a < 0.4) { const novo = { id: (onPc ? 'pc' : 'cel') + i, amount: 5 }; expected.set(novo.id, 5); jobs.push(save(l => [novo, ...l])); }
    else if (a < 0.55) { if (expected.has(id)) expected.set(id, 100 + i); jobs.push(save(l => l.map(t => t.id === id ? { ...t, amount: 100 + i } : t))); }
    else if (a < 0.7) { expected.delete(id); jobs.push(save(l => l.filter(t => t.id !== id))); }
    else if (a < 0.8) jobs.push(pcPoll()); else jobs.push(onPc ? pc.sync() : sync.sync());
    await wait(rnd() * 12);
  }
  await Promise.all(jobs);
  for (let k = 0; k < 3; k++) { await sync.sync(); await pc.sync(); await wait(6); }
  await pcPoll(); await reload();
  const show = (l: Tx[]) => l.map(t => `${t.id}=${t.amount}`).sort().join(' ');
  fs.rmSync(dir, { recursive: true, force: true });
  return {
    want: [...expected].map(([id, amount]) => `${id}=${amount}`).sort().join(' '),
    phone: show(mem), pc: show(pcMem), cloud: show(JSON.parse(rows.get(TX)!.value)),
    accounts: JSON.parse(rows.get(ACC)!.value).map((a: any) => a.id).join(), conflicts: [...sync.status().conflicts, ...pc.cloudStatus().conflicts],
  };
}

it(`${RUNS} rodadas terminam iguais no celular, no PC e na nuvem`, async () => {
  const bad: any[] = [];
  for (let i = 0; i < RUNS; i++) {
    const r = await run(FIRST + i);
    if (r.phone !== r.want || r.pc !== r.want || r.cloud !== r.want || r.conflicts.length || r.accounts !== 'principal,outra') bad.push({ seed: FIRST + i, ...r });
  }
  if (process.env.SIM_OUT) fs.writeFileSync(process.env.SIM_OUT, JSON.stringify({ RUNS, bad: bad.length, ex: bad.slice(0, 2) }, null, 1));
  expect(bad).toEqual([]);
}, 120000);
