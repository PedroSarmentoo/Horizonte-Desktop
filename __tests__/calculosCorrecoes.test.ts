import { act, renderHook, waitFor } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useStore } from '../hooks/useStore';
import { buildTotalsData } from '../lib/totals';
import { csvCell } from '../lib/csvExport';
jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));
jest.mock('../services/notificationService', () => ({ cancelLegacyReminders: jest.fn(async () => undefined) }));
const accounts = [
  { id: 'bank', name: 'Conta', type: 'corrente', balance: 1000, color: '#000', icon: 'wallet' },
  { id: 'save', name: 'Poupança', type: 'poupanca', balance: 0, color: '#000', icon: 'wallet' },
  { id: 'card', name: 'Cartão', type: 'cartao_credito', balance: 0, color: '#000', icon: 'card', closingDay: 25, dueDay: 5 },
];
beforeEach(async () => { await AsyncStorage.clear(); await AsyncStorage.multiSet([['@horizonte:accounts', JSON.stringify(accounts)], ['@horizonte:transactions', '[]']]); });
async function open() { const h = renderHook(() => useStore()); await waitFor(() => expect(h.result.current.loading).toBe(false)); return h; }
const base = { description: 'Aluguel', amount: 10, type: 'despesa', accountId: 'bank', paymentMethod: 'debito', paid: false };

it('orçamento de R$ 0,00 vale no mês e não herda o anterior', async () => {
  const h = await open();
  await act(async () => { await h.result.current.saveMonthlyBudget(2026, 2, 2000); });
  await act(async () => { await h.result.current.saveMonthlyBudget(2026, 3, 0); });
  expect(h.result.current.getEffectiveBudget(2026, 3)).toBe(0);
  expect(h.result.current.getEffectiveBudget(2026, 4)).toBe(0); // herda o 0 de março, não os 2000
  h.unmount();
});

it('recorrência mensal iniciada dia 31 volta ao dia 31 quando o mês permite', async () => {
  const h = await open();
  await act(async () => { await h.result.current.addTransaction({ ...base, date: '2026-01-31T12:00:00', recurrence: 'mensal', calculatedRecurrenceCount: 4, startNextMonth: true }); });
  const days = h.result.current.transactions.map(t => t.date.slice(0, 10)).sort();
  expect(days).toEqual(['2026-02-28', '2026-03-31', '2026-04-30', '2026-05-31']);
  h.unmount();
});

it('recusa parcelamento fracionado ou gigante', async () => {
  const h = await open();
  for (const n of [2.5, 100000]) {
    await act(async () => { await expect(h.result.current.addTransaction({ ...base, accountId: 'card', paymentMethod: 'credito', date: '2026-01-10T12:00:00', recurrence: 'unica', totalInstallments: n })).rejects.toThrow(/parcelas/); });
  }
  h.unmount();
});

it('transferência pendente entre contas de caixa não reduz o caixa disponível', async () => {
  const h = await open();
  const now = new Date();
  const when = new Date(now.getFullYear(), now.getMonth(), 28, 12).toISOString();
  const withoutTransfer = h.result.current.calculateAvailableCashForMonth(now.getMonth(), now.getFullYear());
  await act(async () => { await h.result.current.addTransaction({ ...base, type: 'transferencia', amount: 500, targetAccountId: 'save', date: when, recurrence: 'unica' }); });
  expect(h.result.current.calculateAvailableCashForMonth(now.getMonth(), now.getFullYear())).toBe(withoutTransfer);
  h.unmount();
});

it('totais somam em centavos e o CSV protege tab/retorno iniciais', () => {
  const tx = (id: string, amount: number) => ({ id, description: id, amount, type: 'despesa', date: '2026-11-10', accountId: 'bank', recurrence: 'unica', paid: true, paymentMethod: 'debito' }) as any;
  const data = buildTotalsData({ transactions: [tx('a', 0.1), tx('b', 0.2)], period: 'mes', refDate: new Date(2026, 10, 1, 12), today: new Date(2026, 10, 20, 12), includePending: true });
  expect(data.expense).toBe(0.3);
  expect(csvCell('\t=1+1')).toBe('"\'\t=1+1"');
});
