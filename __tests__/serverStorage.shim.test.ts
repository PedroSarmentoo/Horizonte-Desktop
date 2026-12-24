let fetchMock: jest.Mock;
let server: Record<string, string>;
let failWrites: boolean;
let AsyncStorage: any, loadServerStorage: () => Promise<void>;

beforeEach(() => {
  server = { a: '1' }; failWrites = false;
  fetchMock = jest.fn(async (url: string, init?: { body?: string }) => {
    if (!init) return { ok: true, status: 200, json: async () => ({ ...server }) };
    if (failWrites) return { ok: false, status: 500, json: async () => ({}) };
    const change = JSON.parse(init.body!);
    if (change.clear) server = {};
    for (const [k, v] of change.set || []) server[k] = v;
    for (const k of change.remove || []) delete server[k];
    return { ok: true, status: 200, json: async () => ({ ok: true }) };
  });
  (global as any).fetch = fetchMock;
  jest.resetModules();
  const mod = require('../lib/serverStorage');
  AsyncStorage = mod.default; loadServerStorage = mod.loadServerStorage;
});

it('falha antes de carregar', async () => {
  await expect(AsyncStorage.getItem('a')).rejects.toThrow('não carregado');
});

// 24/12/2026: 'carrega do servidor e lê' juntado em 'multiSet e multiGet; getAllKeys lista as chaves; grava no servidor'

it('multiSet e multiGet; getAllKeys lista as chaves; grava no servidor', async () => {
  await loadServerStorage();
  expect(await AsyncStorage.getItem('a')).toBe('1');
  expect(await AsyncStorage.getItem('x')).toBeNull();
  await AsyncStorage.multiSet([['b', '2'], ['c', '3']]);
  expect(await AsyncStorage.multiGet(['a', 'b', 'z'])).toEqual([['a', '1'], ['b', '2'], ['z', null]]);
  expect((await AsyncStorage.getAllKeys()).sort()).toEqual(['a', 'b', 'c']);
  expect(server).toEqual({ a: '1', b: '2', c: '3' });
});

it('removeItem, multiRemove e clear', async () => {
  await loadServerStorage();
  await AsyncStorage.multiSet([['b', '2'], ['c', '3']]);
  await AsyncStorage.removeItem('a');
  await AsyncStorage.multiRemove(['b']);
  expect(server).toEqual({ c: '3' });
  await AsyncStorage.clear();
  expect(await AsyncStorage.getAllKeys()).toEqual([]);
  expect(server).toEqual({});
});

it('falha na gravação rejeita e não altera o cache', async () => {
  await loadServerStorage();
  failWrites = true;
  await expect(AsyncStorage.setItem('a', '9')).rejects.toThrow('Falha ao gravar');
  expect(await AsyncStorage.getItem('a')).toBe('1');
  failWrites = false;
  await AsyncStorage.setItem('a', '9');
  expect(await AsyncStorage.getItem('a')).toBe('9');
});

it('escritas simultâneas chegam ao servidor na ordem', async () => {
  await loadServerStorage();
  const normal = fetchMock.getMockImplementation()!;
  const arrived: string[] = [];
  const apply = async (url: string, init?: { body?: string }) => {
    if (init?.body) arrived.push(JSON.parse(init.body).set[0][1]);
    return normal(url, init);
  };
  fetchMock.mockImplementation(apply);
  fetchMock.mockImplementationOnce(async (url: string, init?: { body?: string }) => {
    await new Promise(r => setTimeout(r, 20));
    return apply(url, init);
  });
  await Promise.all([AsyncStorage.setItem('k', '1'), AsyncStorage.setItem('k', '2'), AsyncStorage.setItem('k', '3')]);
  expect(server.k).toBe('3');
  expect(await AsyncStorage.getItem('k')).toBe('3');
  expect(arrived).toEqual(['1', '2', '3']);
});

it('erro do servidor no carregamento rejeita', async () => {
  fetchMock.mockResolvedValueOnce({ ok: false, status: 500, json: async () => ({}) });
  await expect(loadServerStorage()).rejects.toThrow('500');
});
