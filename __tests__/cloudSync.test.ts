/** @jest-environment node */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
const { createStorage } = require('../server/storage');
const { createCloud, CloudError } = require('../server/cloud');

/** Nuvem falsa em memória, com a mesma regra de versão do supabase/schema.sql. */
function fakeCloud() {
  const rows = new Map<string, { value: string; version: number }>();
  const f = {
    rows, online: true,
    enabled: () => true,
    async fetchAll() { if (!f.online) throw new CloudError('offline', 'off'); return [...rows].map(([key, r]) => ({ key, ...r })); },
    async put(key: string, value: string, expected: number) {
      if (!f.online) throw new CloudError('offline', 'off');
      const cur = rows.get(key);
      if ((cur ? cur.version : 0) !== expected) throw new CloudError('conflict', 'conflito');
      const version = expected + 1; rows.set(key, { value, version }); return version;
    },
    async remove(key: string, expected: number) {
      if (!f.online) throw new CloudError('offline', 'off');
      const cur = rows.get(key);
      if (cur && cur.version !== expected) throw new CloudError('conflict', 'conflito');
      rows.delete(key);
    },
  };
  return f;
}

let dir: string;
beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'horizonte-nuvem-')); });
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));
const settle = () => new Promise(r => setTimeout(r, 20));

it('primeira sincronização envia os dados locais e faz backup antes', async () => {
  fs.writeFileSync(path.join(dir, 'horizonte.json'), JSON.stringify({ a: '1', b: '2' }));
  const cloud = fakeCloud();
  const s = createStorage(dir, { cloud });
  const st = await s.sync();
  expect(st.error).toBeNull();
  expect(cloud.rows.get('a')).toEqual({ value: '1', version: 1 });
  expect(st.pending).toBe(0);
  expect(fs.readdirSync(path.join(dir, 'backups')).some(n => n.startsWith('pre-nuvem-'))).toBe(true);
});

it('baixa da nuvem o que outro aparelho gravou', async () => {
  const cloud = fakeCloud();
  const s = createStorage(dir, { cloud });
  await s.apply({ set: [['a', '1']] }); await s.sync();
  cloud.rows.set('a', { value: '2', version: 2 }); cloud.rows.set('n', { value: 'novo', version: 1 });
  await s.sync();
  expect(s.readAll()).toEqual({ a: '2', n: 'novo' });
});

it('envia gravações e remoções depois da sincronização', async () => {
  const cloud = fakeCloud();
  const s = createStorage(dir, { cloud });
  await s.sync();
  await s.apply({ set: [['a', '1']] }); await settle();
  expect(cloud.rows.get('a')?.version).toBe(1);
  await s.apply({ set: [['a', '2']] }); await settle();
  expect(cloud.rows.get('a')).toEqual({ value: '2', version: 2 });
  await s.apply({ remove: ['a'] }); await settle();
  expect(cloud.rows.has('a')).toBe(false);
});

it('offline guarda como pendente e envia ao voltar', async () => {
  const cloud = fakeCloud();
  const s = createStorage(dir, { cloud });
  await s.sync();
  cloud.online = false;
  await s.apply({ set: [['a', '1']] }); await settle();
  expect(s.cloudStatus().pending).toBe(1);
  expect(s.cloudStatus().online).toBe(false);
  cloud.online = true;
  const st = await s.sync();
  expect(st.pending).toBe(0);
  expect(cloud.rows.get('a')?.value).toBe('1');
});

it('alteração dos dois lados vira conflito e não sobrescreve nada', async () => {
  const cloud = fakeCloud();
  const s = createStorage(dir, { cloud });
  await s.apply({ set: [['a', '1']] }); await s.sync();
  cloud.online = false;
  await s.apply({ set: [['a', 'local']] }); await settle();
  cloud.rows.set('a', { value: 'nuvem', version: 2 });
  cloud.online = true;
  const st = await s.sync();
  expect(st.conflicts).toEqual(['a']);
  expect(s.readAll().a).toBe('local');
  expect(cloud.rows.get('a')?.value).toBe('nuvem');
});

it('resolver conflito: vale a nuvem ou vale o local', async () => {
  for (const policy of ['cloud', 'local'] as const) {
    fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir);
    const cloud = fakeCloud();
    const s = createStorage(dir, { cloud });
    await s.apply({ set: [['a', '1']] }); await s.sync();
    cloud.online = false;
    await s.apply({ set: [['a', 'local']] }); await settle();
    cloud.rows.set('a', { value: 'nuvem', version: 2 });
    cloud.online = true;
    await s.sync();
    const st = await s.sync(policy);
    expect(st.conflicts).toEqual([]);
    expect(s.readAll().a).toBe(policy === 'cloud' ? 'nuvem' : 'local');
    expect(cloud.rows.get('a')?.value).toBe(policy === 'cloud' ? 'nuvem' : 'local');
  }
});

it('sem nuvem configurada nada muda', async () => {
  const s = createStorage(dir, { cloud: { enabled: () => false } });
  await s.apply({ set: [['a', '1']] });
  expect((await s.sync()).enabled).toBe(false);
  expect(s.readAll()).toEqual({ a: '1' });
});

it('cliente Supabase: login, refresh rotativo, put e conflito', async () => {
  const calls: any[] = [];
  const fetchImpl = async (url: string, init: any) => {
    calls.push({ url, init });
    const json = (body: unknown, status = 200) => ({ ok: status < 300, status, json: async () => body });
    if (url.includes('grant_type=password')) return json({ access_token: 'A1', refresh_token: 'R1', expires_in: 3600 });
    if (url.includes('grant_type=refresh_token')) return json({ access_token: 'A2', refresh_token: 'R2', expires_in: 3600 });
    if (url.endsWith('rpc/kv_put')) return JSON.parse(init.body).p_expected_version === 9 ? json({ message: 'conflito' }, 400) : json(4);
    return json([{ key: 'a', value: '1', version: '3' }]);
  };
  const cloud = createCloud(dir, fetchImpl);
  expect(cloud.enabled()).toBe(false);
  await cloud.login({ url: 'https://x.supabase.co/', anonKey: 'K', email: 'e@x', password: 'p' });
  expect(cloud.enabled()).toBe(true);
  expect(fs.readFileSync(path.join(dir, 'cloud.json'), 'utf8')).not.toContain('"p"');
  expect(await cloud.fetchAll()).toEqual([{ key: 'a', value: '1', version: 3 }]);
  expect(await cloud.put('a', 'v', 3)).toBe(4);
  await expect(cloud.put('a', 'v', 9)).rejects.toMatchObject({ kind: 'conflict' });
  expect(calls[1].init.headers.Authorization).toBe('Bearer A1');
});

it('revision só avança quando a nuvem traz dados diferentes dos locais', async () => {
  const cloud = fakeCloud();
  cloud.rows.set('a', { value: '1', version: 1 });
  const s = createStorage(dir, { cloud });
  expect((await s.sync()).revision).toBe(1); // chave nova veio da nuvem
  expect((await s.sync()).revision).toBe(1); // nada mudou
  cloud.rows.set('a', { value: '2', version: 2 });
  expect((await s.sync()).revision).toBe(2);
  cloud.rows.delete('a');
  expect((await s.sync()).revision).toBe(3);
});

it('o servidor sincroniza sozinho de tempos em tempos', async () => {
  const { createServer } = require('../server/index');
  const cloud = fakeCloud();
  const server = createServer({ dataDir: dir, staticDir: dir, cloud, autoSyncMs: 30 });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  try {
    cloud.rows.set('novo', { value: 'x', version: 1 });
    await new Promise(r => setTimeout(r, 200));
    const status = await (await fetch(`http://127.0.0.1:${port}/api/cloud/status`)).json();
    expect(status.revision).toBeGreaterThan(0);
    expect(JSON.parse(fs.readFileSync(path.join(dir, 'horizonte.json'), 'utf8')).novo).toBe('x');
  } finally {
    await new Promise(r => server.close(r));
  }
});

const CONTAS = '[{"id":"bank"}]';

it('PC novo com lista vazia recebe a nuvem em vez de gerar conflito ou apagar as contas', async () => {
  for (const policy of [undefined, 'local'] as const) {
    fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir);
    const cloud = fakeCloud();
    cloud.rows.set('accounts', { value: CONTAS, version: 175 });
    const s = createStorage(dir, { cloud });
    cloud.online = false;
    await s.apply({ set: [['accounts', '[]']] }); await settle();
    cloud.online = true;
    const st = await s.sync(policy);
    expect(st.conflicts).toEqual([]);
    expect(s.readAll().accounts).toBe(CONTAS);
    expect(cloud.rows.get('accounts')).toEqual({ value: CONTAS, version: 175 });
  }
});

it('mesmo valor nos dois lados não é conflito', async () => {
  const cloud = fakeCloud();
  cloud.rows.set('onboarding', { value: 'true', version: 1 });
  const s = createStorage(dir, { cloud });
  await s.apply({ set: [['onboarding', 'true']] });
  const st = await s.sync();
  expect(st.conflicts).toEqual([]);
  expect(st.pending).toBe(0);
});

it('apagar a última conta num PC já sincronizado continua indo para a nuvem', async () => {
  const cloud = fakeCloud();
  cloud.rows.set('accounts', { value: CONTAS, version: 1 });
  const s = createStorage(dir, { cloud });
  await s.sync();
  await s.apply({ set: [['accounts', '[]']] }); await settle();
  expect(cloud.rows.get('accounts')).toEqual({ value: '[]', version: 2 });
});
