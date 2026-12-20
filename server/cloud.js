'use strict';
const fs = require('node:fs');
const path = require('node:path');

/** Erro da nuvem. kind: offline | auth | conflict | other */
class CloudError extends Error {
  constructor(kind, message) { super(message); this.kind = kind; }
}

const TIMEOUT_MS = 8000;
const PAGE_SIZE = 1000;
const DEFAULT_URL = 'https://cktirncfggynkanfvlvy.supabase.co';
const DEFAULT_ANON_KEY = 'sb_publishable_8EE_ubZG4CvdLMYMlAdy0g_jGyx19p6'; // chave pública, feita para ficar no app

/**
 * Cliente mínimo do Supabase (Auth + PostgREST) para a tabela kv (ver supabase/schema.sql).
 * A configuração fica em <dataDir>/cloud.json: { url, anonKey, email, refreshToken }.
 * Lida de novo a cada chamada, então um login feito com o app aberto vale na hora.
 */
function createCloud(dataDir, fetchImpl = (...args) => fetch(...args)) {
  const cfgFile = path.join(dataDir, 'cloud.json');
  let access = null; // { token, exp }
  let refreshing = null;
  let generation = 0; // sobe a cada logout: um login/refresh iniciado antes não pode recriar a sessão

  function readConfig() {
    try {
      const c = JSON.parse(fs.readFileSync(cfgFile, 'utf8'));
      return c && c.url && c.anonKey && c.refreshToken ? c : null;
    } catch { return null; }
  }
  function writeConfig(cfg) {
    fs.mkdirSync(dataDir, { recursive: true });
    const tmp = cfgFile + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(cfg, null, 2));
    fs.renameSync(tmp, cfgFile);
  }

  async function request(url, init) {
    try {
      return await fetchImpl(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) });
    } catch {
      throw new CloudError('offline', 'Sem conexão com a nuvem.');
    }
  }

  function tokenRequest(cfg, grant, body) {
    return request(`${cfg.url}/auth/v1/token?grant_type=${grant}`, {
      method: 'POST',
      headers: { apikey: cfg.anonKey, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  }

  /** Entra com e-mail e senha e guarda só o refresh token (a senha não é gravada). */
  async function login({ url = DEFAULT_URL, anonKey = DEFAULT_ANON_KEY, email, password }) {
    const cfg = { url: String(url).replace(/\/+$/, ''), anonKey };
    const gen = generation;
    const res = await tokenRequest(cfg, 'password', { email, password });
    if (!res.ok) throw new CloudError(res.status >= 500 ? 'other' : 'auth', res.status >= 500 ? 'A nuvem está indisponível.' : 'E-mail ou senha recusados pela nuvem.');
    const j = await res.json();
    if (gen !== generation) throw new CloudError('auth', 'Login cancelado.');
    access = { token: j.access_token, exp: Date.now() + j.expires_in * 1000 };
    writeConfig({ ...cfg, email, refreshToken: j.refresh_token });
  }

  async function refresh(cfg) {
    const gen = generation;
    const res = await tokenRequest(cfg, 'refresh_token', { refresh_token: cfg.refreshToken });
    if (!res.ok) {
      throw new CloudError(res.status >= 500 ? 'other' : 'auth', 'Sessão da nuvem expirada. Entre de novo em Menu > Nuvem.');
    }
    const j = await res.json();
    if (gen !== generation) throw new CloudError('auth', 'Sessão encerrada.');
    access = { token: j.access_token, exp: Date.now() + j.expires_in * 1000 };
    writeConfig({ ...cfg, refreshToken: j.refresh_token });
  }

  async function session() {
    const cfg = readConfig();
    if (!cfg) throw new CloudError('auth', 'Nuvem não configurada.');
    if (!access || access.exp - 60000 <= Date.now()) {
      refreshing = refreshing || refresh(cfg).finally(() => { refreshing = null; });
      await refreshing;
    }
    return { cfg, token: access.token };
  }

  async function api(route, init = {}) {
    const { cfg, token } = await session();
    const res = await request(`${cfg.url}/rest/v1/${route}`, {
      ...init,
      headers: { apikey: cfg.anonKey, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...(init.headers || {}) },
    });
    if (res.ok) return res;
    if (res.status === 401) access = null;
    let body = {};
    try { body = await res.json(); } catch { /* corpo vazio */ }
    if (body.message === 'conflito') throw new CloudError('conflict', 'A nuvem tem uma versão diferente.');
    throw new CloudError(res.status === 401 ? 'auth' : 'other', body.message || `A nuvem respondeu ${res.status}.`);
  }

  return {
    enabled: () => readConfig() !== null,
    email: () => (readConfig() || {}).email || null,
    login,
    /** Esquece a sessão (apaga cloud.json). Os dados locais ficam. */
    logout() {
      generation++;
      access = null;
      try { fs.unlinkSync(cfgFile); } catch { /* já não existia */ }
    },
    /** Todas as chaves da nuvem: [{ key, value, version }] (versão como número). */
    async fetchAll() {
      // O Supabase corta cada resposta em 1000 linhas: lê em páginas, senão o resto pareceria apagado na nuvem.
      const rows = [];
      for (;;) {
        const page = await (await api(`kv?select=key,value,version&order=key&limit=${PAGE_SIZE}&offset=${rows.length}`)).json();
        rows.push(...page);
        if (page.length < PAGE_SIZE) break;
      }
      return rows.map(r => ({ key: r.key, value: r.value, version: Number(r.version) }));
    },
    /** Grava uma chave; expected = 0 para chave nova. Devolve a nova versão. */
    async put(key, value, expected) {
      const res = await api('rpc/kv_put', { method: 'POST', body: JSON.stringify({ p_key: key, p_value: value, p_expected_version: expected }) });
      return Number(await res.json());
    },
    async remove(key, expected) {
      await api('rpc/kv_remove', { method: 'POST', body: JSON.stringify({ p_key: key, p_expected_version: expected }) });
    },
  };
}

module.exports = { createCloud, CloudError, DEFAULT_URL, DEFAULT_ANON_KEY };
