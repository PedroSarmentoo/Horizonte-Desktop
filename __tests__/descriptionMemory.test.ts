import { baseDescription, suggestTransactions } from '@/lib/descriptionMemory';
import type { Transaction } from '@/constants/types';

const tx = (id: string, description: string, date: string, extra: Partial<Transaction> = {}): Transaction => ({
  id, description, amount: 10, type: 'despesa', date, accountId: 'a1', recurrence: 'unica', paid: true, ...extra,
}) as Transaction;

describe('memória de lançamentos', () => {
  it('remove o sufixo de parcela', () => {
    expect(baseDescription('Cadeira (4/8)')).toBe('Cadeira');
    expect(baseDescription('Compras (loja)')).toBe('Compras (loja)');
  });

  it('sugere o lançamento mais recente de cada descrição, ignorando acento e caixa', () => {
    const list = [
      tx('1', 'Compras Santa Brígida', '2026-11-01', { accountId: 'alelo', tag: 'Comidas uni' }),
      tx('2', 'compras santa brigida', '2026-12-01', { accountId: 'alelo2' }),
      tx('3', 'Uber', '2026-12-02'),
    ];
    const result = suggestTransactions(list, 'santa bri');
    expect(result.map((t) => t.id)).toEqual(['2']);
  });

  it('prioriza quem começa com o texto e ignora transferências, ajustes e descrição já completa', () => {
    const list = [
      tx('1', 'Almoço no centro', '2026-12-05'),
      tx('2', 'Centro de custos', '2026-12-01'),
      tx('3', 'Centro', '2026-12-03', { type: 'transferencia' }),
      tx('4', 'Centro ajuste', '2026-12-04', { isAdjustment: true }),
    ];
    expect(suggestTransactions(list, 'centro').map((t) => t.id)).toEqual(['2', '1']);
    expect(suggestTransactions(list, 'Centro de custos')).toEqual([]);
    expect(suggestTransactions(list, 'c')).toEqual([]);
  });
});
