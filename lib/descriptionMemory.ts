import type { Transaction } from '@/constants/types';

/** Remove o sufixo de parcela, ex.: "Cadeira (4/8)" -> "Cadeira". */
export const baseDescription = (description: string) => description.replace(/\s*\(\d+\/\d+\)\s*$/, '').trim();

const normalize = (value: string) => value.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

/**
 * "Memória" de lançamentos: devolve, a partir do histórico, o lançamento mais recente
 * de cada descrição que combina com o que está sendo digitado (começo da frase primeiro).
 * Ignora transferências, ajustes de saldo e a própria descrição já completa.
 */
export function suggestTransactions(transactions: Transaction[], query: string, limit = 5): Transaction[] {
  const q = normalize(query);
  if (q.length < 2) return [];
  const latest = new Map<string, Transaction>();
  for (const tx of transactions) {
    if (tx.type === 'transferencia' || tx.isAdjustment) continue;
    const base = baseDescription(tx.description || '');
    if (!base) continue;
    const key = normalize(base);
    if (!key.includes(q)) continue;
    const current = latest.get(key);
    if (!current || tx.date > current.date) latest.set(key, tx);
  }
  return [...latest.entries()]
    .filter(([key]) => key !== q)
    .sort(([a, ta], [b, tb]) => Number(b.startsWith(q)) - Number(a.startsWith(q)) || tb.date.localeCompare(ta.date))
    .slice(0, limit)
    .map(([, tx]) => tx);
}
