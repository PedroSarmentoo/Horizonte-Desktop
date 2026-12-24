import React from 'react';
import { Alert, KeyboardAvoidingView, ScrollView, Platform } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import Screen from '../app/add-transaction';
let mockStore: any;
let mockParams: any = {};
const mockBack = jest.fn();
jest.mock('expo-router', () => ({ useRouter: () => ({ back: mockBack }), useLocalSearchParams: () => mockParams }));
jest.mock('../context/StoreContext', () => ({ useStoreContext: () => mockStore }));
jest.mock('../hooks/useTheme', () => ({ useTheme: () => ({ colors: require('../constants/theme').Colors.light }) }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
const bank = { id: 'a', name: 'Banco A', type: 'corrente', color: '#000' };
beforeEach(() => {
  jest.clearAllMocks(); mockParams = {};
  jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  mockStore = { accounts: [bank, { ...bank, id: 'b', name: 'Banco B' }], transactions: [], tags: [], projects: [], goals: [], loading: false, addTransaction: jest.fn(async () => {}), updateTransaction: jest.fn(async () => {}) };
});
it('rejeita valor vazio e zero', () => {
  const ui = render(<Screen />);
  fireEvent.press(ui.getByLabelText('Salvar lançamento'));
  fireEvent.changeText(ui.getByPlaceholderText('0,00'), '0');
  fireEvent.press(ui.getByLabelText('Salvar lançamento'));
  expect(mockStore.addTransaction).not.toHaveBeenCalled(); expect(Alert.alert).toHaveBeenCalledTimes(2);
});
it('aguarda persistencia, evita duplo toque e permite tentar apos falha', async () => {
  let reject!: (e: Error) => void;
  mockStore.addTransaction.mockImplementationOnce(() => new Promise((_, r) => { reject = r; }));
  const ui = render(<Screen />);
  fireEvent.changeText(ui.getByPlaceholderText('0,00'), '1000');
  fireEvent.press(ui.getByLabelText('Salvar lançamento')); fireEvent.press(ui.getByText('Salvando...'));
  expect(mockBack).not.toHaveBeenCalled(); expect(mockStore.addTransaction).toHaveBeenCalledTimes(1);
  expect(ui.getByLabelText('Fechar lançamento')).toBeDisabled();
  fireEvent.press(ui.getByLabelText('Fechar lançamento'));
  expect(mockBack).not.toHaveBeenCalled();
  await act(async () => reject(new Error('Falha de armazenamento')));
  expect(Alert.alert).toHaveBeenCalled(); expect(mockBack).not.toHaveBeenCalled();
  await act(async () => fireEvent.press(ui.getByLabelText('Salvar lançamento')));
  expect(mockBack).toHaveBeenCalledTimes(1);
});

it('expõe a quantidade da recorrência e salva o número escolhido', async () => {
  const ui = render(<Screen />);
  fireEvent.changeText(ui.getByLabelText('Valor do lançamento'), '1000');
  fireEvent.press(ui.getByLabelText('Ativar repetição'));
  fireEvent.press(ui.getByLabelText('Repetição: Diária'));
  expect(ui.getByLabelText('Quantidade de repetições').props.value).toBe('24');
  expect(ui.getByText(/Serão criados 24 lançamentos/)).toBeTruthy();
  fireEvent.changeText(ui.getByLabelText('Quantidade de repetições'), '30');
  await act(async () => fireEvent.press(ui.getByLabelText('Salvar lançamento')));
  expect(mockStore.addTransaction).toHaveBeenCalledWith(expect.objectContaining({ recurrence: 'diaria', calculatedRecurrenceCount: 30 }));
});

// 24/12/2026: 'rejeita quantidade de recorrências inválida: %s' juntado em 'rejeita quantidade de recorrências inválida'
it('rejeita quantidade de recorrências inválida', () => {
  const ui = render(<Screen />);
  fireEvent.changeText(ui.getByLabelText('Valor do lançamento'), '1000');
  fireEvent.press(ui.getByLabelText('Ativar repetição'));
  fireEvent.press(ui.getByLabelText('Repetição: Diária'));
  for (const value of ['0', '1001', '1.5', 'abc']) {
    (Alert.alert as jest.Mock).mockClear();
    fireEvent.changeText(ui.getByLabelText('Quantidade de repetições'), value);
    fireEvent.press(ui.getByLabelText('Salvar lançamento'));
    expect(mockStore.addTransaction).not.toHaveBeenCalled();
    expect(Alert.alert).toHaveBeenCalled();
  }
});

it('identifica campos, seleção e calendário e adapta o formulário ao teclado Android', () => {
  const platform = jest.replaceProperty(Platform, 'OS', 'android');
  const ui = render(<Screen />);
  expect(ui.getByLabelText('PAGO COM: Banco A')).toBeTruthy();
  expect(ui.getByLabelText('Lançamento ainda não pago')).toBeTruthy();
  expect(ui.UNSAFE_getByType(KeyboardAvoidingView).props.behavior).toBe('height');
  fireEvent.press(ui.getByLabelText('Data do lançamento'));
  expect(ui.getByLabelText('Mês anterior do calendário')).toBeTruthy();
  expect(ui.getByLabelText('Próximo mês do calendário')).toBeTruthy();
  expect(ui.UNSAFE_getAllByType(ScrollView).length).toBeGreaterThan(0);
  ui.unmount();
  platform.restore();
});
it('invalida destino quando ele passa a ser origem', () => {
  mockParams = { type: 'transferencia' };
  const ui = render(<Screen />);
  fireEvent.changeText(ui.getByPlaceholderText('0,00'), '1000');
  fireEvent.press(ui.getByLabelText('SAI DA CONTA: Banco A')); fireEvent.press(ui.getByLabelText('Conta de origem: Banco B'));
  fireEvent.press(ui.getByLabelText('Salvar lançamento'));
  expect(mockStore.addTransaction).not.toHaveBeenCalled();
});
it('preserva destino e data da ocorrencia ao editar transferencia recorrente', async () => {
  mockParams = { txId: 'series-2' };
  mockStore.transactions = [{ id: 'series-2', groupId: 'series', type: 'transferencia', accountId: 'a', targetAccountId: 'b', amount: 10, description: '', recurrence: 'mensal', recurrenceStartDate: '2026-01-10', date: '2026-03-10', paid: false }];
  const ui = render(<Screen />);
  fireEvent.press(ui.getByLabelText('Salvar lançamento'));
  await act(async () => fireEvent.press(ui.getByText('Somente este')));
  expect(mockStore.updateTransaction).toHaveBeenCalledWith(expect.objectContaining({ targetAccountId: 'b', date: expect.stringContaining('2026-03-10') }), 'single');
});
// ---------- Defeitos do diagnóstico de 22/12/2026 ----------
const money = (v: number) => require('../lib/utils').formatCurrency(v);
const card = { id: 'c', name: 'Cartão C', type: 'cartao_credito', color: '#000', closingDay: 1, dueDay: 10, balance: 0 };
const edit = (tx: any) => { mockParams = { txId: 'x' }; mockStore.transactions = [{ id: 'x', description: 'Item', amount: 100, recurrence: 'unica', date: '2026-01-10', paid: true, accountId: 'a', type: 'despesa', ...tx }]; };
const save = async (ui: any) => act(async () => fireEvent.press(ui.getByLabelText('Salvar lançamento')));

it('mantém o estorno do cartão como receita ao salvar a edição', async () => {
  mockStore.accounts = [bank, card];
  edit({ type: 'receita', accountId: 'c', paid: false });
  const ui = render(<Screen />);
  expect(ui.getByText('Valor do estorno')).toBeTruthy();
  await save(ui);
  expect(mockStore.updateTransaction).toHaveBeenCalledWith(expect.objectContaining({ type: 'receita', accountId: 'c' }), 'single');
});
it('receita nova em cartão continua virando despesa', async () => {
  mockStore.accounts = [bank, card]; mockParams = { type: 'receita', accountId: 'c' };
  const ui = render(<Screen />);
  fireEvent.changeText(ui.getByLabelText('Valor do lançamento'), '1000');
  await save(ui);
  expect(mockStore.addTransaction).toHaveBeenCalledWith(expect.objectContaining({ type: 'despesa' }));
});
it('não oferece Repetir ao editar um lançamento único', () => {
  edit({});
  const ui = render(<Screen />);
  expect(ui.queryByLabelText('Ativar repetição')).toBeNull();
});
it('ao editar uma série mostra a frequência, sem prometer novos lançamentos', () => {
  edit({ recurrence: 'mensal', groupId: 'g' });
  const ui = render(<Screen />);
  expect(ui.getByLabelText('Repetição: Mensal')).toBeTruthy();
  expect(ui.queryByText(/Serão criados/)).toBeNull();
  expect(ui.queryByLabelText('Quantidade de repetições')).toBeNull();
});
it('ao editar transferência não soma o valor de novo no destino', () => {
  mockStore.accounts = [{ ...bank, balance: 800 }, { ...bank, id: 'b', name: 'Banco B', balance: 1200 }];
  edit({ type: 'transferencia', targetAccountId: 'b', amount: 200 });
  const ui = render(<Screen />);
  expect(ui.getByText(money(1200))).toBeTruthy(); expect(ui.getByText(money(800))).toBeTruthy();
  fireEvent.changeText(ui.getByLabelText('Valor do lançamento'), '30000');
  expect(ui.getByText(money(1300))).toBeTruthy(); expect(ui.getByText(money(700))).toBeTruthy();
});
it('ao editar uma parcela mostra o valor da própria parcela', () => {
  mockStore.accounts = [bank, card];
  edit({ accountId: 'c', totalInstallments: 3, groupId: 'g' });
  const ui = render(<Screen />);
  expect(ui.getByText(/Valor desta parcela/)).toBeTruthy(); expect(ui.getByText(money(100))).toBeTruthy();
  expect(ui.queryByText(money(100 / 3))).toBeNull();
});
it('data futura não altera a prévia do saldo', () => {
  mockStore.accounts = [{ ...bank, balance: 500 }];
  edit({ date: '2099-01-10' });
  const ui = render(<Screen />);
  expect(ui.getByText('Saldo da conta (só muda na data)')).toBeTruthy(); expect(ui.getByText(money(500))).toBeTruthy();
});
it('valor apagado fica vazio e a sugestão volta a preenchê-lo com um clique', () => {
  mockStore.transactions = [{ id: 'old', description: 'Mercado', amount: 45.9, recurrence: 'unica', date: '2026-01-10', paid: true, accountId: 'a', type: 'despesa' }];
  const ui = render(<Screen />);
  const amount = () => ui.getByLabelText('Valor do lançamento');
  fireEvent.changeText(amount(), '1000'); fireEvent.changeText(amount(), '');
  expect(amount().props.value).toBe('');
  fireEvent.changeText(ui.getByLabelText('Descrição do lançamento'), 'Merc');
  fireEvent.press(ui.getByLabelText('Usar lançamento anterior: Mercado'));
  expect(amount().props.value).toBe('45,90');
});
it('término da repetição usa o mesmo calendário e só vale ao confirmar', async () => {
  const ui = render(<Screen />);
  fireEvent.changeText(ui.getByLabelText('Valor do lançamento'), '1000');
  fireEvent.press(ui.getByLabelText('Ativar repetição'));
  fireEvent.press(ui.getByLabelText('Fim da repetição'));
  fireEvent.press(ui.getByLabelText('Escolher mês e ano'));
  fireEvent.press(ui.getByLabelText('Próximo ano do calendário'));
  fireEvent.press(ui.getByLabelText('Mês: Março'));
  const year = new Date().getFullYear() + 1;
  fireEvent.press(ui.getByLabelText(`10/3/${year}`));
  expect(ui.getByText('Termina em (opcional)')).toBeTruthy();
  fireEvent.press(ui.getByLabelText('Confirmar data'));
  expect(ui.getByText(`Termina em 10/03/${year}`)).toBeTruthy();
});
it('em receita o botão diz não recebido', () => {
  mockParams = { type: 'receita' };
  expect(render(<Screen />).getByText('Ainda não recebido')).toBeTruthy();
});
