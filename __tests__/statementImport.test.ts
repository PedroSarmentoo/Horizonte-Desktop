import { buildDrafts, findCatalogEntry, sanitizeCatalog, CatalogEntry, learnCategory, parseExtraction, reconcile, resolveDate, stableId, toDraft, DraftContext } from '../lib/statementImport';
import { DEFAULT_TAGS } from '../constants/types';

const fixture = (name: string) => require(`./fixtures/statement-${name}.json`);
const tags = DEFAULT_TAGS.map(tag => tag.label);
const ctx = (patch: Partial<DraftContext> = {}): DraftContext => ({ accountId: 'card', year: 2026, today: '2026-12-10', categoryMemory: {}, tags, ...patch });
const row = (patch: object = {}) => ({ descricao: 'Padaria', valor: 10, tipo: 'despesa' as const, data: '10/11', categoria: 'Alimentação', ...patch });

describe('parseExtraction', () => {
  it('lê as respostas reais da IA (3 prints)', () => {
    expect(parseExtraction(fixture('cartao1'))).toHaveLength(6);
    expect(parseExtraction(fixture('cartao2'))).toHaveLength(8);
    expect(parseExtraction(fixture('conta'))).toHaveLength(16);
  });
  it.each([
    [null, 'vazia'], [{}, 'lancamentos'], [{ lancamentos: 'x' }, 'lancamentos'],
    [{ lancamentos: [null] }, 'objeto'], [{ lancamentos: [row({ descricao: '' })] }, 'descrição'],
    [{ lancamentos: [row({ valor: '10' })] }, 'valor'], [{ lancamentos: [row({ tipo: 'transferencia' })] }, 'tipo'],
    [{ lancamentos: [row({ data: 5 })] }, 'data'],
  ])('rejeita estrutura inválida %#', (input, why) => {
    expect(() => parseExtraction(input)).toThrow(why);
  });
  it('categoria ausente vira texto vazio', () => {
    expect(parseExtraction({ lancamentos: [{ descricao: 'x', valor: 1, tipo: 'despesa', data: '01/01' }] })[0].categoria).toBe('');
  });
});

describe('buildDrafts com os prints reais', () => {
  it('cartão 1: 6 despesas com valores e datas exatos', () => {
    const drafts = buildDrafts(parseExtraction(fixture('cartao1')), ctx());
    expect(drafts).toHaveLength(6);
    expect(drafts[0]).toMatchObject({ amount: 19, date: '2026-11-18', type: 'despesa', included: true, category: 'Transporte'.slice(0, 0) });
    expect(drafts[2]).toMatchObject({ amount: 17.96, type: 'despesa', date: '2026-11-16', category: 'Transporte' });
    expect(drafts.every(d => d.included && !d.problem)).toBe(true);
  });
  it('cartão 2: 8 lançamentos, o último é receita de 360', () => {
    const drafts = buildDrafts(parseExtraction(fixture('cartao2')), ctx());
    expect(drafts).toHaveLength(8);
    expect(drafts[7]).toMatchObject({ description: 'Seu Benefício Caiu', amount: 360, type: 'receita', date: '2026-11-05' });
    expect(drafts[1]).toMatchObject({ amount: 150, category: '' });
  });
  it('conta corrente: 16 linhas, todas marcadas (inclusive Pix do próprio titular), 9 receitas e 7 despesas', () => {
    const drafts = buildDrafts(parseExtraction(fixture('conta')), ctx({ accountId: 'bank' }));
    expect(drafts).toHaveLength(16);
    expect(drafts.every(d => d.included)).toBe(true);
    expect(drafts.filter(d => d.type === 'receita')).toHaveLength(9);
    expect(drafts.filter(d => d.type === 'despesa')).toHaveLength(7);
    expect(drafts[0].date).toBe('2026-11-16');
    expect(drafts[8]).toMatchObject({ amount: 495, type: 'despesa' });
  });
});

describe('datas', () => {
  it('usa o ano do formulário', () => expect(resolveDate('18/11', 2026, '2026-12-10').date).toBe('2026-11-18'));
  it('até 31 dias no futuro mantém o ano', () => expect(resolveDate('18/12', 2026, '2026-12-10').date).toBe('2026-12-18'));
  it('mais de 31 dias no futuro recua um ano', () => expect(resolveDate('28/12', 2026, '2026-01-05').date).toBe('2025-12-28'));
  it('ano explícito é respeitado', () => expect(resolveDate('16/11/2026', 2020, '2026-12-10').date).toBe('2026-11-16'));
  it('ano explícito muito no futuro é problema', () => expect(resolveDate('16/03/2027', 2026, '2026-12-10')).toMatchObject({ date: null }));
  it.each(['31/02', '32/01', '00/05', 'ontem', '1/1/26'])('data inválida %s', text => {
    const result = resolveDate(text, 2026, '2026-12-10');
    expect(result.date).toBeNull();
    expect(result.problem).toBeTruthy();
  });
  it('29/02 em ano não bissexto, sem ano anterior bissexto válido, vira problema', () => {
    expect(resolveDate('29/02', 2026, '2026-12-10').date).toBeNull();
    expect(resolveDate('29/02', 2028, '2028-12-10').date).toBe('2028-02-29');
  });
});

describe('linhas inválidas vão para revisão sem serem marcadas', () => {
  it.each([[{ data: '31/02' }], [{ valor: 0 }], [{ valor: -5 }], [{ valor: Infinity }]])('%j', patch => {
    const draft = toDraft(row(patch), ctx(), 0);
    expect(draft.included).toBe(false);
    expect(draft.problem).toBeTruthy();
  });
  it('data inválida deixa date nulo', () => expect(toDraft(row({ data: '31/02' }), ctx(), 0).date).toBeNull());
});

describe('ids estáveis', () => {
  it('mesma linha em duas chamadas gera o mesmo id', () => {
    const rows = parseExtraction(fixture('cartao2'));
    expect(buildDrafts(rows, ctx()).map(d => d.id)).toEqual(buildDrafts(rows, ctx()).map(d => d.id));
  });
  it('linhas idênticas no mesmo lote recebem ids distintos', () => {
    const [a, b, c] = buildDrafts([row(), row(), row({ valor: 11 })], ctx());
    expect(new Set([a.id, b.id, c.id]).size).toBe(3);
  });
  it('prints sobrepostos: a linha repetida mantém o mesmo id', () => {
    const first = buildDrafts([row({ descricao: 'Netflix', valor: 86.8 }), row()], ctx());
    const second = buildDrafts([row({ descricao: 'Netflix', valor: 86.8 })], ctx());
    expect(second[0].id).toBe(first[0].id);
  });
  it('ignora acentos, caixa e espaços na descrição', () => {
    expect(stableId('a', '2026-11-01', 100, 'despesa', 'Padaria  São JOÃO', 0)).toBe(stableId('a', '2026-11-01', 100, 'despesa', 'padaria sao joao', 0));
  });
  it('muda com conta, data, valor, tipo ou ocorrência', () => {
    const base = stableId('a', '2026-11-01', 100, 'despesa', 'x', 0);
    for (const other of [stableId('b', '2026-11-01', 100, 'despesa', 'x', 0), stableId('a', '2026-11-02', 100, 'despesa', 'x', 0), stableId('a', '2026-11-01', 101, 'despesa', 'x', 0), stableId('a', '2026-11-01', 100, 'receita', 'x', 0), stableId('a', '2026-11-01', 100, 'despesa', 'x', 1)]) expect(other).not.toBe(base);
    expect(base).toMatch(/^stmt:[0-9a-f]{16}$/);
  });
});

describe('categoria', () => {
  it('a memória tem prioridade sobre a sugestão da IA', () => {
    const memory = learnCategory({}, 'PADARIA', 'Lazer');
    expect(toDraft(row({ descricao: 'Padaria', categoria: 'Alimentação' }), ctx({ categoryMemory: memory }), 0).category).toBe('Lazer');
  });
  it('sugestão da IA vale se existir entre as categorias; senão fica vazia', () => {
    expect(toDraft(row({ categoria: 'alimentacao' }), ctx(), 0).category).toBe('Alimentação');
    expect(toDraft(row({ categoria: 'Pagamentos' }), ctx(), 0).category).toBe('');
  });
  it('learnCategory não altera o original e esquece com categoria vazia', () => {
    const original = {};
    const next = learnCategory(original, 'Café Central', 'Lazer');
    expect(original).toEqual({});
    expect(next).toEqual({ 'cafe central': 'Lazer' });
    expect(learnCategory(next, 'CAFE CENTRAL', '')).toEqual({});
  });
});

describe('reconcile', () => {
  const drafts = buildDrafts(parseExtraction(fixture('conta')), ctx({ accountId: 'bank' })); // 710 de receitas, 985 de despesas
  it('fecha quando saldo final − inicial = receitas − despesas', () => expect(reconcile(drafts, 1000, 725)).toEqual({ ok: true, diff: 0 }));
  it('informa a diferença', () => expect(reconcile(drafts, 1000, 700)).toEqual({ ok: false, diff: -25 }));
  it('só conta as linhas marcadas', () => {
    const unchecked = drafts.map((d, i) => i === 8 ? { ...d, included: false } : d); // tira a despesa de 495
    expect(reconcile(unchecked, 1000, 1220)).toEqual({ ok: true, diff: 0 });
  });
});

describe('catálogo de estabelecimentos', () => {
  const entry = (patch: Partial<CatalogEntry> = {}): CatalogEntry => ({ id: 'c1', match: 'DL UberRides', description: 'Uber', category: 'Transporte', action: 'lancar', ...patch });
  it('renomeia, categoriza e guarda o texto original', () => {
    const d = toDraft(row({ descricao: 'DL UberRides Sao Paulo BRA', categoria: '' }), ctx({ catalog: [entry()] }), 0);
    expect(d).toMatchObject({ description: 'Uber', category: 'Transporte', original: 'DL UberRides Sao Paulo BRA', included: true });
  });
  it('o id não muda com o catálogo (reimportação continua idempotente)', () => {
    const r = row({ descricao: 'DL UberRides Sao Paulo BRA' });
    expect(toDraft(r, ctx({ catalog: [entry()] }), 0).id).toBe(toDraft(r, ctx(), 0).id);
  });
  it('casa por palavras inteiras, sem acento/caixa, e vence a regra mais específica', () => {
    const generic = entry({ id: 'g', match: 'mp', description: 'Genérico' }), specific = entry({ id: 's', match: 'MP LANCHONETE', description: 'Salgados' });
    expect(findCatalogEntry([generic, specific], 'MP *LANCHONETE Montes Claro')?.id).toBe('s');
    expect(findCatalogEntry([entry({ match: 'uber' })], 'SUBERBA LTDA')).toBeUndefined();
    expect(findCatalogEntry([entry({ match: 'DELICIA DE ACAI' })], 'Delícia de Açaí Moc')).toBeTruthy();
  });
  it('ação ignorar desmarca a linha com aviso', () => {
    const d = toDraft(row({ descricao: 'Rendimento FII' }), ctx({ catalog: [entry({ match: 'rendimento fii', action: 'ignorar' })] }), 0);
    expect(d).toMatchObject({ included: false, note: 'Ignorado pelo catálogo.' });
  });
  it('valor diferente do habitual avisa, mas mantém marcada', () => {
    const e = entry({ match: 'Allysson', description: 'Refrigerante', usualAmount: 8 });
    expect(toDraft(row({ descricao: 'Allysson Steve', valor: 8 }), ctx({ catalog: [e] }), 0).note).toBeUndefined();
    const d = toDraft(row({ descricao: 'Allysson Steve', valor: 25 }), ctx({ catalog: [e] }), 0);
    expect(d.note).toMatch(/diferente do habitual \(8,00\)/);
    expect(d.included).toBe(true);
  });
  it('a lembrança do usuário vence a categoria do catálogo; categoria vazia do catálogo cai na sugestão da IA', () => {
    const memory = learnCategory({}, 'Uber', 'Lazer');
    expect(toDraft(row({ descricao: 'DL UberRides' }), ctx({ catalog: [entry()], categoryMemory: memory }), 0).category).toBe('Lazer');
    expect(toDraft(row({ descricao: 'DL UberRides', categoria: 'Alimentação' }), ctx({ catalog: [entry({ category: '' })] }), 0).category).toBe('Alimentação');
  });
  it('linha inválida continua desmarcada mesmo com catálogo', () => {
    expect(toDraft(row({ descricao: 'DL UberRides', data: '31/02' }), ctx({ catalog: [entry()] }), 0).included).toBe(false);
  });
  it('sanitizeCatalog descarta lixo e limita tamanhos', () => {
    const out = sanitizeCatalog([entry(), null, 5, { id: 1 }, { id: 'x', match: '   ' }, entry({ id: 'y', match: 'a'.repeat(200), usualAmount: -3, action: 'xx' as any })]);
    expect(out.map(e => e.id)).toEqual(['c1', 'y']);
    expect(out[1].match).toHaveLength(80);
    expect(out[1]).toMatchObject({ action: 'lancar' });
    expect(out[1].usualAmount).toBeUndefined();
    expect(sanitizeCatalog('x')).toEqual([]);
  });
});
