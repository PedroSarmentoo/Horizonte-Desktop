import React from 'react';
import { Alert, Platform } from 'react-native';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { MenuScreen } from '../components/screens/MenuScreen';

jest.mock('../lib/cloudBridge', () => ({ cloudBridge: null }));

let mockStore: any;
const mockTheme: any = { colors: require('../constants/theme').Colors.light, themeMode: 'system', primaryColor: '#007AFF', setThemeMode: jest.fn(), setPrimaryColor: jest.fn(), reloadTheme: jest.fn() };

jest.mock('../context/StoreContext', () => ({ useStoreContext: () => mockStore }));
jest.mock('../hooks/useTheme', () => ({ useTheme: () => mockTheme }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: ({ name }: any) => require('react').createElement(require('react-native').Text, null, name) }));
jest.mock('expo-file-system', () => ({ documentDirectory: 'file://documents/', EncodingType: { UTF8: 'utf8' }, writeAsStringAsync: jest.fn() }));
jest.mock('expo-sharing', () => ({ isAvailableAsync: jest.fn(async () => true), shareAsync: jest.fn() }));
jest.mock('expo-document-picker', () => ({ getDocumentAsync: jest.fn() }));
jest.mock('@/lib/backup', () => ({ createBackup: jest.fn(async () => ({ version: '2.0', data: {} })), parseBackup: jest.fn((value) => ({ data: { transactions: value?.data?.transactions || [] }, legacy: false })) }));
// 24/12/2026: antes eram constantes usadas dentro do jest.mock; o import da tela rodava antes delas e recebia undefined.
const mockFileSystem = jest.requireMock('expo-file-system');
const mockSharing = jest.requireMock('expo-sharing');
const mockPicker = jest.requireMock('expo-document-picker');
const mockBackup = jest.requireMock('@/lib/backup');
jest.mock('../components/TagManagementModal', () => ({ TagManagementModal: ({ visible }: any) => visible ? require('react').createElement(require('react-native').Text, null, 'Categorias abertas') : null }));
jest.mock('../components/AdjustmentManagementModal', () => ({ AdjustmentManagementModal: ({ visible }: any) => visible ? require('react').createElement(require('react-native').Text, null, 'Ajustes abertos') : null }));

const navigation = { accounts: jest.fn(), projects: jest.fn(), goals: jest.fn(), home: jest.fn(), totals: jest.fn() };
const transaction = { id: 't', description: 'Mercado', amount: 25, accountId: 'bank', type: 'despesa', date: '2026-10-18', paid: true, recurrence: 'unica' };

beforeEach(() => {
  jest.clearAllMocks();
  Object.defineProperty(Platform, 'OS', { configurable: true, value: 'android' });
  mockPicker.getDocumentAsync.mockResolvedValue({ canceled: true });
  mockStore = { accounts: [{ id: 'bank', name: 'Conta', balance: 0, type: 'corrente', color: '#000', icon: 'wallet' }], transactions: [transaction], restoreBackup: jest.fn(), clearAllData: jest.fn(), syncBalances: jest.fn(), purgeAdjustments: jest.fn() };
});

function screen() { return render(<MenuScreen onNavigateToAccounts={navigation.accounts} onNavigateToProjects={navigation.projects} onNavigateToMetas={navigation.goals} onNavigateToHomeLayout={navigation.home} onNavigateToTotaisLayout={navigation.totals} />); }
function confirmedAction(spy: jest.SpyInstance, title: string) { const call = spy.mock.calls.find(([value]) => value === title); return call?.[2]?.find((item: any) => typeof item.onPress === 'function')?.onPress; }

it('aciona todas as navegações, modais de gerenciamento e aparência', () => {
  const ui = screen();
  fireEvent.press(ui.getByText('Gerenciar Contas')); fireEvent.press(ui.getByText('Gerenciar Projetos')); fireEvent.press(ui.getByText('Gerenciar Metas')); fireEvent.press(ui.getByText('Personalizar Tela Inicial')); fireEvent.press(ui.getByText('Personalizar Tela de Totais'));
  expect(navigation).toEqual(expect.objectContaining({ accounts: expect.any(Function), projects: expect.any(Function), goals: expect.any(Function), home: expect.any(Function), totals: expect.any(Function) }));
  expect(navigation.accounts).toHaveBeenCalled(); expect(navigation.projects).toHaveBeenCalled(); expect(navigation.goals).toHaveBeenCalled(); expect(navigation.home).toHaveBeenCalled(); expect(navigation.totals).toHaveBeenCalled();
  fireEvent.press(ui.getByText('Gerenciar Categorias')); expect(ui.getByText('Categorias abertas')).toBeTruthy();
  fireEvent.press(ui.getByText('Ajustes de Saldo')); expect(ui.getByText('Ajustes abertos')).toBeTruthy();
  fireEvent.press(ui.getByText('Tema')); fireEvent.press(ui.getByText('Ativado (Escuro)')); expect(mockTheme.setThemeMode).toHaveBeenCalledWith('dark');
  fireEvent.press(ui.getByText('Cor principal')); expect(ui.getByText('Cor Principal')).toBeTruthy();
});

it('despacha backup, restauração cancelada e exportação sem tocar em dados reais', async () => {
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  try {
    const ui = screen();
    await act(async () => { fireEvent.press(ui.getByText('Criar Backup de Segurança')); });
    await waitFor(() => {
      expect(mockSharing.shareAsync).toHaveBeenCalledTimes(1);
      expect(ui.queryByText('Preparando...')).toBeNull();
    });
    expect(mockBackup.createBackup).toHaveBeenCalledTimes(1);
    expect(mockFileSystem.writeAsStringAsync).toHaveBeenNthCalledWith(
      1,
      expect.stringMatching(/Horizonte_Backup_.*\.json$/),
      JSON.stringify({ version: '2.0', data: {} }),
      { encoding: 'utf8' },
    );
    expect(mockSharing.shareAsync).toHaveBeenNthCalledWith(
      1,
      expect.stringMatching(/Horizonte_Backup_.*\.json$/),
      expect.objectContaining({ mimeType: 'application/json' }),
    );

    await act(async () => { fireEvent.press(ui.getByText('Restaurar Backup')); });
    await waitFor(() => {
      expect(mockPicker.getDocumentAsync).toHaveBeenCalledTimes(1);
      expect(ui.queryByText('Lendo...')).toBeNull();
    });
    expect(mockBackup.parseBackup).not.toHaveBeenCalled();
    expect(mockStore.restoreBackup).not.toHaveBeenCalled();

    await act(async () => { fireEvent.press(ui.getByText('Exportar para Excel (CSV)')); });
    await waitFor(() => {
      expect(mockSharing.shareAsync).toHaveBeenCalledTimes(2);
      expect(ui.queryByText('Exportando...')).toBeNull();
    });
    expect(mockFileSystem.writeAsStringAsync).toHaveBeenNthCalledWith(
      2,
      expect.stringMatching(/Horizonte_Relatorio_.*\.csv$/),
      expect.stringContaining('Mercado'),
      { encoding: 'utf8' },
    );
    expect(mockSharing.shareAsync).toHaveBeenNthCalledWith(
      2,
      expect.stringMatching(/Horizonte_Relatorio_.*\.csv$/),
      expect.objectContaining({ mimeType: 'text/csv' }),
    );
    expect(alert.mock.calls.filter(([title]) => title === 'Erro')).toEqual([]);
  } finally {
    alert.mockRestore();
  }
});

it('solicita confirmação antes de sincronizar, remover ajustes e apagar dados', () => {
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  const ui = screen();
  fireEvent.press(ui.getByText('Sincronizar Saldos (Correção)'));
  act(() => confirmedAction(alert, 'Sincronizar Saldos')?.()); expect(mockStore.syncBalances).toHaveBeenCalledWith(mockStore.transactions, mockStore.accounts);
  fireEvent.press(ui.getByText('Limpar Ajustes de Saldo'));
  act(() => confirmedAction(alert, 'Limpar Ajustes de Saldo')?.()); expect(mockStore.purgeAdjustments).toHaveBeenCalled();
  fireEvent.press(ui.getByText('Limpar todos os dados'));
  act(() => confirmedAction(alert, 'Atenção Crítica')?.()); expect(mockStore.clearAllData).toHaveBeenCalled();
  alert.mockRestore();
});
