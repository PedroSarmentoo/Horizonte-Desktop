// Cliente mínimo do Supabase (Auth + PostgREST) para a tabela kv. Porta de server/cloud.js,
// usado pelo app de celular. A sessão (refresh token) fica num ConfigStore (SecureStore no aparelho).
export const SUPABASE_URL = 'https://cktirncfggynkanfvlvy.supabase.co';
export const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_8EE_ubZG4CvdLMYMlAdy0g_jGyx19p6'; // chave pública, feita para ficar no app

export type CloudErrorKind = 'offline' | 'auth' | 'conflict' | 'other';
export class CloudError extends Error {
  kind: CloudErrorKind;
  constructor(kind: CloudErrorKind, message: string) { super(message); this.kind = kind; }
}

export type CloudConfig = { url: string; anonKey: string; email: string; refreshToken: string };
export type ConfigStore = { get(): Promise<CloudConfig | null>; set(config: CloudConfig | null): Promise<void> };
export type CloudRow = { key: string; value: string; version: number };
export type CloudApi = {
  enabled(): Promise<boolean>;
  fetchAll(): Promise<CloudRow[]>;
  put(key: string, value: string, expected: number): Promise<number>;
  remove(key: string, expected: number): Promise<void>;
};

const TIMEOUT_MS = 8000;

export function createCloudClient(configStore: ConfigStore, fetchImpl: typeof fetch = (...args) => fetch(...args)) {
  let access: { token: string; exp: number } | null = null;
  let refreshing: Promise<void> | null = null;

  async function request(url: string, init: RequestInit): Promise<Response> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    try { return await fetchImpl(url, { ...init, signal: controller.signal }); }
    catch { throw new CloudError('offline', 'Sem conexão com a nuvem.'); }
    finally { clearTimeout(timer); }
  }

  const tokenRequest = (cfg: { url: string; anonKey: string }, grant: string, body: object) =>
    request(`${cfg.url}/auth/v1/token?grant_type=${grant}`, {
      method: 'POST',
      headers: { apikey: cfg.anonKey, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });

  /** Entra com e-mail e senha e guarda só o refresh token (a senha não é gravada). */
  async function login(email: string, password: string): Promise<void> {
    const cfg = { url: SUPABASE_URL, anonKey: SUPABASE_PUBLISHABLE_KEY };
    const res = await tokenRequest(cfg, 'password', { email, password });
    if (!res.ok) throw new CloudError(res.status >= 500 ? 'other' : 'auth', res.status >= 500 ? 'A nuvem está indisponível.' : 'E-mail ou senha recusados pela nuvem.');
    const j = await res.json();
    access = { token: j.access_token, exp: Date.now() + j.expires_in * 1000 };
    await configStore.set({ ...cfg, email, refreshToken: j.refresh_token });
  }

  async function logout(): Promise<void> { access = null; await configStore.set(null); }

  async function refresh(cfg: CloudConfig): Promise<void> {
    const res = await tokenRequest(cfg, 'refresh_token', { refresh_token: cfg.refreshToken });
    if (!res.ok) throw new CloudError(res.status >= 500 ? 'other' : 'auth', 'Sessão da nuvem expirada. Entre de novo.');
    const j = await res.json();
    access = { token: j.access_token, exp: Date.now() + j.expires_in * 1000 };
    await configStore.set({ ...cfg, refreshToken: j.refresh_token });
  }

  async function session() {
    const cfg = await configStore.get();
    if (!cfg) throw new CloudError('auth', 'Nuvem não configurada.');
    if (!access || access.exp - 60000 <= Date.now()) {
      refreshing = refreshing || refresh(cfg).finally(() => { refreshing = null; });
      await refreshing;
    }
    return { cfg, token: access!.token };
  }

  async function api(route: string, init: RequestInit = {}): Promise<Response> {
    const { cfg, token } = await session();
    const res = await request(`${cfg.url}/rest/v1/${route}`, {
      ...init,
      headers: { apikey: cfg.anonKey, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...((init.headers as Record<string, string>) || {}) },
    });
    if (res.ok) return res;
    if (res.status === 401) access = null;
    let body: { message?: string } = {};
    try { body = await res.json(); } catch { /* corpo vazio */ }
    if (body.message === 'conflito') throw new CloudError('conflict', 'A nuvem tem uma versão diferente.');
    throw new CloudError(res.status === 401 ? 'auth' : 'other', body.message || `A nuvem respondeu ${res.status}.`);
  }

  const cloud: CloudApi & { login: typeof login; logout: typeof logout; email(): Promise<string | null> } = {
    enabled: async () => (await configStore.get()) !== null,
    email: async () => (await configStore.get())?.email ?? null,
    login,
    logout,
    async fetchAll() {
      const rows = await (await api('kv?select=key,value,version&order=key')).json();
      return rows.map((r: { key: string; value: string; version: string | number }) => ({ key: r.key, value: r.value, version: Number(r.version) }));
    },
    async put(key, value, expected) {
      const res = await api('rpc/kv_put', { method: 'POST', body: JSON.stringify({ p_key: key, p_value: value, p_expected_version: expected }) });
      return Number(await res.json());
    },
    async remove(key, expected) {
      await api('rpc/kv_remove', { method: 'POST', body: JSON.stringify({ p_key: key, p_expected_version: expected }) });
    },
  };
  return cloud;
}
