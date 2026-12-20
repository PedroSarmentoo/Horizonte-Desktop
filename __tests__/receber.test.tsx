import React from 'react';
import { Alert } from 'react-native';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { ReceberScreen } from '../components/screens/ReceberScreen';

let mockStore: any;
jest.mock('../context/StoreContext', () => ({ useStoreContext: () => mockStore }));
jest.mock('../hooks/useTheme', () => ({ useTheme: () => ({ colors: require('../constants/theme').Colors.light }) }));
const mockStorage: Record<string, string> = {};
jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: async (k: string) => mockStorage[k] ?? null, setItem: async (k: string, v: string) => { mockStorage[k] = v; },
}));
const KEY = '@horizonte:receivables';
const saved = () => JSON.parse(mockStorage[KEY]);
const seed = () => { mockStorage[KEY] = JSON.stringify([
  { id: 'a', person: 'Guilherme', description: 'Festa', amount: 118, date: '2026-11-14', payments: [] },
  { id: 'b', person: 'Willian', description: 'Festa', amount: 40, date: '2026-11-14', payments: [{ id: 'p', amount: 40, date: '2026-11-20' }] }]); };

beforeEach(() => {
  for (const k of Object.keys(mockStorage)) delete mockStorage[k];
  mockStore = { accounts: [{ id: 'bank', name: 'Inter', type: 'corrente' }, { id: 'card', name: 'Cartão', type: 'cartao_credito' }], tags: [{ id: '7', label: 'Outros' }], today: '2026-12-10', addTransaction: jest.fn().mockResolvedValue({ id: 'tx1' }) };
});

it('mostra totais, resumo por pessoa e esconde quitadas na aba Pendentes', async () => {
  seed();
  const screen = render(<ReceberScreen />);
  await waitFor(() => expect(screen.getByLabelText('Pendente: R$ 118,00')).toBeTruthy());
  expect(screen.getByLabelText('Cobrado: R$ 158,00')).toBeTruthy();
  expect(screen.getByLabelText('Recebido: R$ 40,00')).toBeTruthy();
  expect(screen.getByLabelText('Willian: 1 item, pendente R$ 0,00')).toBeTruthy();
  expect(screen.queryByText(/Willian · Festa/)).toBeNull();
  fireEvent.press(screen.getByLabelText('Ver Todos'));
  expect(screen.getByText(/Willian · Festa/)).toBeTruthy();
});

it('adiciona uma cobrança e valida os campos', async () => {
  const screen = render(<ReceberScreen />);
  await act(async () => { fireEvent.press(screen.getByLabelText('Adicionar cobrança')); });
  expect(screen.getByText('Informe a pessoa e a descrição.')).toBeTruthy();
  fireEvent.changeText(screen.getByLabelText('Pessoa'), 'Ana');
  fireEvent.changeText(screen.getByLabelText('Descrição'), 'Pizza');
  fireEvent.changeText(screen.getByLabelText('Valor'), '0');
  await act(async () => { fireEvent.press(screen.getByLabelText('Adicionar cobrança')); });
  expect(screen.getByText('Informe um valor maior que zero.')).toBeTruthy();
  fireEvent.changeText(screen.getByLabelText('Valor'), '1.234,56');
  await act(async () => { fireEvent.press(screen.getByLabelText('Adicionar cobrança')); });
  expect(saved()).toEqual([expect.objectContaining({ person: 'Ana', description: 'Pizza', amount: 1234.56, date: '2026-12-10', payments: [] })]);
});

it('recebimento parcial lança a receita na conta escolhida e abate o saldo', async () => {
  seed();
  const screen = render(<ReceberScreen />);
  await waitFor(() => expect(screen.getByLabelText('Receber de Guilherme: Festa')).toBeTruthy());
  fireEvent.press(screen.getByLabelText('Receber de Guilherme: Festa'));
  expect(screen.queryByLabelText('Conta Cartão')).toBeNull();
  fireEvent.changeText(screen.getByLabelText('Valor recebido'), '50');
  await act(async () => { fireEvent.press(screen.getByLabelText('Confirmar recebimento')); });
  expect(mockStore.addTransaction).toHaveBeenCalledWith(expect.objectContaining({ type: 'receita', amount: 50, accountId: 'bank', paid: true, description: 'Recebido de Guilherme: Festa', tag: 'Outros' }));
  expect(saved()[0].payments).toEqual([expect.objectContaining({ amount: 50, date: '2026-12-10', transactionId: 'tx1' })]);
  expect(screen.getByLabelText('Pendente: R$ 68,00')).toBeTruthy();
});

it('"Só abater" não cria lançamento', async () => {
  seed();
  const screen = render(<ReceberScreen />);
  await waitFor(() => expect(screen.getByLabelText('Receber de Guilherme: Festa')).toBeTruthy());
  fireEvent.press(screen.getByLabelText('Receber de Guilherme: Festa'));
  fireEvent.press(screen.getByLabelText('Só abater, sem lançar'));
  await act(async () => { fireEvent.press(screen.getByLabelText('Confirmar recebimento')); });
  expect(mockStore.addTransaction).not.toHaveBeenCalled();
  expect(saved()[0].payments[0]).toMatchObject({ amount: 118 });
  expect(saved()[0].payments[0].transactionId).toBeUndefined();
});

it('valor acima do saldo é recusado sem criar receita', async () => {
  seed();
  const screen = render(<ReceberScreen />);
  await waitFor(() => expect(screen.getByLabelText('Receber de Guilherme: Festa')).toBeTruthy());
  fireEvent.press(screen.getByLabelText('Receber de Guilherme: Festa'));
  fireEvent.changeText(screen.getByLabelText('Valor recebido'), '118,01');
  await act(async () => { fireEvent.press(screen.getByLabelText('Confirmar recebimento')); });
  expect(screen.getByText('O valor não pode superar o saldo pendente.')).toBeTruthy();
  expect(mockStore.addTransaction).not.toHaveBeenCalled();
});

it('se o lançamento da receita falhar, nada é abatido', async () => {
  seed();
  mockStore.addTransaction.mockRejectedValue(new Error('Conta inválida'));
  const screen = render(<ReceberScreen />);
  await waitFor(() => expect(screen.getByLabelText('Receber de Guilherme: Festa')).toBeTruthy());
  fireEvent.press(screen.getByLabelText('Receber de Guilherme: Festa'));
  await act(async () => { fireEvent.press(screen.getByLabelText('Confirmar recebimento')); });
  expect(screen.getByText('Conta inválida')).toBeTruthy();
  expect(saved()[0].payments).toEqual([]);
});

it('remove cobrança sem recebimentos e pede confirmação para a que já recebeu', async () => {
  seed();
  const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  const screen = render(<ReceberScreen />);
  await waitFor(() => expect(screen.getByLabelText('Remover cobrança Festa de Guilherme')).toBeTruthy());
  fireEvent.press(screen.getByLabelText('Ver Todos'));
  await act(async () => { fireEvent.press(screen.getByLabelText('Remover cobrança Festa de Willian')); });
  expect(alertSpy).toHaveBeenCalled();
  expect(saved()).toHaveLength(2);
  await act(async () => { fireEvent.press(screen.getByLabelText('Remover cobrança Festa de Guilherme')); });
  expect(saved().map((r: any) => r.id)).toEqual(['b']);
  await act(async () => { (alertSpy.mock.calls[0][2] as any[]).find(b => b.text === 'Remover').onPress(); });
  expect(saved()).toEqual([]);
});
