// Lógica pura da importação de extrato por imagem: valida a resposta da IA, monta rascunhos
// para conferência e gera ids estáveis para não duplicar lançamentos ao reenviar o mesmo print.

export type StatementType = 'despesa' | 'receita';
export interface StatementRow { descricao: string; valor: number; tipo: StatementType; data: string; categoria: string }
export interface Draft {
  id: string; date: string | null; amount: number; type: StatementType; description: string;
  category: string; included: boolean; problem?: string;
}
export interface DraftContext {
  accountId: string; year: number; today: string;
  categoryMemory: Record<string, string>; tags: string[];
}

const DATE_FORMAT = /^(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?$/;
const DAY = 86400000;

/** Valida a estrutura devolvida pelo agy (`{ lancamentos: [...] }`). Problemas por linha ficam para toDraft. */
export function parseExtraction(output: unknown): StatementRow[] {
  const fail = (why: string): never => { throw new Error(`Resposta da IA inválida: ${why}.`); };
  if (output === null || typeof output !== 'object') return fail('resposta vazia');
  const list = (output as { lancamentos?: unknown }).lancamentos;
  if (!Array.isArray(list)) return fail('campo "lancamentos" ausente');
  return list.map((item, index) => {
    const row = item as Record<string, unknown> | null;
    if (row === null || typeof row !== 'object') return fail(`linha ${index + 1} não é um objeto`);
    if (typeof row.descricao !== 'string' || !row.descricao.trim()) return fail(`linha ${index + 1} sem descrição`);
    if (typeof row.valor !== 'number' || Number.isNaN(row.valor)) return fail(`linha ${index + 1} com valor inválido`);
    if (row.tipo !== 'despesa' && row.tipo !== 'receita') return fail(`linha ${index + 1} com tipo inválido`);
    if (typeof row.data !== 'string') return fail(`linha ${index + 1} sem data`);
    return { descricao: row.descricao, valor: row.valor, tipo: row.tipo, data: row.data, categoria: typeof row.categoria === 'string' ? row.categoria : '' };
  });
}

/** Minúsculas, sem acentos, só letras e números separados por um espaço. */
export function normalizeText(value: string) {
  return value.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

/** FNV-1a de 64 bits em hexadecimal (sem depender de crypto, ausente no Jest). */
function fnv1a64(text: string) {
  const prime = BigInt('0x100000001b3'), mask = BigInt('0xffffffffffffffff');
  let hash = BigInt('0xcbf29ce484222325');
  for (const byte of new TextEncoder().encode(text)) hash = ((hash ^ BigInt(byte)) * prime) & mask;
  return hash.toString(16).padStart(16, '0');
}

/** Mesmo lançamento no mesmo print (ou em outro que se sobreponha) gera sempre o mesmo id. */
export function stableId(accountId: string, isoDate: string, cents: number, type: StatementType, description: string, occurrence: number) {
  return 'stmt:' + fnv1a64([accountId, isoDate, cents, type, normalizeText(description), occurrence].join('|'));
}

const iso = (y: number, m: number, d: number) => `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
const validDay = (y: number, m: number, d: number) => { const t = new Date(Date.UTC(y, m - 1, d)); return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d; };
const ms = (isoDate: string) => Date.parse(isoDate + 'T12:00:00Z');

/** Converte "DD/MM" ou "DD/MM/AAAA" em AAAA-MM-DD; sem ano, usa o do formulário e recua um ano se cair a mais de 31 dias no futuro. */
export function resolveDate(text: string, year: number, today: string): { date: string | null; problem?: string } {
  const match = DATE_FORMAT.exec(text.trim());
  if (!match) return { date: null, problem: `Data "${text}" não reconhecida.` };
  const day = Number(match[1]), month = Number(match[2]);
  if (match[3]) {
    const full = Number(match[3]);
    if (!validDay(full, month, day)) return { date: null, problem: `Data "${text}" não existe.` };
    const result = iso(full, month, day);
    return ms(result) > ms(today) + 31 * DAY ? { date: null, problem: `Data "${text}" está no futuro.` } : { date: result };
  }
  if (!validDay(year, month, day)) return { date: null, problem: `Data "${text}" não existe em ${year}.` };
  let result = iso(year, month, day);
  if (ms(result) > ms(today) + 31 * DAY) {
    if (!validDay(year - 1, month, day)) return { date: null, problem: `Data "${text}" não existe em ${year - 1}.` };
    result = iso(year - 1, month, day);
  }
  return { date: result };
}

export function toDraft(row: StatementRow, ctx: DraftContext, occurrence: number): Draft {
  const description = row.descricao.replace(/\s+/g, ' ').trim();
  const { date, problem: dateProblem } = resolveDate(row.data, ctx.year, ctx.today);
  const validAmount = Number.isFinite(row.valor) && row.valor > 0;
  const amount = validAmount ? Math.round(row.valor * 100) / 100 : 0;
  const problem = dateProblem || (!validAmount || amount <= 0 ? `Valor ${row.valor} inválido.` : undefined);
  const remembered = ctx.categoryMemory[normalizeText(description)];
  const suggested = ctx.tags.find(tag => normalizeText(tag) === normalizeText(row.categoria));
  return {
    id: stableId(ctx.accountId, date || 'invalida', Math.round(amount * 100), row.tipo, description, occurrence),
    date, amount, type: row.tipo, description,
    category: remembered ?? suggested ?? '',
    included: !problem,
    ...(problem ? { problem } : {}),
  };
}

/** Rascunhos de todas as linhas; linhas idênticas no mesmo lote recebem ocorrências 0, 1, 2… */
export function buildDrafts(rows: StatementRow[], ctx: DraftContext): Draft[] {
  const seen = new Map<string, number>();
  return rows.map(row => {
    const key = [row.data.trim(), row.tipo, Math.round(row.valor * 100), normalizeText(row.descricao)].join('|');
    const occurrence = seen.get(key) || 0;
    seen.set(key, occurrence + 1);
    return toDraft(row, ctx, occurrence);
  });
}

/** Compara a soma dos lançamentos marcados com a variação do saldo informada pelo usuário. */
export function reconcile(drafts: Draft[], balanceBefore: number, balanceAfter: number) {
  const net = drafts.filter(d => d.included).reduce((sum, d) => sum + Math.round(d.amount * 100) * (d.type === 'receita' ? 1 : -1), 0);
  const diff = Math.round((balanceAfter - balanceBefore) * 100) - net;
  return { ok: diff === 0, diff: diff / 100 };
}

/** Guarda a categoria escolhida para esta descrição; categoria vazia esquece a lembrança. */
export function learnCategory(memory: Record<string, string>, description: string, category: string) {
  const key = normalizeText(description);
  if (!key) return memory;
  const next = { ...memory };
  if (category) next[key] = category; else delete next[key];
  return next;
}
