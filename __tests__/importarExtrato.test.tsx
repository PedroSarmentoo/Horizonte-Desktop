import React from 'react';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { ImportarExtratoScreen } from '../components/screens/ImportarExtratoScreen';
import { PossiblePurchaseDuplicateError } from '../lib/duplicates';

let mockStore: any;
jest.mock('../context/StoreContext', () => ({ useStoreContext: () => mockStore }));
jest.mock('../hooks/useTheme', () => ({ useTheme: () => ({ colors: require('../constants/theme').Colors.light }) }));
const mockStorage: Record<string, string> = {};
jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: async (k: string) => mockStorage[k] ?? null, setItem: async (k: string, v: string) => { mockStorage[k] = v; },
}));

const lanc = (descricao: string, valor: number, tipo = 'despesa', data = '16/11', categoria = '') => ({ descricao, valor, tipo, data, categoria });
let result: any;
let pasteHandler: ((e: any) => void) | undefined;
(global as any).window.removeEventListener = () => {};

beforeEach(() => {
  for (const k of Object.keys(mockStorage)) delete mockStorage[k];
  mockStore = {
    accounts: [{ id: 'card', name: 'Cartão', type: 'cartao_credito' }, { id: 'bank', name: 'Conta', type: 'corrente' }],
    tags: [{ id: 't1', label: 'Alimentação' }], transactions: [], today: '2026-12-10', addTransaction: jest.fn().mockResolvedValue({}),
  };
  result = { lancamentos: [lanc('Padaria', 34.5, 'despesa', '16/11', 'Alimentação'), lanc('Salário', 5000, 'receita', '05/11'), lanc('Estranha', 5, 'despesa', '31/02')] };
  (global as any).fetch = jest.fn(async (url: string) => url === '/api/extract'
    ? { ok: true, json: async () => ({ jobId: 'j1' }) } : { ok: true, json: async () => ({ status: 'done', result }) });
  (global as any).FileReader = class { result = 'data:image/png;base64,AAAA'; onload: any; readAsDataURL() { this.onload(); } };
  pasteHandler = undefined;
  (global as any).window.addEventListener = (n: string, h: any) => { if (n === 'paste') pasteHandler = h; };
});

async function load(screen: ReturnType<typeof render>, waitFor_ = 'Padaria') {
  jest.useFakeTimers();
  await act(async () => { pasteHandler!({ preventDefault: jest.fn(), clipboardData: { files: [{ type: 'image/png' }] } }); });
  await act(async () => { await jest.advanceTimersByTimeAsync(2500); });
  jest.useRealTimers();
  await waitFor(() => expect(screen.getByText(waitFor_)).toBeTruthy());
}

it('colar um print envia à API com as categorias e mostra a revisão com tudo marcado, exceto a linha inválida', async () => {
  const screen = render(<ImportarExtratoScreen />);
  await load(screen);
  const body = JSON.parse((global as any).fetch.mock.calls[0][1].body);
  expect(body).toMatchObject({ image: 'AAAA', mime: 'image/png', categories: ['Alimentação'] });
  expect(screen.getByLabelText('Incluir Padaria').props.accessibilityState.checked).toBe(true);
  expect(screen.getByLabelText('Incluir Estranha').props.accessibilityState.checked).toBe(false);
  expect(screen.getByText(/não existe/)).toBeTruthy();
  expect(screen.getByLabelText('Importar 2 lançamento(s)')).toBeTruthy();
});

it('Desmarcar todas zera a seleção; salvar grava só os marcados como crédito não pago e lembra a categoria', async () => {
  const screen = render(<ImportarExtratoScreen />);
  await load(screen);
  fireEvent.press(screen.getByLabelText('Desmarcar todas'));
  expect(screen.getByLabelText('Importar 0 lançamento(s)').props.accessibilityState?.disabled).toBe(true);
  fireEvent.press(screen.getByLabelText('Incluir Padaria'));
  await act(async () => { fireEvent.press(screen.getByLabelText('Importar 1 lançamento(s)')); });
  expect(mockStore.addTransaction).toHaveBeenCalledTimes(1);
  expect(mockStore.addTransaction.mock.calls[0][0]).toMatchObject({
    description: 'Padaria', amount: 34.5, type: 'despesa', accountId: 'card', tag: 'Alimentação', paid: false, paymentMethod: 'credito', recurrence: 'unica',
    notificationImportId: expect.stringMatching(/^stmt:/), notificationImportOverride: false,
  });
  expect(JSON.parse(mockStorage['@horizonte:statement_import'])).toEqual({ categoryMemory: { padaria: 'Alimentação' }, catalog: [] });
  await waitFor(() => expect(screen.queryByText('Padaria')).toBeNull());
  expect(screen.getByText(/1 lançamento\(s\) importado/)).toBeTruthy();
});

it('conta corrente grava como débito pago; possível duplicata fica na tela até marcar "mesmo assim"', async () => {
  const screen = render(<ImportarExtratoScreen />);
  fireEvent.press(screen.getByLabelText('Conta Conta'));
  await load(screen);
  mockStore.addTransaction.mockImplementation(async (tx: any) => { if (tx.description === 'Padaria' && !tx.notificationImportOverride) throw new PossiblePurchaseDuplicateError(); return {}; });
  await act(async () => { fireEvent.press(screen.getByLabelText('Importar 2 lançamento(s)')); });
  expect(mockStore.addTransaction.mock.calls.find((c: any) => c[0].description === 'Salário')[0]).toMatchObject({ accountId: 'bank', paid: true, paymentMethod: 'debito', type: 'receita' });
  expect(screen.getByText('Padaria')).toBeTruthy();
  expect(screen.queryByText('Salário')).toBeNull();
  fireEvent.press(screen.getByLabelText('Importar mesmo assim Padaria'));
  await act(async () => { fireEvent.press(screen.getByLabelText('Importar 1 lançamento(s)')); });
  expect(mockStore.addTransaction.mock.calls.at(-1)[0]).toMatchObject({ description: 'Padaria', notificationImportOverride: true });
});

it('erro da API aparece na tela e volta ao início', async () => {
  (global as any).fetch = jest.fn(async () => ({ ok: false, json: async () => ({ error: 'Formato de imagem não suportado' }) }));
  const screen = render(<ImportarExtratoScreen />);
  await act(async () => { pasteHandler!({ preventDefault: jest.fn(), clipboardData: { files: [{ type: 'image/png' }] } }); });
  await waitFor(() => expect(screen.getByText('Formato de imagem não suportado')).toBeTruthy());
  expect(screen.getByLabelText('Escolher imagem')).toBeTruthy();
});

it('exibe o aviso permanente de privacidade', () => {
  expect(render(<ImportarExtratoScreen />).getByText(/enviadas ao serviço Antigravity/)).toBeTruthy();
});

it('reenviar o mesmo print informa quais lançamentos já estavam importados', async () => {
  const screen = render(<ImportarExtratoScreen />);
  await load(screen);
  await act(async () => { fireEvent.press(screen.getByLabelText('Importar 2 lançamento(s)')); });
  const ids = mockStore.addTransaction.mock.calls.map((c: any) => c[0].notificationImportId);
  mockStore.transactions = ids.map((id: string) => ({ notificationImportId: id }));
  mockStore.addTransaction.mockClear();
  await load(screen);
  await act(async () => { fireEvent.press(screen.getByLabelText('Importar 2 lançamento(s)')); });
  expect(screen.getByText(/0 lançamento\(s\) importado\(s\)\. 2 já estavam importados/)).toBeTruthy();
});

describe('catálogo na tela', () => {
  it('lê o catálogo salvo e o aplica ao próximo print; linhas ignoradas vêm desmarcadas', async () => {
    mockStorage['@horizonte:statement_import'] = JSON.stringify({ categoryMemory: {}, catalog: [
      { id: 'a', match: 'Padaria', description: 'Pão', category: 'Mercado', action: 'lancar' },
      { id: 'b', match: 'Salário', description: 'Salário', category: '', action: 'ignorar' }] });
    const screen = render(<ImportarExtratoScreen />);
    await load(screen, 'Pão');
    expect(screen.getByText('Pão')).toBeTruthy();
    expect(screen.getByText('Extrato: Padaria')).toBeTruthy();
    expect(screen.getByLabelText('Incluir Salário').props.accessibilityState.checked).toBe(false);
    expect(screen.getByText('Ignorado pelo catálogo.')).toBeTruthy();
    expect(screen.getByLabelText('Categoria de Pão').props.value).toBe('Mercado');
  });
  it('Catalogar salva a regra, preservando a lembrança de categorias', async () => {
    mockStorage['@horizonte:statement_import'] = JSON.stringify({ categoryMemory: { x: 'Lazer' }, catalog: [] });
    const screen = render(<ImportarExtratoScreen />);
    await load(screen);
    await act(async () => { fireEvent.press(screen.getByLabelText('Catalogar Padaria')); });
    const saved = JSON.parse(mockStorage['@horizonte:statement_import']);
    expect(saved.categoryMemory).toEqual({ x: 'Lazer' });
    expect(saved.catalog).toEqual([expect.objectContaining({ match: 'Padaria', description: 'Padaria', category: 'Alimentação', action: 'lancar' })]);
    expect(screen.getByText(/"Padaria" salvo/)).toBeTruthy();
  });
  it('painel: adiciona e remove uma regra', async () => {
    const screen = render(<ImportarExtratoScreen />);
    fireEvent.press(screen.getByLabelText('Catálogo de estabelecimentos'));
    fireEvent.changeText(screen.getByLabelText('Texto no extrato'), 'DL UberRides');
    fireEvent.changeText(screen.getByLabelText('Descrição padrão'), 'Uber');
    fireEvent.changeText(screen.getByLabelText('Valor habitual'), '17,90');
    await act(async () => { fireEvent.press(screen.getByLabelText('Adicionar ao catálogo')); });
    expect(JSON.parse(mockStorage['@horizonte:statement_import']).catalog[0]).toMatchObject({ match: 'DL UberRides', description: 'Uber', usualAmount: 17.9 });
    await act(async () => { fireEvent.press(screen.getByLabelText('Remover DL UberRides do catálogo')); });
    expect(JSON.parse(mockStorage['@horizonte:statement_import']).catalog).toEqual([]);
  });
  it('não adiciona regra sem texto do extrato', async () => {
    const screen = render(<ImportarExtratoScreen />);
    fireEvent.press(screen.getByLabelText('Catálogo de estabelecimentos'));
    await act(async () => { fireEvent.press(screen.getByLabelText('Adicionar ao catálogo')); });
    expect(screen.getByText('Informe o texto que aparece no extrato.')).toBeTruthy();
    expect(mockStorage['@horizonte:statement_import']).toBeUndefined();
  });
});
