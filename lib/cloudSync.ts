// Motor de sincronização do celular: espelha as chaves do AsyncStorage na tabela kv (Supabase).
// Porta de server/storage.js. O armazenamento local continua sendo a fonte que o app lê; a nuvem
// recebe as mudanças e é lida na abertura / ao voltar ao app. Estado do espelho (guardado no próprio
// armazenamento, fora do espelho): versions, dirty e conflicts.
import { CloudApi, CloudError } from './cloudClient';

export const RESERVED_PREFIX = '@horizonte:cloud';
export const STATE_KEY = `${RESERVED_PREFIX}_state`;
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

export const isReserved = (key: string) => key.startsWith(RESERVED_PREFIX);

export function createCloudSync(raw: RawStore, cloud: CloudApi, { now = () => Date.now(), pushDelay = PUSH_DELAY_MS }: { now?: () => number; pushDelay?: number } = {}) {
  let queue: Promise<unknown> = Promise.resolve();
  let failedAt = 0;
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
    for (const key of change.set || []) if (!isReserved(key)) s.dirty[key] = 'set';
    for (const key of change.remove || []) {
      if (isReserved(key)) continue;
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

  /** Baixa a nuvem. policy decide as chaves em conflito: 'cloud' ou 'local'. */
  async function pull(policy?: SyncPolicy): Promise<boolean> {
    const rows = await cloud.fetchAll();
    const s = await loadState();
    const localKeys = (await raw.getAllKeys()).filter(k => !isReserved(k));
    const local = new Map((await raw.multiGet(localKeys)).map(([k, v]) => [k, v] as const));
    const seen = new Set<string>();
    const conflicts = new Set<string>();
    const toSet: [string, string][] = [];
    const toRemove: string[] = [];
    for (const row of rows) {
      const key = row.key;
      if (isReserved(key)) continue;
      seen.add(key);
      const dirty = s.dirty[key];
      if (dirty && s.versions[key] !== row.version) {
        if (policy === 'cloud') { toSet.push([key, row.value]); s.versions[key] = row.version; delete s.dirty[key]; }
        else if (policy === 'local') s.versions[key] = row.version;
        else conflicts.add(key);
      } else if (!dirty) {
        if (local.get(key) !== row.value) toSet.push([key, row.value]);
        s.versions[key] = row.version;
      }
    }
    for (const key of Object.keys(s.versions)) {
      if (seen.has(key)) continue;
      if (s.dirty[key] === 'set') delete s.versions[key]; // apagada na nuvem, mas alterada aqui: reenvia
      else { if (local.has(key)) toRemove.push(key); delete s.versions[key]; delete s.dirty[key]; }
    }
    for (const key of localKeys) if (!seen.has(key) && s.versions[key] === undefined) s.dirty[key] = 'set';
    s.conflicts = [...conflicts];
    for (const [key, value] of toSet) await raw.setItem(key, value);
    for (const key of toRemove) await raw.removeItem(key);
    await saveState();
    return toSet.length > 0 || toRemove.length > 0;
  }

  async function pushKey(key: string) {
    const s = await loadState();
    const kind = s.dirty[key];
    if (!kind || s.conflicts.includes(key)) return;
    try {
      if (kind === 'set') {
        const value = await raw.getItem(key);
        if (value === null) { delete s.dirty[key]; }
        else { s.versions[key] = await cloud.put(key, value, s.versions[key] || 0); delete s.dirty[key]; }
      } else {
        if (s.versions[key]) await cloud.remove(key, s.versions[key]);
        delete s.versions[key];
        delete s.dirty[key];
      }
    } catch (error) {
      if ((error as CloudError).kind !== 'conflict') throw error;
      s.conflicts.push(key);
    }
    await saveState();
  }

  async function pushAll() {
    const s = await loadState();
    for (const key of Object.keys(s.dirty)) await enqueue(() => pushKey(key));
  }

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
        pushing = pushAll().then(succeed).catch(fail).finally(() => { pushing = null; status.syncing = false; emit(); });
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
      let changed = false;
      await enqueue(async () => { changed = await pull(policy); })
        .then(() => { failedAt = 0; return pushAll(); })
        .then(succeed)
        .catch(fail);
      status.syncing = false;
      await loadState().then(s => { status.pending = Object.keys(s.dirty).length; status.conflicts = [...s.conflicts]; });
      emit();
      if (changed) remoteListeners.forEach(l => l());
      return { ...status, conflicts: [...status.conflicts] };
    })();
  }

  return {
    track,
    write,
    sync,
    enqueue,
    status: () => ({ ...status, conflicts: [...status.conflicts] }),
    refreshStatus: async () => { status.enabled = await cloud.enabled(); const s = await loadState(); status.pending = Object.keys(s.dirty).length; status.conflicts = [...s.conflicts]; emit(); return { ...status }; },
    /** Esquece versões/pendências (ao sair da conta). */
    reset: () => enqueue(async () => { state = { versions: {}, dirty: {}, conflicts: [] }; await raw.removeItem(STATE_KEY); status.pending = 0; status.conflicts = []; status.lastSync = null; emit(); }),
    subscribe: (l: (s: SyncStatus) => void) => { listeners.add(l); return () => { listeners.delete(l); }; },
    onRemoteChange: (l: () => void) => { remoteListeners.add(l); return () => { remoteListeners.delete(l); }; },
  };
}
export type CloudSync = ReturnType<typeof createCloudSync>;
