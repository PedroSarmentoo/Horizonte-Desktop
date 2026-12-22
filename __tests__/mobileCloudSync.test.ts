import { CloudError } from '../lib/cloudClient';
import { createCloudSync, STATE_KEY } from '../lib/cloudSync';

function fakeRaw(initial: Record<string, string> = {}) {
  const data: Record<string, string> = { ...initial };
  return {
    data,
    async getItem(k: string) { return k in data ? data[k] : null; },
    async setItem(k: string, v: string) { data[k] = v; },
    async removeItem(k: string) { delete data[k]; },
    async getAllKeys() { return Object.keys(data); },
    async multiGet(keys: readonly string[]) { return keys.map(k => [k, k in data ? data[k] : null] as [string, string | null]); },
  };
}
function fakeCloud() {
  const rows = new Map<string, { value: string; version: number }>();
  const f = {
    rows, online: true,
    async enabled() { return true; },
    async fetchAll() { if (!f.online) throw new CloudError('offline', 'off'); return [...rows].map(([key, r]) => ({ key, ...r })); },
    async put(key: string, value: string, expected: number) {
      if (!f.online) throw new CloudError('offline', 'off');
      const cur = rows.get(key);
      if ((cur ? cur.version : 0) !== expected) throw new CloudError('conflict', 'conflito');
      rows.set(key, { value, version: expected + 1 }); return expected + 1;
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
const make = (initial = {}, cloud = fakeCloud()) => {
  const raw = fakeRaw(initial);
  const sync = createCloudSync(raw, cloud, { pushDelay: 0 });
  return { raw, cloud, sync };
};
const write = async (m: ReturnType<typeof make>, key: string, value: string) => { m.raw.data[key] = value; await m.sync.track({ set: [key] }); };

it('envia chaves locais na primeira sincronização', async () => {
  const m = make({ a: '1' });
  const s = await m.sync.sync();
  expect(m.cloud.rows.get('a')).toEqual({ value: '1', version: 1 });
  expect(s.pending).toBe(0);
  expect(s.error).toBeNull();
});

it('baixa chaves novas da nuvem e avisa que houve mudança remota', async () => {
  const cloud = fakeCloud(); cloud.rows.set('x', { value: 'nuvem', version: 3 });
  const m = make({}, cloud);
  const changed = jest.fn(); m.sync.onRemoteChange(changed);
  await m.sync.sync();
  expect(m.raw.data.x).toBe('nuvem');
  expect(changed).toHaveBeenCalledTimes(1);
  await m.sync.sync();
  expect(changed).toHaveBeenCalledTimes(1); // sem mudança, sem aviso
});

it('mudança local pendente sobe; sem internet fica pendente e sobe depois', async () => {
  const m = make();
  await m.sync.sync();
  m.cloud.online = false;
  await write(m, 'k', 'v1');
  let s = await m.sync.sync();
  expect(s.online).toBe(false);
  expect(s.pending).toBe(1);
  expect(m.cloud.rows.has('k')).toBe(false);
  m.cloud.online = true;
  s = await m.sync.sync();
  expect(m.cloud.rows.get('k')?.value).toBe('v1');
  expect(s.pending).toBe(0);
});

it('chave alterada nos dois lados vira conflito e não é sobrescrita; resolve com a nuvem ou com o celular', async () => {
  const cloud = fakeCloud(); cloud.rows.set('k', { value: 'a', version: 1 });
  const m = make({}, cloud);
  await m.sync.sync();
  await write(m, 'k', 'celular');
  cloud.rows.set('k', { value: 'pc', version: 2 });
  let s = await m.sync.sync();
  expect(s.conflicts).toEqual(['k']);
  expect(m.raw.data.k).toBe('celular');
  expect(cloud.rows.get('k')?.value).toBe('pc');
  s = await m.sync.sync('cloud');
  expect(m.raw.data.k).toBe('pc');
  expect(s.conflicts).toEqual([]);

  await write(m, 'k', 'celular2');
  cloud.rows.set('k', { value: 'pc2', version: 3 });
  await m.sync.sync();
  s = await m.sync.sync('local');
  expect(cloud.rows.get('k')?.value).toBe('celular2');
  expect(s.conflicts).toEqual([]);
});

it('remoção local apaga na nuvem; remoção na nuvem apaga no celular', async () => {
  const cloud = fakeCloud(); cloud.rows.set('a', { value: '1', version: 1 }); cloud.rows.set('b', { value: '2', version: 1 });
  const m = make({}, cloud);
  await m.sync.sync();
  delete m.raw.data.a; await m.sync.track({ remove: ['a'] });
  await m.sync.sync();
  expect(cloud.rows.has('a')).toBe(false);
  cloud.rows.delete('b');
  await m.sync.sync();
  expect(m.raw.data.b).toBeUndefined();
});

it('não espelha chaves reservadas e guarda o estado fora do espelho', async () => {
  const m = make({ a: '1', '@horizonte:cloud_x': 'segredo' });
  await m.sync.sync();
  expect([...m.cloud.rows.keys()]).toEqual(['a']);
  expect(m.raw.data[STATE_KEY]).toBeDefined();
});

it('sem nuvem configurada não faz nada', async () => {
  const cloud = { ...fakeCloud(), enabled: async () => false };
  const m = make({ a: '1' }, cloud as any);
  const s = await m.sync.sync();
  expect(s.enabled).toBe(false);
  expect(cloud.rows.size).toBe(0);
});

it('gravação feita enquanto a anterior sobe continua pendente e não é perdida no próximo download', async () => {
  const m = make();
  await m.sync.sync();
  await write(m, 'k', 'v1');
  const realPut = m.cloud.put.bind(m.cloud);
  let release!: () => void;
  const gate = new Promise<void>(r => { release = r; });
  m.cloud.put = async (k, v, e) => { await gate; return realPut(k, v, e); }; // envio lento
  const first = m.sync.sync();
  await new Promise(r => setTimeout(r, 10));
  const second = write(m, "k", "v2"); // o usuário grava de novo durante o envio
  release();
  await first; await second;
  m.cloud.put = realPut;
  await m.sync.sync();
  expect(m.raw.data.k).toBe('v2');
  expect(m.cloud.rows.get('k')?.value).toBe('v2');
});

it('download que entra na fila entre a gravação e o registro da mudança não apaga a gravação', async () => {
  const cloud = fakeCloud(); cloud.rows.set('k', { value: 'antigo', version: 1 });
  const m = make({}, cloud);
  await m.sync.sync();
  const pull = new Promise<void>(r => setTimeout(r, 0)).then(() => m.sync.sync());
  await m.sync.write(() => { m.raw.data.k = 'novo'; return Promise.resolve(); }, { set: ['k'] });
  await pull;
  await m.sync.sync();
  expect(m.raw.data.k).toBe('novo');
  expect(m.cloud.rows.get('k')?.value).toBe('novo');
});

const CONTAS = '[{"id":"bank"}]';

it('aparelho novo com lista vazia recebe a nuvem em vez de gerar conflito ou apagar as contas', async () => {
  for (const policy of [undefined, 'local'] as const) {
    const cloud = fakeCloud(); cloud.rows.set('accounts', { value: CONTAS, version: 175 });
    const m = make({}, cloud);
    cloud.online = false;
    await write(m, 'accounts', '[]');
    cloud.online = true;
    const s = await m.sync.sync(policy);
    expect(s.conflicts).toEqual([]);
    expect(m.raw.data.accounts).toBe(CONTAS);
    expect(cloud.rows.get('accounts')).toEqual({ value: CONTAS, version: 175 });
  }
});

it('mesmo valor nos dois lados não é conflito', async () => {
  const cloud = fakeCloud(); cloud.rows.set('onboarding', { value: 'true', version: 1 });
  const m = make({ onboarding: 'true' }, cloud);
  await write(m, 'onboarding', 'true');
  const s = await m.sync.sync();
  expect(s.conflicts).toEqual([]);
  expect(s.pending).toBe(0);
});

// ---------- a rede nunca segura as gravações do app ----------

const save = (m: ReturnType<typeof make>, key: string, value: string) => m.sync.write(async () => { m.raw.data[key] = value; }, { set: [key] });
const erase = (m: ReturnType<typeof make>, key: string) => m.sync.write(async () => { delete m.raw.data[key]; }, { remove: [key] });
const tick = () => new Promise(r => setTimeout(r, 10));
/** Segura a operação da nuvem até release(); a foto/gravação na nuvem acontece antes (late) ou depois da espera. */
function hold<K extends 'fetchAll' | 'put' | 'remove'>(cloud: ReturnType<typeof fakeCloud>, name: K, late = false) {
  const real = (cloud[name] as any).bind(cloud);
  let release!: () => void;
  const gate = new Promise<void>(r => { release = r; });
  (cloud as any)[name] = async (...args: unknown[]) => { if (late) { const out = await real(...args); await gate; return out; } await gate; return real(...args); };
  return () => { (cloud as any)[name] = real; release(); };
}
const settled = async (p: Promise<unknown>) => { let done = false; void p.then(() => { done = true; }); await tick(); return done; };

it('gravar não espera o download, e o download não apaga o que foi gravado', async () => {
  const cloud = fakeCloud(); cloud.rows.set('k', { value: 'antigo', version: 1 }); cloud.rows.set('outra', { value: 'x', version: 1 });
  const m = make({}, cloud);
  await m.sync.sync();
  cloud.rows.set('outra', { value: 'y', version: 2 });
  const release = hold(cloud, 'fetchAll', true);
  const pull = m.sync.sync();
  await tick();
  expect(await settled(save(m, 'k', 'novo'))).toBe(true);
  release(); await pull; await m.sync.sync();
  expect(m.raw.data.k).toBe('novo');
  expect(cloud.rows.get('k')).toEqual({ value: 'novo', version: 2 });
  expect(m.raw.data.outra).toBe('y');
  expect(m.sync.status().conflicts).toEqual([]);
});

it('gravação durante o download com a nuvem também alterada vira conflito, sem perder nenhum lado', async () => {
  const cloud = fakeCloud(); cloud.rows.set('k', { value: 'a', version: 1 });
  const m = make({}, cloud);
  await m.sync.sync();
  cloud.rows.set('k', { value: 'pc', version: 2 });
  const release = hold(cloud, 'fetchAll', true);
  const pull = m.sync.sync();
  await tick(); await save(m, 'k', 'celular');
  release();
  expect((await pull).conflicts).toEqual(['k']);
  expect(m.raw.data.k).toBe('celular');
  expect(cloud.rows.get('k')?.value).toBe('pc');
});

it('gravar não espera o envio, e a segunda gravação sobe sozinha depois', async () => {
  const m = make();
  await m.sync.sync();
  const release = hold(m.cloud, 'put', true);
  await save(m, 'k', 'v1');
  await tick();
  expect(await settled(save(m, 'k', 'v2'))).toBe(true);
  release(); await tick(); await tick(); await tick();
  expect(m.cloud.rows.get('k')).toEqual({ value: 'v2', version: 2 });
  expect(m.sync.status()).toMatchObject({ pending: 0, conflicts: [] });
});

it('download pedido durante um envio espera a vez e não traz o valor velho de volta', async () => {
  const m = make({ k: 'v0' });
  await m.sync.sync();
  const release = hold(m.cloud, 'put', true);
  await save(m, 'k', 'v1');
  await tick();
  const pull = m.sync.sync();
  await tick(); release(); await pull; await tick();
  expect(m.raw.data.k).toBe('v1');
  expect(m.cloud.rows.get('k')).toEqual({ value: 'v1', version: 2 });
});

it('apagar durante o primeiro envio apaga também na nuvem', async () => {
  const m = make();
  await m.sync.sync();
  const release = hold(m.cloud, 'put', true);
  await save(m, 'k', 'v1');
  await tick(); await erase(m, 'k');
  release(); await tick(); await m.sync.sync();
  expect(m.cloud.rows.has('k')).toBe(false);
  expect(m.raw.data.k).toBeUndefined();
});

it('gravar de novo durante a remoção recria a chave na nuvem', async () => {
  const m = make({ k: 'v1' });
  await m.sync.sync();
  const release = hold(m.cloud, 'remove', true);
  await erase(m, 'k');
  await tick(); await save(m, 'k', 'v2');
  release(); await tick(); await m.sync.sync();
  expect(m.raw.data.k).toBe('v2');
  expect(m.cloud.rows.get('k')?.value).toBe('v2');
});

it('sair da conta espera o envio em andamento e não deixa versão antiga no estado', async () => {
  const m = make();
  await m.sync.sync();
  const release = hold(m.cloud, 'put', true);
  await save(m, 'k', 'v1');
  await tick();
  const reset = m.sync.reset();
  release(); await reset;
  expect(m.raw.data[STATE_KEY]).toBeUndefined();
  expect(m.raw.data.k).toBe('v1');
});

it('gravações, remoções e sincronizações em ordem aleatória: os dois lados terminam iguais', async () => {
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let round = 0; round < 15; round++) {
    const cloud = fakeCloud();
    for (const name of ['fetchAll', 'put', 'remove'] as const) {
      const real = (cloud[name] as any).bind(cloud);
      (cloud as any)[name] = async (...a: unknown[]) => { await new Promise(r => setTimeout(r, rnd() * 3)); const out = await real(...a); await new Promise(r => setTimeout(r, rnd() * 3)); return out; };
    }
    const m = make({}, cloud); const last: Record<string, string | undefined> = {};
    const jobs: Promise<unknown>[] = [];
    for (let i = 0; i < 25; i++) {
      const key = 'abc'[Math.floor(rnd() * 3)]; const dice = rnd();
      if (dice < 0.5) { last[key] = `${round}.${i}`; jobs.push(save(m, key, last[key] as string)); }
      else if (dice < 0.65) { last[key] = undefined; jobs.push(erase(m, key)); }
      else if (dice < 0.85) jobs.push(m.sync.sync());
      await new Promise(r => setTimeout(r, rnd() * 2));
    }
    await Promise.all(jobs); await m.sync.sync(); await m.sync.sync();
    expect(m.sync.status()).toMatchObject({ pending: 0, conflicts: [], error: null });
    for (const key of 'abc') { expect(m.raw.data[key]).toBe(last[key]); expect(cloud.rows.get(key)?.value).toBe(last[key]); }
  }
}, 60000);

it('avisa que chegaram dados novos antes de terminar os envios', async () => {
  const m = make();
  await m.sync.sync();
  m.cloud.online = false; await save(m, 'local', '1'); await tick(); m.cloud.online = true;
  m.cloud.rows.set('remota', { value: 'pc', version: 1 });
  const seen: string[] = []; m.sync.onRemoteChange(() => seen.push(m.raw.data.remota));
  const release = hold(m.cloud, 'put');
  const run = m.sync.sync();
  await tick();
  expect(seen).toEqual(['pc']);
  release(); await run;
  expect(seen).toEqual(['pc']);
  expect(m.cloud.rows.get('local')?.value).toBe('1');
});
