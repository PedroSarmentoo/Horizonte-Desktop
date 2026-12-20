/** @jest-environment node */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
const { createServer } = require('../server/index');

let dir: string; let server: any; let base: string;
beforeEach(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'horizonte-'));
  server = createServer({ dataDir: dir, staticDir: path.join(dir, 'web') });
  await new Promise<void>(r => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterEach(async () => { await new Promise(r => server.close(r)); fs.rmSync(dir, { recursive: true, force: true }); });

const post = (body: unknown) => fetch(base + '/api/storage', { method: 'POST', body: JSON.stringify(body) });
const get = () => fetch(base + '/api/storage');

it('grava e devolve valores', async () => {
  expect((await post({ set: [['a', '1'], ['b', '2']] })).status).toBe(200);
  expect(await (await get()).json()).toEqual({ a: '1', b: '2' });
});

it('remove chaves e limpa tudo', async () => {
  await post({ set: [['a', '1'], ['b', '2']] });
  await post({ remove: ['a'] });
  expect(await (await get()).json()).toEqual({ b: '2' });
  await post({ clear: true, set: [['c', '3']] });
  expect(await (await get()).json()).toEqual({ c: '3' });
});

it('arquivo corrompido: GET 500 e POST não reescreve o arquivo', async () => {
  fs.writeFileSync(path.join(dir, 'horizonte.json'), '{');
  expect((await get()).status).toBe(500);
  expect((await post({ set: [['a', '1']] })).status).toBe(500);
  expect(fs.readFileSync(path.join(dir, 'horizonte.json'), 'utf8')).toBe('{');
});

it('mantém o arquivo íntegro e cria uma cópia por dia', async () => {
  await post({ set: [['a', '1']] });
  await post({ set: [['a', '2']] });
  await post({ set: [['a', '3']] });
  expect(JSON.parse(fs.readFileSync(path.join(dir, 'horizonte.json'), 'utf8'))).toEqual({ a: '3' });
  const backups = fs.readdirSync(path.join(dir, 'backups'));
  expect(backups).toEqual([new Date().toISOString().slice(0, 10) + '.json']);
  expect(fs.existsSync(path.join(dir, 'horizonte.json.tmp'))).toBe(false);
});

it('rejeita JSON inválido e par que não é texto', async () => {
  expect((await fetch(base + '/api/storage', { method: 'POST', body: 'xx' })).status).toBe(400);
  expect((await post({ set: [['a', 1]] })).status).toBe(500);
});

it('não serve arquivos fora da pasta estática', async () => {
  fs.mkdirSync(path.join(dir, 'web'));
  fs.writeFileSync(path.join(dir, 'web', 'index.html'), 'ok');
  fs.writeFileSync(path.join(dir, 'segredo.txt'), 'x');
  expect(await (await fetch(base + '/')).text()).toBe('ok');
  const raw = await new Promise<string>(resolve => {
    require('node:http').get({ host: '127.0.0.1', port: (server.address() as AddressInfo).port, path: '/..%2Fsegredo.txt' }, (r: any) => { let t = ''; r.on('data', (c: any) => t += c); r.on('end', () => resolve(t)); });
  });
  expect(raw).not.toContain('x');
  expect(JSON.parse(raw).error).toBe('Proibido.');
});

describe('integridade dos dados', () => {
  const { createStorage } = require('../server/storage');
  it('apply com par inválido não altera nada nem deixa pendência fantasma', async () => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), 'horizonte-int-'));
    try {
      const s = createStorage(d, {});
      await s.apply({ set: [['a', '1']] });
      await expect(s.apply({ set: [['b', '2'], ['c', 3 as any]] })).rejects.toThrow(/inválido/);
      expect(s.readAll()).toEqual({ a: '1' });
      expect(JSON.parse(fs.readFileSync(path.join(d, 'cloud-state.json'), 'utf8')).dirty).toEqual({ a: 'set' });
    } finally { fs.rmSync(d, { recursive: true, force: true }); }
  });
  it('cloud-state ilegível: guarda cópias em backups e recomeça limpo', async () => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), 'horizonte-int-'));
    try {
      fs.writeFileSync(path.join(d, 'horizonte.json'), JSON.stringify({ a: 'editado' }));
      fs.writeFileSync(path.join(d, 'cloud-state.json'), '{truncado');
      createStorage(d, {});
      const names = fs.readdirSync(path.join(d, 'backups'));
      expect(names.some((n: string) => n.startsWith('cloud-state-corrompido-'))).toBe(true);
      expect(names.some((n: string) => n.startsWith('pre-estado-corrompido-'))).toBe(true);
    } finally { fs.rmSync(d, { recursive: true, force: true }); }
  });
});
