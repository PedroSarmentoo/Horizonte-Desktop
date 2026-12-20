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
