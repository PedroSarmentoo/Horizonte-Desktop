'use strict';
const fs = require('node:fs');
const path = require('node:path');

const RETRY_AFTER_FAILURE_MS = 30000;

/**
 * Armazenamento chave→texto em um único arquivo JSON, com escrita atômica e cópia diária.
 * Com `cloud` (server/cloud.js) configurado, espelha cada chave no Supabase: o arquivo local
 * continua sendo a fonte que o app lê; a nuvem recebe as mudanças e é lida na abertura.
 * Estado do espelho em cloud-state.json: versions (versão conhecida de cada chave), dirty
 * (mudanças ainda não enviadas) e conflicts (chaves alteradas nos dois lados).
 */
function createStorage(dir, { cloud } = {}) {
  const file = path.join(dir, 'horizonte.json');
  const stateFile = path.join(dir, 'cloud-state.json');
  const backups = path.join(dir, 'backups');
  let queue = Promise.resolve();
  let failedAt = 0;
  const status = { enabled: false, online: null, pending: 0, conflicts: [], lastSync: null, error: null };

  function enqueue(job) {
    const run = queue.then(job);
    queue = run.catch(() => undefined);
    return run;
  }

  function load() {
    if (!fs.existsSync(file)) return {};
    const data = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (data === null || typeof data !== 'object' || Array.isArray(data)) throw new Error('Arquivo de dados inválido.');
    return data;
  }

  function writeJson(target, value) {
    fs.mkdirSync(dir, { recursive: true });
    const tmp = target + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(value));
    fs.renameSync(tmp, target);
  }
  const writeAtomic = data => writeJson(file, data);

  function loadState() {
    try {
      const s = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
      return { versions: s.versions || {}, dirty: s.dirty || {}, conflicts: s.conflicts || [] };
    } catch { return { versions: {}, dirty: {}, conflicts: [] }; }
  }
  const state = loadState();
  const refreshStatus = () => {
    status.pending = Object.keys(state.dirty).length;
    status.conflicts = [...state.conflicts];
  };
  const saveState = () => { writeJson(stateFile, state); refreshStatus(); };
  refreshStatus();

  function dailyBackup() {
    if (!fs.existsSync(file)) return;
    const day = new Date().toISOString().slice(0, 10);
    const target = path.join(backups, day + '.json');
    if (fs.existsSync(target)) return;
    fs.mkdirSync(backups, { recursive: true });
    fs.copyFileSync(file, target);
  }

  /** Cópia extra antes da primeira troca com a nuvem. */
  function preCloudBackup() {
    if (!fs.existsSync(file) || Object.keys(state.versions).length) return;
    fs.mkdirSync(backups, { recursive: true });
    const target = path.join(backups, 'pre-nuvem-' + new Date().toISOString().replace(/[:.]/g, '-') + '.json');
    if (!fs.existsSync(target)) fs.copyFileSync(file, target);
  }

  /** Lê tudo. Lança erro se o arquivo existir mas estiver corrompido. */
  function readAll() { return load(); }

  /** Aplica { set: [[chave, valor]], remove: [chave], clear } em ordem; nunca sobrescreve arquivo corrompido. */
  function apply(change) {
    const run = enqueue(() => {
      const data = load();
      dailyBackup();
      const forget = key => { if (state.versions[key] !== undefined) state.dirty[key] = 'remove'; else delete state.dirty[key]; };
      if (change.clear) for (const key of Object.keys(data)) { delete data[key]; forget(key); }
      for (const [key, value] of change.set || []) {
        if (typeof key !== 'string' || typeof value !== 'string') throw new Error('Par chave/valor inválido.');
        data[key] = value;
        state.dirty[key] = 'set';
      }
      for (const key of change.remove || []) { delete data[key]; forget(key); }
      writeAtomic(data);
      saveState();
    });
    run.then(() => { if (cloud && cloud.enabled()) pushSoon(); }, () => undefined);
    return run;
  }

  // ---------- nuvem ----------

  function fail(error) {
    if (error.kind === 'offline') status.online = false;
    status.error = error.message;
    failedAt = Date.now();
  }
  const succeed = () => { status.online = true; status.error = null; status.lastSync = new Date().toISOString(); };

  /** Baixa a nuvem. policy decide as chaves em conflito: 'cloud' (vale a nuvem) ou 'local' (vale este PC). */
  async function pull(policy) {
    const rows = await cloud.fetchAll();
    const data = load();
    preCloudBackup();
    dailyBackup();
    const seen = new Set();
    const conflicts = new Set();
    for (const row of rows) {
      const key = row.key;
      seen.add(key);
      const dirty = state.dirty[key];
      if (dirty && state.versions[key] !== row.version) {
        if (policy === 'cloud') { data[key] = row.value; state.versions[key] = row.version; delete state.dirty[key]; }
        else if (policy === 'local') state.versions[key] = row.version;
        else conflicts.add(key);
      } else if (!dirty) {
        data[key] = row.value;
        state.versions[key] = row.version;
      }
    }
    for (const key of Object.keys(state.versions)) {
      if (seen.has(key)) continue;
      // apagada na nuvem
      if (state.dirty[key] === 'set') delete state.versions[key];
      else { delete data[key]; delete state.versions[key]; delete state.dirty[key]; }
    }
    for (const key of Object.keys(data)) {
      if (!seen.has(key) && state.versions[key] === undefined) state.dirty[key] = 'set';
    }
    state.conflicts = [...conflicts];
    writeAtomic(data);
    saveState();
  }

  /** Envia uma chave pendente; se a nuvem estiver diferente, a chave vai para conflito. */
  async function pushKey(key) {
    const kind = state.dirty[key];
    if (!kind || state.conflicts.includes(key)) return;
    try {
      if (kind === 'set') {
        const data = load();
        state.versions[key] = await cloud.put(key, data[key], state.versions[key] || 0);
      } else {
        if (state.versions[key]) await cloud.remove(key, state.versions[key]);
        delete state.versions[key];
      }
      delete state.dirty[key];
    } catch (error) {
      if (error.kind !== 'conflict') throw error;
      state.conflicts.push(key);
    }
    saveState();
  }

  async function pushAll() {
    for (const key of Object.keys(state.dirty)) await enqueue(() => pushKey(key));
  }

  let pushing = null;
  function pushSoon() {
    if (pushing || Date.now() - failedAt < RETRY_AFTER_FAILURE_MS) return pushing;
    pushing = pushAll().then(succeed).catch(fail).finally(() => { pushing = null; });
    return pushing;
  }

  /** Baixa e envia. Chamado na abertura e por /api/cloud/sync. */
  function sync(policy) {
    status.enabled = Boolean(cloud && cloud.enabled());
    if (!status.enabled) return Promise.resolve(cloudStatus());
    return enqueue(() => pull(policy))
      .then(() => { failedAt = 0; return pushAll(); })
      .then(succeed)
      .catch(fail)
      .then(cloudStatus);
  }

  const cloudStatus = () => {
    status.enabled = Boolean(cloud && cloud.enabled());
    status.email = status.enabled && cloud.email ? cloud.email() : null;
    return { ...status };
  };

  /** Depois de sair da nuvem: esquece versões, pendências e conflitos. Os dados locais ficam. */
  function reset() {
    return enqueue(() => {
      state.versions = {}; state.dirty = {}; state.conflicts = [];
      saveState();
      Object.assign(status, { online: null, lastSync: null, error: null });
      failedAt = 0;
    });
  }

  return { readAll, apply, sync, cloudStatus, reset };
}

module.exports = { createStorage };
