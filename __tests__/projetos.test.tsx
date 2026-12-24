import React from 'react';
import { render, fireEvent, act, within } from '@testing-library/react-native';
import { ProjetosScreen } from '../components/screens/ProjetosScreen';
import { ProjectTransactionsModal } from '../components/ProjectTransactionsModal';
import { buildFinancialIndex, EMPTY_PROJECT } from '../lib/financialIndex';
import { buildBackup, parseBackup } from '../lib/backup';
import { Account, Project, Transaction } from '../constants/types';
import { formatCurrency } from '../lib/utils';

let mockStore: any;
let mockDimensions = { width: 390, height: 844, scale: 3, fontScale: 1 };
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({ __esModule: true, default: () => mockDimensions }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 24, left: 0, right: 0 }) }));
jest.mock('../context/StoreContext', () => ({ useStoreContext: () => mockStore }));
jest.mock('../hooks/useTheme', () => ({ useTheme: () => ({ colors: require('../constants/theme').Colors.light }) }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: ({ name }: any) => require('react').createElement(require('react-native').Text, null, name) }));
jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));
jest.mock('expo-secure-store', () => ({ getItemAsync: jest.fn(), setItemAsync: jest.fn(), deleteItemAsync: jest.fn() }));
jest.mock('expo-router', () => ({ useRouter: () => ({ push: jest.fn() }) }));
jest.mock('react-native-gesture-handler', () => ({ Swipeable: require('react').forwardRef(({ children }: any, ref: any) => {
  require('react').useImperativeHandle(ref, () => ({ close: jest.fn() })); return children;
}) }));

const bank: Account = { id: 'a', name: 'Conta A', balance: 0, type: 'corrente', color: '#000', icon: 'wallet' };
const entry = (values: Partial<Transaction>): Transaction => ({
  id: 't', description: 'Gasto', amount: 100, date: '2026-10-10', accountId: 'a', type: 'despesa', recurrence: 'unica', paid: true, ...values,
});
function refresh() {
  mockStore.financialIndex = buildFinancialIndex(mockStore.accounts, mockStore.transactions, mockStore.goals, new Date(2026, 9, 17));
}

beforeEach(() => {
  mockDimensions = { width: 390, height: 844, scale: 3, fontScale: 1 };
  jest.useFakeTimers();
  jest.setSystemTime(new Date(2026, 9, 17, 12));
  mockStore = {
    accounts: [{ ...bank }],
    transactions: [],
    goals: [],
    projects: [],
    tags: [],
    today: '2026-10-17',
    addProject: jest.fn().mockResolvedValue(undefined),
    updateProject: jest.fn().mockResolvedValue(undefined),
    deleteProject: jest.fn().mockResolvedValue(undefined),
    getProjectStats: (id: string) => mockStore.financialIndex.projects.get(id) || EMPTY_PROJECT,
    getProjectSpent: (id: string) => (mockStore.financialIndex.projects.get(id) || EMPTY_PROJECT).spent,
  };
  refresh();
});

afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

it('cria projeto Só controle de gastos ocultando o campo de valor e salvando com kind gastos e targetBudget 0', async () => {
  const screen = render(<ProjetosScreen />);
  fireEvent.press(screen.getByLabelText('Criar novo projeto'));
  expect(screen.getByPlaceholderText('0,00')).toBeTruthy();

  fireEvent.press(screen.getByLabelText('Tipo Só controle de gastos'));
  expect(screen.queryByPlaceholderText('0,00')).toBeNull();
  expect(screen.queryByText('Orçamento Alvo')).toBeNull();
  expect(screen.queryByText('Limite de gastos')).toBeNull();

  fireEvent.changeText(screen.getByPlaceholderText('Ex: Reforma do Quarto'), 'Gastos do carro');
  await act(async () => {
    fireEvent.press(screen.getByLabelText('Salvar projeto'));
  });

  expect(mockStore.addProject).toHaveBeenCalledTimes(1);
  expect(mockStore.addProject).toHaveBeenCalledWith(expect.objectContaining({
    name: 'Gastos do carro',
    kind: 'gastos',
    targetBudget: 0,
  }));
});

it('exige valor maior que zero para Projeto e Orçamento limite sem chamar addProject', () => {
  const screen = render(<ProjetosScreen />);
  fireEvent.press(screen.getByLabelText('Criar novo projeto'));
  fireEvent.changeText(screen.getByPlaceholderText('Ex: Reforma do Quarto'), 'Reforma');

  fireEvent.press(screen.getByLabelText('Salvar projeto'));
  expect(screen.getByText('Informe um orçamento maior que zero.')).toBeTruthy();
  expect(mockStore.addProject).not.toHaveBeenCalled();

  fireEvent.press(screen.getByLabelText('Tipo Orçamento limite'));
  expect(screen.queryByText('Informe um orçamento maior que zero.')).toBeNull();

  fireEvent.press(screen.getByLabelText('Salvar projeto'));
  expect(screen.getByText('Informe um limite de gastos maior que zero.')).toBeTruthy();
  expect(mockStore.addProject).not.toHaveBeenCalled();
});

it('edita projeto gastos e salva chamando updateProject com kind gastos e targetBudget 0', async () => {
  mockStore.projects = [{ id: 'p-gastos', name: 'Carro', targetBudget: 0, color: '#007AFF', active: true, kind: 'gastos' }];
  refresh();

  const screen = render(<ProjetosScreen />);
  fireEvent.press(screen.getByLabelText('Editar Carro'));
  expect(screen.getByText('Editar Projeto')).toBeTruthy();
  expect(screen.queryByPlaceholderText('0,00')).toBeNull();

  fireEvent.changeText(screen.getByDisplayValue('Carro'), 'Carro 2026');
  await act(async () => {
    fireEvent.press(screen.getByLabelText('Salvar projeto'));
  });

  expect(mockStore.updateProject).toHaveBeenCalledTimes(1);
  expect(mockStore.updateProject).toHaveBeenCalledWith(expect.objectContaining({
    id: 'p-gastos',
    name: 'Carro 2026',
    kind: 'gastos',
    targetBudget: 0,
  }));
});

it('exibe projeto gastos em destaque com total, Falta pagar e sem elementos de orçamento', () => {
  mockStore.projects = [{ id: 'p-gastos', name: 'Obra', targetBudget: 0, color: '#007AFF', active: true, kind: 'gastos' }];
  mockStore.transactions = [
    entry({ id: 't1', projectId: 'p-gastos', amount: 100, paid: true, date: '2026-10-10', tag: 'Moradia', description: 'Tinta' }),
    entry({ id: 't2', projectId: 'p-gastos', amount: 50, paid: false, date: '2026-10-20', tag: 'Outros', description: 'Pincel' }),
  ];
  refresh();

  const screen = render(<ProjetosScreen />);
  const hero = within(screen.getByTestId('projetos-hero'));

  expect(hero.getByText(formatCurrency(150))).toBeTruthy();
  expect(hero.getByText('Falta pagar')).toBeTruthy();
  expect(hero.getByText(formatCurrency(50))).toBeTruthy();
  expect(hero.queryByText('Restante')).toBeNull();
  expect(hero.queryByText('Juntei')).toBeNull();
  expect(hero.queryByText(/estourou/i)).toBeNull();
  expect(hero.queryByText(/^\d+%$/)).toBeNull();
  expect(hero.queryByText(/orçamento/i)).toBeNull();
  expect(hero.getAllByText(/%/)).toHaveLength(2);
  expect(hero.getByText('Moradia · 67%')).toBeTruthy();
  expect(hero.getByText('Outros · 33%')).toBeTruthy();
});

it('exibe projeto gastos como segundo da lista com contagem, categorias e Falta pagar sem Disponível nem estourou', () => {
  mockStore.projects = [
    { id: 'p-comum', name: 'Viagem', targetBudget: 5000, color: '#FF9500', active: true, kind: 'projeto' },
    { id: 'p-gastos', name: 'Obra', targetBudget: 0, color: '#007AFF', active: true, kind: 'gastos' },
  ];
  mockStore.transactions = [
    entry({ id: 't1', projectId: 'p-gastos', amount: 100, paid: true, date: '2026-10-10', tag: 'Moradia', description: 'Tinta' }),
    entry({ id: 't2', projectId: 'p-gastos', amount: 50, paid: false, date: '2026-10-20', tag: 'Outros', description: 'Pincel' }),
  ];
  refresh();

  const screen = render(<ProjetosScreen />);

  expect(screen.getByText('2 lançamentos')).toBeTruthy();
  expect(screen.getByText('Moradia · 67%')).toBeTruthy();
  expect(screen.getByText('Outros · 33%')).toBeTruthy();
  expect(screen.getByText(`Falta pagar: ${formatCurrency(50)}`)).toBeTruthy();
  expect(screen.queryByText(/Disponível/)).toBeNull();
  expect(screen.queryByText(/estourou/i)).toBeNull();
});

it('ProjectTransactionsModal mostra Total gasto para gastos e mantém Comprometido e Orçamento para projeto comum', () => {
  const gastosProject: Project = { id: 'p-gastos', name: 'Obra', targetBudget: 0, color: '#007AFF', active: true, kind: 'gastos' };
  const normalProject: Project = { id: 'p-comum', name: 'Viagem', targetBudget: 5000, color: '#FF9500', active: true, kind: 'projeto' };
  mockStore.projects = [gastosProject, normalProject];
  mockStore.transactions = [
    entry({ id: 't1', projectId: 'p-gastos', amount: 100, paid: true, date: '2026-10-10', description: 'Tinta' }),
    entry({ id: 't2', projectId: 'p-gastos', amount: 50, paid: false, date: '2026-10-20', description: 'Pincel' }),
    entry({ id: 't3', projectId: 'p-comum', amount: 200, paid: true, date: '2026-10-12', description: 'Passagem' }),
  ];
  refresh();

  const gastosModal = render(<ProjectTransactionsModal project={gastosProject} onClose={jest.fn()} />);
  expect(gastosModal.getByText(`Total gasto: ${formatCurrency(150)}`)).toBeTruthy();
  expect(gastosModal.getByText(`Falta pagar: ${formatCurrency(50)}`)).toBeTruthy();
  expect(gastosModal.queryByText(/Orçamento/)).toBeNull();
  expect(gastosModal.queryByText(/Comprometido/)).toBeNull();
  gastosModal.unmount();

  const normalModal = render(<ProjectTransactionsModal project={normalProject} onClose={jest.fn()} />);
  expect(normalModal.getByText(`Comprometido: ${formatCurrency(200)}`)).toBeTruthy();
  expect(normalModal.getByText(`Orçamento: ${formatCurrency(5000)}`)).toBeTruthy();
  expect(normalModal.queryByText(/Total gasto/)).toBeNull();
});

it('preserva kind gastos e targetBudget 0 na ida e volta do backup', () => {
  const snapshot = buildBackup({
    accounts: [{ ...bank }],
    transactions: [entry({ id: 't1', projectId: 'p-gastos', amount: 80 })],
    tags: [],
    monthlyBudgets: {},
    showPending: true,
    hasSeenOnboarding: true,
    projects: [{ id: 'p-gastos', name: 'Carro', targetBudget: 0, color: '#007AFF', active: true, kind: 'gastos' }],
    goals: [],
    homeLayout: [{ id: 'balance', visible: true }],
    totaisLayout: [{ id: 'stats', visible: true }],
    userSettings: { dailyAllowance: 0, safetyMargin: 0 },
    themeMode: 'dark',
    primaryColor: '#FF7043',
  });

  const parsed = parseBackup(snapshot);
  expect(parsed.data.projects).toEqual([
    expect.objectContaining({ id: 'p-gastos', name: 'Carro', kind: 'gastos', targetBudget: 0 }),
  ]);
});

it('abre a edição com o orçamento exato quando há centavos (19,99 × 100 não é inteiro)', () => {
  mockStore.projects = [{ id: 'p-comum', name: 'Viagem', targetBudget: 19.99, color: '#FF9500', active: true, kind: 'projeto' }];
  refresh();
  const screen = render(<ProjetosScreen />);
  fireEvent.press(screen.getByLabelText('Editar Viagem'));
  expect(screen.getByPlaceholderText('0,00').props.value).toBe('19,99');
});
