/** @jest-environment node */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
const { createServer } = require('../server/index');
const { createCloud } = require('../server/cloud');

/** Supabase falso: Auth por senha + tabela kv com versão. */
function fakeSupabase() {
  const rows = new Map<string, { value: string; version: number }>([['a', { value: 'da nuvem', version: 3 }]]);
  const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });
  const impl = async (url: string, init: any = {}) => {
    if (url.includes('/auth/v1/token')) {
      const body = JSON.parse(init.body);
      if (url.includes('grant_type=password') && body.password !== 'certa') return json(400, {});
      return json(200, { access_token: 't', refresh_token: 'r', expires_in: 3600 });
    }
    if (url.includes('/rest/v1/kv?')) return json(200, [...rows].map(([key, r]) => ({ key, ...r })));
    if (url.includes('/rpc/kv_put')) {
      const b = JSON.parse(init.body); const version = b.p_expected_version + 1;
      rows.set(b.p_key, { value: b.p_value, version }); return json(200, version);
    }
    return json(404, {});
  };
  return { rows, impl };
}

let dir: string; let server: any; let base: string; let fake: ReturnType<typeof fakeSupabase>;
beforeEach(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'horizonte-login-'));
  fake = fakeSupabase();
  server = createServer({ dataDir: dir, staticDir: path.join(dir, 'web'), cloud: createCloud(dir, fake.impl) });
  await new Promise<void>(r => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterEach(async () => { await new Promise(r => server.close(r)); fs.rmSync(dir, { recursive: true, force: true }); });

const post = (route: string, body: unknown) => fetch(base + route, { method: 'POST', body: JSON.stringify(body) });
const status = async () => (await fetch(base + '/api/cloud/status')).json();

it('começa desconectado', async () => {
  expect((await status()).enabled).toBe(false);
});

it('login traz os dados da nuvem e mostra a conta no status', async () => {
  const res = await post('/api/cloud/login', { email: ' eu@x.com ', password: 'certa' });
  expect(res.status).toBe(200);
  const s = await res.json();
  expect(s).toMatchObject({ enabled: true, email: 'eu@x.com', online: true, pending: 0, conflicts: [], error: null });
  expect(await (await fetch(base + '/api/storage')).json()).toEqual({ a: 'da nuvem' });
  expect(JSON.parse(fs.readFileSync(path.join(dir, 'cloud.json'), 'utf8')).email).toBe('eu@x.com');
});

it('senha errada: 401, nada gravado', async () => {
  const res = await post('/api/cloud/login', { email: 'eu@x.com', password: 'errada' });
  expect(res.status).toBe(401);
  expect((await res.json()).error).toMatch(/recusados/);
  expect(fs.existsSync(path.join(dir, 'cloud.json'))).toBe(false);
  expect((await status()).enabled).toBe(false);
});

it('exige e-mail e senha', async () => {
  expect((await post('/api/cloud/login', { email: '', password: 'x' })).status).toBe(400);
  expect((await post('/api/cloud/login', { email: 'a@b.c' })).status).toBe(400);
});

it('logout apaga a sessão e o estado, mas mantém os dados locais', async () => {
  await post('/api/cloud/login', { email: 'eu@x.com', password: 'certa' });
  const out = await (await post('/api/cloud/logout', {})).json();
  expect(out).toMatchObject({ enabled: false, email: null, pending: 0, lastSync: null });
  expect(fs.existsSync(path.join(dir, 'cloud.json'))).toBe(false);
  expect(await (await fetch(base + '/api/storage')).json()).toEqual({ a: 'da nuvem' });
  expect(JSON.parse(fs.readFileSync(path.join(dir, 'cloud-state.json'), 'utf8'))).toEqual({ versions: {}, dirty: {}, conflicts: [] });
});
