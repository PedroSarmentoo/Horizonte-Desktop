'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { isMergeable, merge3 } = require('./mergeLists');

const RETRY_AFTER_FAILURE_MS = 30000;
const MERGE_ATTEMPTS = 3;
const isEmpty = value => value === undefined || value === null || value === '[]' || value === '{}';
const LOCAL_ONLY_RE = /^@horizonte:(?:[a-z_]+_journal(?:_corrupt)?|corrupt:.*)$/;
// Diários de gravação e quarentena ficam só neste aparelho, nunca vão nem vêm da nuvem.
const isLocalOnly = key => LOCAL_ONLY_RE.test(key);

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
  const baseFile = path.join(dir, 'cloud-base.json'); // último valor igual ao da nuvem de cada lista mesclável
  const backups = path.join(dir, 'backups');
  let needsMerge = false; // a nuvem recusou uma lista mesclável: baixar, juntar e enviar de novo
  let queue = Promise.resolve();
  let failedAt = 0;
  const status = { enabled: false, online: null, pending: 0, conflicts: [], lastSync: null, error: null, revision: 0 };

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
    let text;
    try { text = fs.readFileSync(stateFile, 'utf8'); } catch { return { versions: {}, dirty: {}, conflicts: [] }; } // não existe: começa limpo
    try {
      const s = JSON.parse(text);
      return { versions: s.versions || {}, dirty: s.dirty || {}, conflicts: s.conflicts || [] };
    } catch {
      // Existe mas está ilegível: sem ele não se sabe o que ainda não foi enviado. Guarda cópias antes de recomeçar.
      const stamp = new Date().toISOString().replace(/[:.]/g, '-');
      try {
        fs.mkdirSync(backups, { recursive: true });
        fs.renameSync(stateFile, path.join(backups, `cloud-state-corrompido-${stamp}.json`));
        if (fs.existsSync(file)) fs.copyFileSync(file, path.join(backups, `pre-estado-corrompido-${stamp}.json`));
      } catch { /* sem permissão: segue, o backup diário continua valendo */ }
      return { versions: {}, dirty: {}, conflicts: [] };
    }
  }
  const state = loadState();
  let bases = {};
  try { bases = JSON.parse(fs.readFileSync(baseFile, 'utf8')) || {}; } catch { /* sem base: a junção vira união */ }
  const setBase = (key, value) => { if (isMergeable(key) && bases[key] !== value) { bases[key] = value; writeJson(baseFile, bases); } };
  const refreshStatus = () => {
    status.pending = Object.keys(state.dirty).length;
    status.conflicts = [...state.conflicts];
  };
  const saveState = () => { writeJson(stateFile, state); refreshStatus(); };
  // Migração: tira diários/quarentena do estado e apaga os que podem ter vindo de outro aparelho.
  (() => {
    const keys = new Set([...Object.keys(state.versions), ...Object.keys(state.dirty), ...state.conflicts].filter(isLocalOnly));
    if (!keys.size) return;
    const toRemove = [...keys].filter(key => state.versions[key] !== undefined && state.dirty[key] !== 'set');
    if (toRemove.length) {
      let data;
      try { data = load(); } catch { return; } // arquivo corrompido: não grava nada e mantém o estado
      let removed = false;
      for (const key of toRemove) {
        if (key in data) { delete data[key]; removed = true; }
      }
      if (removed) writeAtomic(data);
    }
    for (const key of keys) { delete state.versions[key]; delete state.dirty[key]; }
    state.conflicts = state.conflicts.filter(k => !keys.has(k));
    saveState();
  })();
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

  /**
   * Aplica { set: [[chave, valor]], remove: [chave], clear, base } em ordem; nunca sobrescreve arquivo corrompido.
   * `base` traz o que a tela tinha das listas mescláveis: se a nuvem trouxe algo depois, junta em vez de apagar.
   */
  function apply(change) {
    const run = enqueue(() => {
      for (const pair of change.set || []) {
        if (!Array.isArray(pair) || typeof pair[0] !== 'string' || typeof pair[1] !== 'string') throw new Error('Par chave/valor inválido.');
      }
      const data = load();
      dailyBackup();
      const forget = key => { if (isLocalOnly(key)) return; if (state.versions[key] !== undefined) state.dirty[key] = 'remove'; else delete state.dirty[key]; }; // antes: const forget = key => { if (state.versions[key] !== undefined) state.dirty[key] = 'remove'; else delete state.dirty[key]; };
      if (change.clear) for (const key of Object.keys(data)) { delete data[key]; forget(key); }
      for (const [key, value] of change.set || []) {
        // antes: data[key] = value;
        const seenByApp = change.base && typeof change.base[key] === 'string' ? change.base[key] : undefined;
        const stale = isMergeable(key) && seenByApp !== undefined && typeof data[key] === 'string' && data[key] !== seenByApp;
        const merged = stale ? merge3(key, seenByApp, value, data[key], 'local') : null;
        data[key] = merged === null ? value : merged;
        if (merged !== null && merged !== value) status.revision++; // a tela recarrega com o resultado da junção
        if (!isLocalOnly(key)) state.dirty[key] = 'set'; // antes: state.dirty[key] = 'set';
      }
      for (const key of change.remove || []) { delete data[key]; forget(key); }
      // A pendência vai ao disco antes dos dados: se o app morrer no meio, a edição não é tratada como "já enviada".
      saveState();
      writeAtomic(data);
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
    const newBases = [];
    let changed = false;
    for (const row of rows) {
      const key = row.key;
      if (isLocalOnly(key)) continue;
      seen.add(key);
      const dirty = state.dirty[key];
      if (dirty && state.versions[key] !== row.version) {
        // Mesmo valor nos dois lados não é conflito. Aparelho que nunca sincronizou a chave e só tem
        // lista vazia não pode apagar a da nuvem, nem escolhendo "este PC".
        const neverSynced = state.versions[key] === undefined && isEmpty(data[key]) && !isEmpty(row.value);
        // Listas: junta item por item; só é conflito se o mesmo item mudou nos dois lados (aí `policy` decide só ele).
        const merged = dirty === 'set' && isMergeable(key) && state.versions[key] !== undefined && typeof data[key] === 'string'
          ? merge3(key, bases[key], data[key], row.value, policy) : null;
        if (data[key] === row.value) { state.versions[key] = row.version; delete state.dirty[key]; }
        else if (neverSynced) { data[key] = row.value; state.versions[key] = row.version; delete state.dirty[key]; changed = true; }
        else if (merged !== null) {
          if (merged !== data[key]) { data[key] = merged; changed = true; }
          state.versions[key] = row.version;
          if (merged === row.value) delete state.dirty[key];
        }
        else if (policy === 'cloud') { if (data[key] !== row.value) changed = true; data[key] = row.value; state.versions[key] = row.version; delete state.dirty[key]; }
        else if (policy === 'local') state.versions[key] = row.version;
        else conflicts.add(key);
      } else if (!dirty) {
        if (data[key] !== row.value) changed = true;
        data[key] = row.value;
        state.versions[key] = row.version;
      }
      if (isMergeable(key) && state.versions[key] === row.version) newBases.push([key, row.value]);
    }
    for (const key of Object.keys(state.versions)) {
      if (seen.has(key) || isLocalOnly(key)) continue; // antes: if (seen.has(key)) continue;
      // apagada na nuvem
      if (state.dirty[key] === 'set') delete state.versions[key];
      else { if (key in data) changed = true; delete data[key]; delete state.versions[key]; delete state.dirty[key]; }
    }
    for (const key of Object.keys(data)) {
      if (!isLocalOnly(key) && !seen.has(key) && state.versions[key] === undefined) state.dirty[key] = 'set'; // antes: if (!seen.has(key) && state.versions[key] === undefined) state.dirty[key] = 'set';
    }
    state.conflicts = [...conflicts];
    writeAtomic(data);
    for (const [key, value] of newBases) setBase(key, value);
    saveState();
    if (changed) status.revision++; // o app aberto usa isto para recarregar os dados que vieram da nuvem
  }

  /** Envia uma chave pendente; se a nuvem estiver diferente, a chave vai para conflito. */
  async function pushKey(key) {
    const kind = state.dirty[key];
    if (!kind || state.conflicts.includes(key)) return;
    try {
      if (kind === 'set') {
        const data = load();
        if (typeof data[key] !== 'string') { delete state.dirty[key]; saveState(); return; } // nada local para enviar
        state.versions[key] = await cloud.put(key, data[key], state.versions[key] || 0);
        setBase(key, data[key]);
      } else {
        if (state.versions[key]) await cloud.remove(key, state.versions[key]);
        delete state.versions[key];
      }
      delete state.dirty[key];
    } catch (error) {
      if (error.kind !== 'conflict') throw error;
      // antes: state.conflicts.push(key);
      if (kind === 'set' && isMergeable(key)) needsMerge = true; else state.conflicts.push(key);
    }
    saveState();
  }

  async function pushAll() {
    for (const key of Object.keys(state.dirty)) await enqueue(() => pushKey(key));
  }

  let pushing = null;
  function pushSoon() {
    if (pushing || Date.now() - failedAt < RETRY_AFTER_FAILURE_MS) return pushing;
    pushing = pushAll().then(succeed).catch(fail).finally(() => { pushing = null; if (needsMerge) void sync(); });
    return pushing;
  }

  /** Baixa e envia. Chamado na abertura e por /api/cloud/sync. */
  function sync(policy) {
    status.enabled = Boolean(cloud && cloud.enabled());
    if (!status.enabled) return Promise.resolve(cloudStatus());
    const round = () => enqueue(() => { needsMerge = false; return pull(policy); })
      .then(() => { failedAt = 0; return pushAll(); });
    // Se outro aparelho gravar entre o nosso download e o envio, junta de novo.
    return (async () => { for (let i = 0; i < MERGE_ATTEMPTS; i++) { await round(); if (!needsMerge) break; } })()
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
      bases = {}; writeJson(baseFile, bases);
      saveState();
      Object.assign(status, { online: null, lastSync: null, error: null });
      failedAt = 0;
    });
  }

  return { readAll, apply, sync, cloudStatus, reset };
}

module.exports = { createStorage };
