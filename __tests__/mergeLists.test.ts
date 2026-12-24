import { isMergeable, merge3 } from '../server/mergeLists';

const TX = '@horizonte:transactions';
const ACC = '@horizonte:accounts';

const json = (value: unknown): string => JSON.stringify(value);

function parseMerged<T = Record<string, unknown>>(text: string | null): T[] {
  expect(text).not.toBeNull();
  if (text === null) throw new Error('Esperava texto JSON mesclado.');
  return JSON.parse(text) as T[];
}

describe('isMergeable', () => {
  test('aceita apenas transações e contas', () => {
    expect(isMergeable(TX)).toBe(true);
    expect(isMergeable(ACC)).toBe(true);
    expect(isMergeable('@horizonte:settings')).toBe(false);
    expect(isMergeable('@horizonte:categories')).toBe(false);
    expect(isMergeable('')).toBe(false);
  });
});

describe('merge3 - validação e casos inválidos', () => {
  test('devolve null para chave não mesclável', () => {
    expect(merge3('@horizonte:settings', '[]', '[]', '[]')).toBeNull();
  });

  test('devolve null para lista local ou remota inválida', () => {
    const valid = json([{ id: '1', amount: 10 }]);
    const invalids = [
      'não é json',
      '{}',
      '123',
      '[null]',
      '[[]]',
      '[{}]',
      json([{ id: '' }]),
      json([{ id: 123 }]),
      json([{ id: '1' }, { id: '1' }]),
    ];

    for (const bad of invalids) {
      expect(merge3(TX, '[]', bad, valid)).toBeNull();
      expect(merge3(TX, '[]', valid, bad)).toBeNull();
    }
    expect(merge3(TX, '[]', null as unknown as string, valid)).toBeNull();
    expect(merge3(TX, '[]', valid, undefined as unknown as string)).toBeNull();
  });

  test('trata base null, undefined ou inválida como base vazia (união)', () => {
    const local = json([{ id: '1', title: 'Café' }]);
    const remote = json([{ id: '2', title: 'Almoço' }]);

    for (const badBase of [null, undefined, '{invalido', '{}', json([{ id: 'x' }, { id: 'x' }])]) {
      const merged = parseMerged(merge3(TX, badBase, local, remote));
      expect(merged).toEqual([
        { id: '1', title: 'Café' },
        { id: '2', title: 'Almoço' },
      ]);
    }
  });
});

describe('merge3 - criações, exclusões e igualdade estrutural', () => {
  test('junta criações nos dois lados', () => {
    const base = json([{ id: '1', amount: 50 }]);
    const local = json([
      { id: '1', amount: 50 },
      { id: '2', amount: 20 },
    ]);
    const remote = json([
      { id: '1', amount: 50 },
      { id: '3', amount: 30 },
    ]);

    const merged = parseMerged(merge3(TX, base, local, remote));
    expect(merged).toEqual([
      { id: '1', amount: 50 },
      { id: '2', amount: 20 },
      { id: '3', amount: 30 },
    ]);
  });

  test('exclusão contra lado intacto remove o item', () => {
    const base = json([
      { id: '1', amount: 10 },
      { id: '2', amount: 20 },
      { id: '3', amount: 30 },
    ]);
    // Local excluiu 2; remoto excluiu 3.
    const local = json([
      { id: '1', amount: 10 },
      { id: '3', amount: 30 },
    ]);
    const remote = json([
      { id: '1', amount: 10 },
      { id: '2', amount: 20 },
    ]);

    const merged = parseMerged(merge3(TX, base, local, remote));
    expect(merged).toEqual([{ id: '1', amount: 10 }]);
  });

  test('exclusão contra lado editado preserva a versão editada', () => {
    const base = json([
      { id: '1', amount: 10 },
      { id: '2', amount: 20 },
    ]);
    // Local excluiu 1 e editou 2; remoto editou 1 e excluiu 2.
    const local = json([{ id: '2', amount: 25 }]);
    const remote = json([{ id: '1', amount: 15 }]);

    const merged = parseMerged(merge3(TX, base, local, remote));
    expect(merged).toEqual([
      { id: '2', amount: 25 },
      { id: '1', amount: 15 },
    ]);
  });

  test('ignora ordem das chaves e devolve remoteText ou localText sem mudança semântica', () => {
    const base = json([{ id: '1', amount: 10, meta: { a: 1, b: 2 } }]);
    const local = '[\n  { "meta": { "b": 2, "a": 1 }, "amount": 10, "id": "1" }\n]';
    const remote = '[{"id":"1","amount":10,"meta":{"a":1,"b":2}}]';

    // Sem mudança semântica em relação ao remoto: devolve o próprio remoteText.
    expect(merge3(TX, base, local, remote)).toBe(remote);

    // Só local mudou: devolve o próprio localText.
    const localEdited = '[\n  { "amount": 99, "id": "1", "meta": { "b": 2, "a": 1 } }\n]';
    expect(merge3(TX, base, localEdited, remote)).toBe(localEdited);
  });
});

describe('merge3 - mesclagem campo a campo e conflitos', () => {
  test('mescla campos diferentes alterados no mesmo item, incluindo remoção de campo', () => {
    const base = json([{ id: '1', amount: 100, note: 'antiga', tag: 'fixo', category: 'casa' }]);
    const local = json([{ id: '1', amount: 120, tag: 'fixo', category: 'casa' }]); // editou amount e removeu note
    const remote = json([{ id: '1', amount: 100, note: 'antiga', tag: 'mensal', category: 'casa', paid: true }]);

    const merged = parseMerged(merge3(TX, base, local, remote));
    expect(merged).toEqual([
      { id: '1', amount: 120, tag: 'mensal', category: 'casa', paid: true },
    ]);
    expect('note' in merged[0]).toBe(false);
  });

  test('mesmo campo alterado igual nos dois lados não gera conflito', () => {
    const base = json([{ id: '1', amount: 10, meta: { a: 1, b: 2 } }]);
    const local = json([{ id: '1', amount: 20, meta: { b: 3, a: 1 }, note: 'local' }]);
    const remote = json([{ id: '1', amount: 20, meta: { a: 1, b: 3 }, paid: true }]);

    const merged = parseMerged(merge3(TX, base, local, remote));
    expect(merged).toEqual([
      { id: '1', amount: 20, meta: { b: 3, a: 1 }, note: 'local', paid: true },
    ]);
  });

  test('conflito no mesmo campo respeita prefer: undefined (null), local e cloud', () => {
    const base = json([{ id: '1', amount: 10, note: 'a', tag: 'x' }]);
    const local = json([{ id: '1', amount: 20, note: 'local', tag: 'x' }]);
    const remote = json([{ id: '1', amount: 30, note: 'a', tag: 'remoto' }]);

    expect(merge3(TX, base, local, remote)).toBeNull();
    expect(parseMerged(merge3(TX, base, local, remote, 'local'))).toEqual([
      { id: '1', amount: 20, note: 'local', tag: 'remoto' },
    ]);
    expect(parseMerged(merge3(TX, base, local, remote, 'cloud'))).toEqual([
      { id: '1', amount: 30, note: 'local', tag: 'remoto' },
    ]);
  });

  test('remoção de campo contra edição no mesmo campo é conflito', () => {
    const base = json([{ id: '1', note: 'inicial' }]);
    const local = json([{ id: '1' }]);
    const remote = json([{ id: '1', note: 'editada' }]);

    expect(merge3(TX, base, local, remote)).toBeNull();
    expect(parseMerged(merge3(TX, base, local, remote, 'local'))).toEqual([{ id: '1' }]);
    expect(merge3(TX, base, local, remote, 'cloud')).toBe(remote);
  });

  test('item ausente na base com campo diferente nos dois lados é conflito', () => {
    const local = json([{ id: '1', amount: 10, note: 'igual' }]);
    const remote = json([{ id: '1', amount: 20, note: 'igual' }]);

    expect(merge3(TX, null, local, remote)).toBeNull();
    expect(merge3(TX, null, local, remote, 'local')).toBe(local);
    expect(merge3(TX, null, local, remote, 'cloud')).toBe(remote);
  });
});

describe('merge3 - contas e campo balance', () => {
  test('ignora balance na igualdade e devolve remoteText quando só balance difere', () => {
    const base = json([{ id: 'a1', name: 'Carteira', balance: 100 }]);
    const local = json([{ id: 'a1', name: 'Carteira', balance: 450 }]);
    const remote = json([{ id: 'a1', name: 'Carteira', balance: 200 }]);

    expect(merge3(ACC, base, local, remote)).toBe(remote);
  });

  test('balance nunca gera conflito e usa o valor local ao mesclar', () => {
    const base = json([{ id: 'a1', name: 'Banco', color: 'blue', balance: 100 }]);
    const local = json([{ id: 'a1', name: 'Banco', color: 'green', balance: 500 }]);
    const remote = json([{ id: 'a1', name: 'Banco PJ', color: 'blue', balance: 250 }]);

    const merged = parseMerged(merge3(ACC, base, local, remote));
    expect(merged).toEqual([{ id: 'a1', name: 'Banco PJ', color: 'green', balance: 500 }]);
  });

  test('conta excluída no remoto com apenas balance alterado no local continua excluída', () => {
    const base = json([
      { id: 'a1', name: 'Principal', balance: 10 },
      { id: 'a2', name: 'Antiga', balance: 20 },
    ]);
    const local = json([
      { id: 'a1', name: 'Principal', balance: 10 },
      { id: 'a2', name: 'Antiga', balance: 99 },
    ]);
    const remote = json([{ id: 'a1', name: 'Principal', balance: 10 }]);

    expect(merge3(ACC, base, local, remote)).toBe(remote);
  });

  test('em transações, um campo balance não é ignorado', () => {
    const base = json([{ id: 't1', balance: 10 }]);
    const local = json([{ id: 't1', balance: 20 }]);
    const remote = json([{ id: 't1', balance: 30 }]);

    expect(merge3(TX, base, local, remote)).toBeNull();
  });
});

describe('merge3 - ordem das contas e inserções', () => {
  test('preserva reordenação feita apenas no remoto (primeira conta é a principal)', () => {
    const base = json([
      { id: 'a1', name: 'A', balance: 0 },
      { id: 'a2', name: 'B', balance: 0 },
    ]);
    // Local não reordenou, apenas criou a3 depois de a1.
    const local = json([
      { id: 'a1', name: 'A', balance: 0 },
      { id: 'a3', name: 'C', balance: 0 },
      { id: 'a2', name: 'B', balance: 0 },
    ]);
    // Remoto promoveu a2 para principal.
    const remote = json([
      { id: 'a2', name: 'B', balance: 0 },
      { id: 'a1', name: 'A', balance: 0 },
    ]);

    const merged = parseMerged<{ id: string }>(merge3(ACC, base, local, remote));
    expect(merged.map(a => a.id)).toEqual(['a2', 'a1', 'a3']);
  });

  test('preserva reordenação feita apenas no local (primeira conta é a principal)', () => {
    const base = json([
      { id: 'a1', name: 'A', balance: 0 },
      { id: 'a2', name: 'B', balance: 0 },
    ]);
    // Local promoveu a2 para principal.
    const local = json([
      { id: 'a2', name: 'B', balance: 0 },
      { id: 'a1', name: 'A', balance: 0 },
    ]);
    // Remoto manteve ordem e adicionou a3 no final.
    const remote = json([
      { id: 'a1', name: 'A', balance: 0 },
      { id: 'a2', name: 'B', balance: 0 },
      { id: 'a3', name: 'C', balance: 0 },
    ]);

    const merged = parseMerged<{ id: string }>(merge3(ACC, base, local, remote));
    expect(merged.map(a => a.id)).toEqual(['a2', 'a3', 'a1']);
  });

  test('itens sem antecessor vão para o começo mantendo ordem relativa entre si', () => {
    const base = json([
      { id: 'a1', name: 'A', balance: 0 },
      { id: 'a2', name: 'B', balance: 0 },
    ]);
    const local = json([
      { id: 'n1', name: 'Nova 1', balance: 0 },
      { id: 'n2', name: 'Nova 2', balance: 0 },
      { id: 'a1', name: 'A', balance: 0 },
      { id: 'a2', name: 'B', balance: 0 },
    ]);
    const remote = json([
      { id: 'a2', name: 'B', balance: 0 },
      { id: 'a1', name: 'A', balance: 0 },
    ]);

    const merged = parseMerged<{ id: string }>(merge3(ACC, base, local, remote));
    expect(merged.map(a => a.id)).toEqual(['n1', 'n2', 'a2', 'a1']);
  });
});

describe('merge3 - idempotência e desempenho', () => {
  test('é idempotente: merge3(base, resultado, remoto) === resultado', () => {
    const base = json([
      { id: '1', amount: 10, note: 'a' },
      { id: '2', amount: 20, note: 'b' },
      { id: '3', amount: 30, note: 'c' },
    ]);
    const local = json([
      { id: '1', amount: 15, note: 'a' },
      { id: '4', amount: 40, note: 'd' },
    ]); // excluiu 2 e 3, editou 1, criou 4
    const remote = json([
      { id: '3', amount: 35, note: 'c' },
      { id: '1', amount: 10, note: 'remoto' },
      { id: '2', amount: 20, note: 'b' },
      { id: '5', amount: 50, note: 'e' },
    ]); // reordenou 3, editou 3 e note de 1, criou 5

    const first = merge3(TX, base, local, remote);
    expect(first).not.toBeNull();
    const second = merge3(TX, base, first as string, remote);
    expect(second).toBe(first);
  });

  test('é idempotente também com resolução de conflito via prefer', () => {
    const base = json([{ id: '1', amount: 10, note: 'a' }]);
    const local = json([{ id: '1', amount: 20, note: 'a' }]);
    const remote = json([{ id: '1', amount: 30, note: 'b' }]);

    const firstLocal = merge3(TX, base, local, remote, 'local');
    expect(firstLocal).not.toBeNull();
    expect(merge3(TX, base, firstLocal as string, remote, 'local')).toBe(firstLocal);

    const firstCloud = merge3(TX, base, local, remote, 'cloud');
    expect(firstCloud).toBe(remote);
    expect(merge3(TX, base, firstCloud as string, remote, 'cloud')).toBe(firstCloud);
  });

  test('mescla 5000 itens em menos de 1 segundo', () => {
    const baseItems = [];
    const localItems = [];
    const remoteItems = [];

    for (let i = 0; i < 5000; i++) {
      const item = { id: `tx-${i}`, amount: i, note: `n-${i}` };
      baseItems.push(item);
      if (i % 10 === 0) {
        localItems.push({ ...item, amount: i + 1 });
        remoteItems.push({ ...item, note: `r-${i}` });
      } else if (i % 10 === 1) {
        // Excluído no local, intacto no remoto.
        remoteItems.push(item);
      } else {
        localItems.push(item);
        remoteItems.push(item);
      }
    }
    localItems.push({ id: 'tx-local-new', amount: 999, note: 'local' });
    remoteItems.push({ id: 'tx-remote-new', amount: 888, note: 'remote' });

    const baseText = json(baseItems);
    const localText = json(localItems);
    const remoteText = json(remoteItems);

    const start = Date.now();
    const mergedText = merge3(TX, baseText, localText, remoteText);
    const elapsedMs = Date.now() - start;

    const merged = parseMerged<{ id: string; amount: number; note: string }>(mergedText);
    expect(elapsedMs).toBeLessThan(1000);
    // 5000 - 500 excluídos + 2 criados = 4502 itens.
    expect(merged).toHaveLength(4502);
    expect(merged[0]).toEqual({ id: 'tx-0', amount: 1, note: 'r-0' });
  });
});
