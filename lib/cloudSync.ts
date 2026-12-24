// Motor de sincronização do celular: espelha as chaves do AsyncStorage na tabela kv (Supabase).
// Porta de server/storage.js. O armazenamento local continua sendo a fonte que o app lê; a nuvem
// recebe as mudanças e é lida na abertura / ao voltar ao app. Estado do espelho (guardado no próprio
// armazenamento, fora do espelho): versions, dirty e conflicts.
import { CloudApi, CloudError, CloudRow } from './cloudClient';
import { isMergeable, merge3 } from '../server/mergeLists';

export const RESERVED_PREFIX = '@horizonte:cloud';
export const STATE_KEY = `${RESERVED_PREFIX}_state`;
// Último valor igual ao da nuvem (na versão conhecida) de cada lista mesclável: mostra o que cada lado mudou.
export const baseKey = (key: string) => `${RESERVED_PREFIX}_base:${key}`;
const MERGE_ATTEMPTS = 3;
const RETRY_AFTER_FAILURE_MS = 30000;
const PUSH_DELAY_MS = 1500;

export type RawStore = {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
  getAllKeys(): Promise<readonly string[]>;
  multiGet(keys: readonly string[]): Promise<readonly (readonly [string, string | null])[]>;
};
export type SyncPolicy = 'cloud' | 'local';
export type SyncStatus = { enabled: boolean; online: boolean | null; syncing: boolean; pending: number; conflicts: string[]; lastSync: string | null; error: string | null };
type State = { versions: Record<string, number>; dirty: Record<string, 'set' | 'remove'>; conflicts: string[] };

const isEmpty = (value: string | null | undefined) => value === undefined || value === null || value === '[]' || value === '{}';
export const isReserved = (key: string) => key.startsWith(RESERVED_PREFIX);
const LOCAL_ONLY_RE = /^@horizonte:(?:[a-z_]+_journal(?:_corrupt)?|corrupt:.*)$/;
// Diários de gravação e quarentena ficam só neste aparelho, nunca vão nem vêm da nuvem.
export const isLocalOnly = (key: string) => LOCAL_ONLY_RE.test(key);

export function createCloudSync(raw: RawStore, cloud: CloudApi, { now = () => Date.now(), pushDelay = PUSH_DELAY_MS }: { now?: () => number; pushDelay?: number } = {}) {
  // Duas filas: `queue` só mexe no aparelho (rápida); `netQueue` conversa com a nuvem, uma operação por vez.
  // A rede nunca roda dentro de `queue`: antes rodava, e toda gravação do app esperava o download ou o envio terminar.
  let queue: Promise<unknown> = Promise.resolve();
  let netQueue: Promise<unknown> = Promise.resolve();
  const edits = new Map<string, number>(); // quantas vezes cada chave mudou aqui; mostra se mudou durante um envio
  let failedAt = 0;
  let needsMerge = false; // a nuvem recusou uma lista mesclável: baixar, juntar e enviar de novo
  let gate: ((job: () => Promise<boolean>) => Promise<boolean>) | null = null;
  let state: State | null = null;
  let pushTimer: ReturnType<typeof setTimeout> | null = null;
  let pushing: Promise<void> | null = null;
  const status: SyncStatus = { enabled: false, online: null, syncing: false, pending: 0, conflicts: [], lastSync: null, error: null };
  const listeners = new Set<(s: SyncStatus) => void>();
  const remoteListeners = new Set<() => void>();

  const emit = () => { const copy = { ...status, conflicts: [...status.conflicts] }; listeners.forEach(l => l(copy)); };
  const enqueue = <T,>(job: () => Promise<T>): Promise<T> => {
    const run = queue.then(job);
    queue = run.catch(() => undefined);
    return run;
  };
  const enqueueNet = <T,>(job: () => Promise<T>): Promise<T> => {
    const run = netQueue.then(job);
    netQueue = run.catch(() => undefined);
    return run;
  };

  async function loadState(): Promise<State> {
    if (state) return state;
    try {
      const s = JSON.parse((await raw.getItem(STATE_KEY)) || '{}');
      state = { versions: s.versions || {}, dirty: s.dirty || {}, conflicts: s.conflicts || [] };
    } catch { state = { versions: {}, dirty: {}, conflicts: [] }; }
    return state;
  }
  async function saveState() {
    const s = await loadState();
    await raw.setItem(STATE_KEY, JSON.stringify(s));
    status.pending = Object.keys(s.dirty).length;
    status.conflicts = [...s.conflicts];
    emit();
  }

  // ---------- gravações locais (chamadas pelo armazenamento com espelho) ----------

  async function mark(change: { set?: readonly string[]; remove?: readonly string[] }) {
    const s = await loadState();
    for (const key of [...(change.set || []), ...(change.remove || [])]) edits.set(key, (edits.get(key) || 0) + 1);
    for (const key of change.set || []) if (!isReserved(key) && !isLocalOnly(key)) s.dirty[key] = 'set'; // antes: for (const key of change.set || []) if (!isReserved(key)) s.dirty[key] = 'set';
    for (const key of change.remove || []) {
      if (isReserved(key) || isLocalOnly(key)) continue; // antes: if (isReserved(key)) continue;
      if (s.versions[key] !== undefined) s.dirty[key] = 'remove'; else delete s.dirty[key];
    }
    await saveState();
  }

  /** Registra mudanças já feitas no armazenamento local e agenda o envio. */
  function track(change: { set?: readonly string[]; remove?: readonly string[] }): Promise<void> {
    return enqueue(() => mark(change)).then(() => { void pushSoon(); });
  }

  /** Grava e registra a mudança no MESMO passo da fila: nenhum download entra entre a gravação e a marca de pendente. */
  function write(job: () => Promise<unknown>, change: { set?: readonly string[]; remove?: readonly string[] }): Promise<void> {
    return enqueue(async () => { await job(); await mark(change); }).then(() => { void pushSoon(); });
  }

  // ---------- nuvem ----------

  function fail(error: unknown) {
    const e = error as CloudError;
    if (e.kind === 'offline') status.online = false;
    status.error = e.kind === 'offline' ? 'Sem conexão com a nuvem.' : String(e.message || e);
    failedAt = now();
  }
  const succeed = () => { status.online = true; status.error = null; status.lastSync = new Date(now()).toISOString(); };

  /**
   * Baixa a nuvem. policy decide as chaves em conflito: 'cloud' ou 'local'. Roda em netQueue: nenhum envio nosso
   * acontece entre o download e a aplicação. O que o usuário gravar durante o download já está marcado como pendente.
   */
  async function pull(policy?: SyncPolicy): Promise<boolean> {
    const rows = await cloud.fetchAll();
    // antes: return enqueue(() => applyRows(rows, policy));
    // Com o app aberto, aplica dentro da fila da loja: nenhuma gravação sai de uma lista anterior ao que chegou.
    const apply = () => enqueue(() => applyRows(rows, policy));
    if (gate) { await gate(apply); return false; } // a loja já recarregou
    return apply();
  }

  async function applyRows(rows: CloudRow[], policy?: SyncPolicy): Promise<boolean> {
    const s = await loadState();
    const localKeys = (await raw.getAllKeys()).filter(k => !isReserved(k) && !isLocalOnly(k)); // antes: const localKeys = (await raw.getAllKeys()).filter(k => !isReserved(k));
    const local = new Map((await raw.multiGet(localKeys)).map(([k, v]) => [k, v] as const));
    const seen = new Set<string>();
    const conflicts = new Set<string>();
    const toSet: [string, string][] = [];
    const toRemove: string[] = [];
    const bases: [string, string][] = [];
    for (const row of rows) {
      const key = row.key;
      if (isReserved(key) || isLocalOnly(key)) continue; // antes: if (isReserved(key)) continue;
      seen.add(key);
      // Mudança local sem marca de pendente (as versões até a 1.4.2 gravavam lançamentos assim): a nuvem não mudou
      // desde a última vez, então a diferença é daqui. Envia em vez de apagar.
      if (!s.dirty[key] && s.versions[key] === row.version && !isEmpty(local.get(key)) && local.get(key) !== row.value) s.dirty[key] = 'set';
      const dirty = s.dirty[key];
      if (dirty && s.versions[key] !== row.version) {
        // Mesmo valor nos dois lados não é conflito. Aparelho que nunca sincronizou a chave e só tem
        // lista vazia não pode apagar a da nuvem, nem escolhendo "este aparelho".
        const neverSynced = s.versions[key] === undefined && isEmpty(local.get(key)) && !isEmpty(row.value);
        // Listas: junta item por item; só é conflito se o mesmo item mudou nos dois lados (aí `policy` decide só ele).
        const merged = dirty === 'set' && isMergeable(key) && s.versions[key] !== undefined && local.get(key) != null
          ? merge3(key, await raw.getItem(baseKey(key)), local.get(key)!, row.value, policy) : null;
        if (local.get(key) === row.value) { s.versions[key] = row.version; delete s.dirty[key]; }
        else if (neverSynced) { toSet.push([key, row.value]); s.versions[key] = row.version; delete s.dirty[key]; }
        else if (merged !== null) {
          if (merged !== local.get(key)) toSet.push([key, merged]);
          s.versions[key] = row.version;
          if (merged === row.value) delete s.dirty[key];
        }
        else if (policy === 'cloud') { toSet.push([key, row.value]); s.versions[key] = row.version; delete s.dirty[key]; }
        else if (policy === 'local') s.versions[key] = row.version;
        else conflicts.add(key);
      } else if (!dirty) {
        if (local.get(key) !== row.value) toSet.push([key, row.value]);
        s.versions[key] = row.version;
      }
      if (isMergeable(key) && s.versions[key] === row.version) bases.push([baseKey(key), row.value]);
    }
    for (const key of Object.keys(s.versions)) {
      if (seen.has(key) || isLocalOnly(key)) continue; // antes: if (seen.has(key)) continue;
      if (s.dirty[key] === 'set') delete s.versions[key]; // apagada na nuvem, mas alterada aqui: reenvia
      else { if (local.has(key)) toRemove.push(key); delete s.versions[key]; delete s.dirty[key]; }
    }
    for (const key of localKeys) if (!seen.has(key) && s.versions[key] === undefined) s.dirty[key] = 'set';
    s.conflicts = [...conflicts];
    for (const [key, value] of toSet) await raw.setItem(key, value);
    for (const key of toRemove) await raw.removeItem(key);
    // Depois dos valores e antes do estado: se o app fechar no meio, a próxima junção chega ao mesmo resultado.
    for (const [key, value] of bases) await raw.setItem(key, value);
    await saveState();
    return toSet.length > 0 || toRemove.length > 0;
  }

  /** Envia uma chave. Roda em netQueue; só a leitura e o registro do resultado passam pela fila do aparelho. */
  async function pushKey(key: string) {
    const job = await enqueue(async () => {
      const s = await loadState();
      const kind = s.dirty[key];
      if (!kind || s.conflicts.includes(key)) return null;
      const value = kind === 'set' ? await raw.getItem(key) : null;
      const version = s.versions[key] || 0;
      if (kind === 'set' ? value === null : !version) { // nada a enviar
        delete s.dirty[key];
        await saveState();
        return null;
      }
      return { value, version, edit: edits.get(key) || 0 };
    });
    if (!job) return;
    let version: number | undefined;
    let conflict = false;
    try {
      if (job.value !== null) version = await cloud.put(key, job.value, job.version);
      else await cloud.remove(key, job.version);
    } catch (error) {
      if ((error as CloudError).kind !== 'conflict') throw error;
      conflict = true;
    }
    await enqueue(async () => {
      const s = await loadState();
      // antes: if (conflict) { if (!s.conflicts.includes(key)) s.conflicts.push(key); }
      if (conflict && job.value !== null && isMergeable(key)) needsMerge = true;
      else if (conflict) { if (!s.conflicts.includes(key)) s.conflicts.push(key); }
      else {
        if (version === undefined) delete s.versions[key]; else s.versions[key] = version;
        if (version !== undefined && isMergeable(key)) await raw.setItem(baseKey(key), job.value!); // o que foi enviado, não o atual
        if ((edits.get(key) || 0) === job.edit) delete s.dirty[key];
        // Mudou durante o envio: continua pendente. Se foi apagada antes de ter versão, a marca é refeita agora.
        else if (version !== undefined && !s.dirty[key]) s.dirty[key] = 'remove';
      }
      await saveState();
    });
  }

  async function pushAll() {
    const s = await loadState();
    for (const key of Object.keys(s.dirty)) await enqueueNet(() => pushKey(key));
  }

  const hasWork = async () => { const s = await loadState(); return Object.keys(s.dirty).some(key => !s.conflicts.includes(key)); };

  function pushSoon(): Promise<void> | null {
    if (pushing) return pushing;
    if (pushTimer) return null;
    const cooldown = failedAt ? RETRY_AFTER_FAILURE_MS - (now() - failedAt) : 0;
    const wait = Math.max(pushDelay, cooldown);
    pushTimer = setTimeout(() => {
      pushTimer = null;
      void cloud.enabled().then(enabled => {
        if (!enabled) return;
        status.syncing = true; emit();
        let sent = false;
        pushing = pushAll().then(() => { sent = true; succeed(); }).catch(fail).finally(() => {
          pushing = null; status.syncing = false; emit();
          // Gravação feita durante o envio: agenda outro. Depois de uma falha não insiste sozinho (bateria):
          // tenta de novo na próxima gravação ou quando o app voltar à tela.
          if (sent && needsMerge) void sync();
          else if (sent) void hasWork().then(more => { if (more) void pushSoon(); });
        });
      });
    }, wait);
    return null;
  }

  /** Baixa e envia. Devolve o estado; avisa quem escuta se a nuvem trouxe mudanças. */
  function sync(policy?: SyncPolicy): Promise<SyncStatus> {
    return (async () => {
      status.enabled = await cloud.enabled();
      if (!status.enabled) { emit(); return { ...status }; }
      status.syncing = true; emit();
      const round = () => enqueueNet(async () => {
        needsMerge = false;
        // Avisa o app logo após aplicar, antes dos envios: até recarregar, a tela tem a lista antiga, e salvar
        // nesse intervalo sobrescreveria o que veio do outro aparelho. (antes: avisava só depois de pushAll)
        if (await pull(policy)) remoteListeners.forEach(l => l());
      })
        .then(() => { failedAt = 0; return pushAll(); });
      // Se outro aparelho gravar entre o nosso download e o envio, junta de novo.
      await (async () => { for (let i = 0; i < MERGE_ATTEMPTS; i++) { await round(); if (!needsMerge) break; } })()
        .then(succeed)
        .catch(fail);
      status.syncing = false;
      await loadState().then(s => { status.pending = Object.keys(s.dirty).length; status.conflicts = [...s.conflicts]; });
      emit();
      return { ...status, conflicts: [...status.conflicts] };
    })();
  }

  /** Migração: tira diários/quarentena do estado e apaga os que podem ter vindo de outro aparelho. */
  function prepare(): Promise<void> {
    return enqueue(async () => {
      const s = await loadState();
      const keys = new Set([...Object.keys(s.versions), ...Object.keys(s.dirty), ...s.conflicts].filter(isLocalOnly));
      if (!keys.size) return;
      for (const key of keys) {
        if (s.versions[key] !== undefined && s.dirty[key] !== 'set') await raw.removeItem(key);
      }
      for (const key of keys) { delete s.versions[key]; delete s.dirty[key]; }
      s.conflicts = s.conflicts.filter(k => !keys.has(k));
      await saveState();
    });
  }

  return {
    prepare,
    track,
    write,
    sync,
    enqueue,
    status: () => ({ ...status, conflicts: [...status.conflicts] }),
    refreshStatus: async () => { status.enabled = await cloud.enabled(); const s = await loadState(); status.pending = Object.keys(s.dirty).length; status.conflicts = [...s.conflicts]; emit(); return { ...status }; },
    /** Esquece versões/pendências (ao sair da conta). */
    reset: () => enqueueNet(() => enqueue(async () => { state = { versions: {}, dirty: {}, conflicts: [] }; await raw.removeItem(STATE_KEY); for (const key of await raw.getAllKeys()) if (key.startsWith(baseKey(''))) await raw.removeItem(key); status.pending = 0; status.conflicts = []; status.lastSync = null; emit(); })),
    /** A loja aberta entra aqui: roda `job` na fila de gravações dela e recarrega se algo mudou. */
    setGate: (g: typeof gate) => { gate = g; return () => { if (gate === g) gate = null; }; },
    subscribe: (l: (s: SyncStatus) => void) => { listeners.add(l); return () => { listeners.delete(l); }; },
    onRemoteChange: (l: () => void) => { remoteListeners.add(l); return () => { remoteListeners.delete(l); }; },
  };
}
export type CloudSync = ReturnType<typeof createCloudSync>;
