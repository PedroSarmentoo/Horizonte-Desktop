// Substitui o AsyncStorage na web: mesma API, dados guardados no servidor local (server/storage.js).
// O cache em memória é carregado antes de o app renderizar; escritas vão ao servidor em ordem e
// só alteram o cache depois que o servidor confirma.
import { isMergeable } from '../server/mergeLists';

let cache: Record<string, string> | null = null;
let writes: Promise<unknown> = Promise.resolve();

type Change = { set?: [string, string][]; remove?: string[]; clear?: boolean };

export async function loadServerStorage(): Promise<void> {
  const response = await fetch('/api/storage');
  if (!response.ok) throw new Error(`Servidor de dados respondeu ${response.status}.`);
  cache = await response.json();
}

/** Relê os dados do servidor (depois que a nuvem trouxe mudanças), esperando as escritas em andamento. */
export function refreshServerStorage(): Promise<void> {
  // Dentro da fila das escritas: nenhuma gravação conclui entre a leitura e a troca do cache.
  const run = writes.then(async () => {
    const response = await fetch('/api/storage');
    if (!response.ok) throw new Error(`Servidor de dados respondeu ${response.status}.`);
    cache = await response.json();
  });
  writes = run.catch(() => undefined);
  return run;
}

function loaded() {
  if (!cache) throw new Error('Armazenamento ainda não carregado.');
  return cache;
}

function persist(change: Change): Promise<void> {
  const run = writes.then(async () => {
    // O cache só é trocado dentro da fila da loja (reloadData), então é a mesma lista que a tela usou para gravar.
    const known = loaded();
    const listed = (change.set || []).map(([key]) => key).filter(key => isMergeable(key) && known[key] !== undefined);
    const body = listed.length ? { ...change, base: Object.fromEntries(listed.map(key => [key, known[key]])) } : change;
    // antes: body: JSON.stringify(change)
    const response = await fetch('/api/storage', { method: 'POST', body: JSON.stringify(body) });
    if (!response.ok) throw new Error(`Falha ao gravar dados (${response.status}).`);
    const data = loaded();
    if (change.clear) for (const key of Object.keys(data)) delete data[key];
    for (const [key, value] of change.set || []) data[key] = value;
    for (const key of change.remove || []) delete data[key];
  });
  writes = run.catch(() => undefined);
  return run;
}

const AsyncStorage = {
  async getItem(key: string) { const value = loaded()[key]; return value === undefined ? null : value; },
  setItem: (key: string, value: string) => persist({ set: [[key, value]] }),
  removeItem: (key: string) => persist({ remove: [key] }),
  async getAllKeys() { return Object.keys(loaded()); },
  async multiGet(keys: readonly string[]) { const data = loaded(); return keys.map(key => [key, data[key] === undefined ? null : data[key]] as [string, string | null]); },
  multiSet: (pairs: readonly (readonly [string, string])[]) => persist({ set: pairs.map(([key, value]) => [key, value] as [string, string]) }),
  multiRemove: (keys: readonly string[]) => persist({ remove: [...keys] }),
  clear: () => persist({ clear: true }),
};

export default AsyncStorage;
