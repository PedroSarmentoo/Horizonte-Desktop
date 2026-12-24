'use strict';

const MERGEABLE_KEYS = new Set(['@horizonte:transactions', '@horizonte:accounts']);
const ACCOUNTS_KEY = '@horizonte:accounts';
const hasOwn = Object.prototype.hasOwnProperty;

/** Informa se a chave suporta junção de listas por id. */
function isMergeable(key) {
  return typeof key === 'string' && MERGEABLE_KEYS.has(key);
}

/** Valida um JSON de lista de objetos com id string não vazio e único. */
function parseList(text) {
  if (typeof text !== 'string') return null;
  let list;
  try {
    list = JSON.parse(text);
  } catch {
    return null;
  }
  if (!Array.isArray(list)) return null;
  const map = new Map();
  for (let i = 0; i < list.length; i++) {
    const item = list[i];
    if (item === null || typeof item !== 'object' || Array.isArray(item)) return null;
    const id = hasOwn.call(item, 'id') ? item.id : undefined;
    if (typeof id !== 'string' || id.length === 0) return null;
    if (map.has(id)) return null;
    map.set(id, item);
  }
  return { list, map };
}

/** Comparação estrutural que ignora ordem de chaves e trata undefined como ausente. */
function deepEqual(a, b) {
  if (a === b) return true;
  if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object') return false;
  const aIsArray = Array.isArray(a);
  if (aIsArray !== Array.isArray(b)) return false;
  if (aIsArray) {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) {
      if (!deepEqual(a[i], b[i])) return false;
    }
    return true;
  }
  const aKeys = Object.keys(a);
  let aCount = 0;
  for (let i = 0; i < aKeys.length; i++) {
    const k = aKeys[i];
    const av = a[k];
    if (av === undefined) continue;
    aCount++;
    if (!hasOwn.call(b, k) || b[k] === undefined || !deepEqual(av, b[k])) return false;
  }
  const bKeys = Object.keys(b);
  let bCount = 0;
  for (let i = 0; i < bKeys.length; i++) {
    if (b[bKeys[i]] !== undefined) bCount++;
  }
  return aCount === bCount;
}

/** Compara dois itens, ignorando balance em contas (campo derivado). */
function itemsEqual(a, b, ignoreBalance) {
  if (!ignoreBalance) return deepEqual(a, b);
  if (a === b) return true;
  const aKeys = Object.keys(a);
  let aCount = 0;
  for (let i = 0; i < aKeys.length; i++) {
    const k = aKeys[i];
    if (k === 'balance') continue;
    const av = a[k];
    if (av === undefined) continue;
    aCount++;
    if (!hasOwn.call(b, k) || b[k] === undefined || !deepEqual(av, b[k])) return false;
  }
  const bKeys = Object.keys(b);
  let bCount = 0;
  for (let i = 0; i < bKeys.length; i++) {
    const k = bKeys[i];
    if (k === 'balance') continue;
    if (b[k] !== undefined) bCount++;
  }
  return aCount === bCount;
}

/** Compara duas listas por ordem, ids e igualdade semântica dos itens. */
function listsEqual(a, b, ignoreBalance) {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i].id !== b[i].id) return false;
    if (!itemsEqual(a[i], b[i], ignoreBalance)) return false;
  }
  return true;
}

function getField(obj, key) {
  return obj && hasOwn.call(obj, key) ? obj[key] : undefined;
}

function setField(obj, key, value) {
  if (key === '__proto__') {
    Object.defineProperty(obj, key, { value, enumerable: true, configurable: true, writable: true });
  } else {
    obj[key] = value;
  }
}

/** Mantém o balance local ao adotar a versão remota de uma conta. */
function withLocalBalance(remoteItem, localItem) {
  const localBalance = getField(localItem, 'balance');
  const remoteBalance = getField(remoteItem, 'balance');
  if (deepEqual(localBalance, remoteBalance)) return remoteItem;
  const copy = {};
  const keys = Object.keys(remoteItem);
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i];
    if (k === 'balance' || remoteItem[k] === undefined) continue;
    setField(copy, k, remoteItem[k]);
  }
  if (localBalance !== undefined) copy.balance = localBalance;
  return copy;
}

/** Mescla um item presente nos dois lados; devolve null em conflito sem prefer. */
function mergePresentItem(baseItem, localItem, remoteItem, ignoreBalance, prefer) {
  if (itemsEqual(localItem, remoteItem, ignoreBalance)) return localItem;
  if (baseItem) {
    if (itemsEqual(localItem, baseItem, ignoreBalance)) {
      return ignoreBalance ? withLocalBalance(remoteItem, localItem) : remoteItem;
    }
    if (itemsEqual(remoteItem, baseItem, ignoreBalance)) return localItem;
  }

  const keys = new Set(Object.keys(localItem));
  const remoteKeys = Object.keys(remoteItem);
  for (let i = 0; i < remoteKeys.length; i++) keys.add(remoteKeys[i]);
  if (baseItem) {
    const baseKeys = Object.keys(baseItem);
    for (let i = 0; i < baseKeys.length; i++) keys.add(baseKeys[i]);
  }

  const merged = {};
  for (const k of keys) {
    const lv = getField(localItem, k);
    if (ignoreBalance && k === 'balance') {
      if (lv !== undefined) merged.balance = lv;
      continue;
    }
    const rv = getField(remoteItem, k);
    if (deepEqual(lv, rv)) {
      if (lv !== undefined) setField(merged, k, lv);
      continue;
    }
    if (baseItem) {
      const bv = getField(baseItem, k);
      if (deepEqual(lv, bv)) {
        if (rv !== undefined) setField(merged, k, rv);
        continue;
      }
      if (deepEqual(rv, bv)) {
        if (lv !== undefined) setField(merged, k, lv);
        continue;
      }
    }
    // Conflito no campo: decide conforme prefer ou aborta.
    if (prefer === 'local') {
      if (lv !== undefined) setField(merged, k, lv);
    } else if (prefer === 'cloud') {
      if (rv !== undefined) setField(merged, k, rv);
    } else {
      return null;
    }
  }
  return merged;
}

/** Verifica se a ordem local dos ids que existem na base coincide com a da base. */
function localOrderMatchesBase(base, local) {
  const localInBase = [];
  for (let i = 0; i < local.list.length; i++) {
    const id = local.list[i].id;
    if (base.map.has(id)) localInBase.push(id);
  }
  let idx = 0;
  for (let i = 0; i < base.list.length; i++) {
    const id = base.list[i].id;
    if (!local.map.has(id)) continue;
    if (localInBase[idx] !== id) return false;
    idx++;
  }
  return idx === localInBase.length;
}

/** Monta a ordem final em O(n): esqueleto + inserção após o antecessor mais próximo. */
function buildOrder(base, local, remote, mergedById) {
  const useRemoteSkeleton = localOrderMatchesBase(base, local);
  const skeletonList = useRemoteSkeleton ? remote.list : local.list;
  const otherList = useRemoteSkeleton ? local.list : remote.list;

  // Lista encadeada por Map para inserir após qualquer antecessor em O(1).
  let head = null;
  let tail = null;
  const next = new Map();
  const inResult = new Set();

  for (let i = 0; i < skeletonList.length; i++) {
    const id = skeletonList[i].id;
    if (!mergedById.has(id)) continue;
    if (head === null) {
      head = id;
    } else {
      next.set(tail, id);
    }
    tail = id;
    inResult.add(id);
  }

  let lastInResult = null;
  for (let i = 0; i < otherList.length; i++) {
    const id = otherList[i].id;
    if (!mergedById.has(id)) continue;
    if (inResult.has(id)) {
      lastInResult = id;
      continue;
    }
    if (lastInResult === null) {
      if (head !== null) next.set(id, head);
      head = id;
    } else {
      const after = next.get(lastInResult);
      if (after !== undefined) next.set(id, after);
      next.set(lastInResult, id);
    }
    inResult.add(id);
    lastInResult = id;
  }

  const ordered = [];
  for (let cur = head; cur !== null; cur = next.has(cur) ? next.get(cur) : null) {
    ordered.push(mergedById.get(cur));
  }
  return ordered;
}

/**
 * Faz junção de três vias (base, local, remoto) de listas identificadas por id.
 * Devolve o texto JSON mesclado ou null quando não é possível mesclar.
 */
function merge3(key, baseText, localText, remoteText, prefer) {
  if (!isMergeable(key)) return null;
  const local = parseList(localText);
  const remote = parseList(remoteText);
  if (!local || !remote) return null;
  const base = parseList(baseText) || { list: [], map: new Map() };
  const ignoreBalance = key === ACCOUNTS_KEY;

  const mergedById = new Map();

  // Percorre itens locais (sozinhos ou presentes nos dois lados).
  for (let i = 0; i < local.list.length; i++) {
    const localItem = local.list[i];
    const id = localItem.id;
    const baseItem = base.map.get(id);
    const remoteItem = remote.map.get(id);

    if (remoteItem !== undefined) {
      const merged = mergePresentItem(baseItem, localItem, remoteItem, ignoreBalance, prefer);
      if (merged === null) return null;
      mergedById.set(id, merged);
    } else if (baseItem === undefined || !itemsEqual(localItem, baseItem, ignoreBalance)) {
      // Criado localmente ou editado localmente enquanto excluído no remoto.
      mergedById.set(id, localItem);
    }
  }

  // Percorre itens presentes apenas no remoto.
  for (let i = 0; i < remote.list.length; i++) {
    const remoteItem = remote.list[i];
    const id = remoteItem.id;
    if (local.map.has(id)) continue;
    const baseItem = base.map.get(id);

    if (baseItem === undefined || !itemsEqual(remoteItem, baseItem, ignoreBalance)) {
      // Criado no remoto ou editado no remoto enquanto excluído no local.
      mergedById.set(id, remoteItem);
    }
  }

  const ordered = buildOrder(base, local, remote, mergedById);

  // Evita gravação ou envio à toa quando não há mudança semântica.
  if (listsEqual(ordered, remote.list, ignoreBalance)) return remoteText;
  if (listsEqual(ordered, local.list, ignoreBalance)) return localText;
  return JSON.stringify(ordered);
}

module.exports = { merge3, isMergeable };
