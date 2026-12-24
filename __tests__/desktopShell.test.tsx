import React from 'react';
import { Text } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import { DesktopShell, SIDEBAR_ITEMS } from '../components/DesktopShell';

jest.mock('../hooks/useTheme', () => ({ useTheme: () => ({ colors: require('../constants/theme').Colors.light }) }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: ({ name }: any) => require('react').createElement(require('react-native').Text, null, name) }));

const setup = (activeTab: any = 'saldos') => {
  const onTabChange = jest.fn(), onAddClick = jest.fn();
  const ui = render(<DesktopShell activeTab={activeTab} onTabChange={onTabChange} onAddClick={onAddClick}><Text>conteúdo</Text></DesktopShell>);
  return { ui, onTabChange, onAddClick };
};

it('mostra todos os itens do menu lateral e o conteúdo', () => {
  jest.spyOn(require('react-native'), 'useWindowDimensions').mockReturnValue({ width: 1280, height: 800, scale: 1, fontScale: 1 });
  const { ui, onTabChange } = setup();
  for (const item of SIDEBAR_ITEMS) expect(ui.getByLabelText(item.label)).toBeTruthy();
  expect(ui.getByText('conteúdo')).toBeTruthy();
  fireEvent.press(ui.getByLabelText('Totais'));
  expect(onTabChange).toHaveBeenCalledWith('totais');
});

afterEach(() => jest.restoreAllMocks());

// 24/12/2026: 'troca de aba ao tocar em um item' juntado em 'mostra todos os itens do menu lateral e o conteúdo'

it('marca o item ativo; telas de layout contam como Menu', () => {
  const { ui } = setup('home_layout');
  expect(ui.getByLabelText('Menu').props.accessibilityState.selected).toBe(true);
  expect(ui.getByLabelText('Saldos').props.accessibilityState.selected).toBe(false);
});

it('botão e atalho N abrem novo lançamento; N é ignorado ao digitar em campo', () => {
  let handler: ((e: any) => void) | undefined;
  const w = window as any;
  w.addEventListener = (type: string, fn: any) => { if (type === 'keydown') handler = fn; };
  w.removeEventListener = jest.fn();
  const { ui, onAddClick } = setup();
  fireEvent.press(ui.getByLabelText('Novo lançamento'));
  expect(onAddClick).toHaveBeenCalledTimes(1);
  const key = (extra: object) => act(() => { handler!({ key: 'n', preventDefault: jest.fn(), ...extra }); });
  key({ target: { tagName: 'DIV' } });
  expect(onAddClick).toHaveBeenCalledTimes(2);
  key({ target: { tagName: 'INPUT' } });
  key({ target: { tagName: 'TEXTAREA' } });
  key({ ctrlKey: true, target: { tagName: 'DIV' } });
  expect(onAddClick).toHaveBeenCalledTimes(2);
  delete w.addEventListener; delete w.removeEventListener;
});

describe('layout de celular', () => {
  afterEach(() => jest.restoreAllMocks());
  it('abaixo de 700 px mostra barra de abas, mantém navegação e novo lançamento', () => {
    jest.spyOn(require('react-native'), 'useWindowDimensions').mockReturnValue({ width: 390, height: 800, scale: 2, fontScale: 1 });
    const { ui, onTabChange, onAddClick } = setup();
    for (const label of ['Saldos', 'Cartões', 'Totais', 'Horizonte', 'Menu']) expect(ui.getByLabelText(label)).toBeTruthy();
    for (const label of ['A receber', 'Contas', 'Projetos', 'Metas']) expect(ui.queryByLabelText(label)).toBeNull();
    fireEvent.press(ui.getByLabelText('Menu'));
    expect(onTabChange).toHaveBeenCalledWith('menu');
    fireEvent.press(ui.getByLabelText('Novo lançamento'));
    expect(onAddClick).toHaveBeenCalledTimes(1);
    expect(ui.queryByLabelText('Atualizar dados')).toBeNull();
  });
});
