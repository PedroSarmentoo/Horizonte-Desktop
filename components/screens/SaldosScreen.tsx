import React, { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Pressable, FlatList, ScrollView, Alert, Modal, TextInput, Switch, Platform, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@/hooks/useTheme';
import { useStoreContext } from '@/context/StoreContext';
import { formatCurrency, formatDate } from '@/lib/utils';
import { financialDate, goalForecast } from '@/lib/financialDate';
import { DEFAULT_SALDOS_FILTERS, EMPTY_PROJECT, filterMonth, FinancialIndex, SaldosFilters } from '@/lib/financialIndex';
import { Account, Goal, HomeSection, Project, TabType, Transaction } from '@/constants/types';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ThemeColors } from '@/constants/theme';
import { ProjectTransactionsModal } from '../ProjectTransactionsModal';
import { RecurrenceActionModal } from '../RecurrenceActionModal';
import { TransactionItem } from '../TransactionItem';
import { BENTO_WIDE } from '../bento';
import { SaldosBento } from './SaldosBento';

export interface SaldosViewState { month: string; filters: SaldosFilters; limit: number; scrollOffset: number }
interface Props { viewStateRef?: React.MutableRefObject<SaldosViewState | null>; onNavigate?: (tab: TabType, accountId?: string) => void }
const EMPTY_TRANSACTIONS: Transaction[] = [];
const monthLabel = (month: string) => financialDate(`${month}-01`).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
const filterCount = (f: SaldosFilters) => Number(f.type !== 'todas') + Number(f.accountId !== 'todas') + Number(f.status !== 'todos') + Number(!!f.query.trim()) + Number(f.includeAdjustments);

export function SaldosScreen({ viewStateRef, onNavigate }: Props) {
  const { colors } = useTheme();
  const dimensions = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const width = dimensions.width - insets.left - insets.right;
  const fontScale = dimensions.fontScale;
  const bento = width / fontScale >= BENTO_WIDE; // PC largo: mais respiro nas laterais
  const { accounts, transactions, tags, projects, goals, homeLayout, financialIndex: index, today, deleteTransaction, updateTransaction } = useStoreContext();
  const initial = useRef(viewStateRef?.current);
  const [month, setMonth] = useState(initial.current?.month || today.slice(0, 7));
  const [filters, setFilters] = useState<SaldosFilters>(initial.current?.filters || DEFAULT_SALDOS_FILTERS);
  const [limit, setLimit] = useState(initial.current?.limit || 20);
  const [draft, setDraft] = useState(filters);
  const [filterOpen, setFilterOpen] = useState(false);
  const [selectedProject, setSelectedProject] = useState<Project | null>(null);
  const [deleteFamilyId, setDeleteFamilyId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const rowRefs = useRef(new Map<string, { close: () => void }>()).current;
  const openedRow = useRef<string | null>(null);
  const previousToday = useRef(today);
  const scrollOffset = useRef(initial.current?.scrollOffset || 0);
  const deferredQuery = useDeferredValue(filters.query);
  const effectiveFilters = useMemo(() => ({ ...filters, query: deferredQuery }), [filters, deferredQuery]);
  const filtered = useMemo(() => filterMonth(index, month, effectiveFilters), [index, month, effectiveFilters]);
  const visibleTransactions = useMemo(() => filtered.slice(0, limit), [filtered, limit]);
  const tagByLabel = useMemo(() => new Map(tags.map(tag => [tag.label, tag])), [tags]);
  const activeCount = filterCount(filters);
  const layout = useMemo(() => {
    const position = homeLayout.findIndex(s => s.id === 'transactions');
    return { before: homeLayout.slice(0, position < 0 ? homeLayout.length : position), after: position < 0 ? [] : homeLayout.slice(position + 1), transactions: homeLayout.find(s => s.id === 'transactions')?.visible ?? true };
  }, [homeLayout]);
  const closeRow = useCallback(() => { if (openedRow.current) rowRefs.get(openedRow.current)?.close(); openedRow.current = null; }, [rowRefs]);
  useEffect(() => {
    if (month === previousToday.current.slice(0, 7) && previousToday.current !== today) setMonth(today.slice(0, 7));
    previousToday.current = today;
  }, [today, month]);
  useEffect(() => {
    if (viewStateRef) viewStateRef.current = { month, filters, limit, scrollOffset: scrollOffset.current };
  }, [month, filters, limit, viewStateRef]);
  useEffect(() => { closeRow(); }, [month, filters, closeRow]);
  useEffect(() => {
    if (filters.accountId !== 'todas' && !index.accountById.has(filters.accountId)) setFilters(previous => ({ ...previous, accountId: 'todas' }));
  }, [index, filters.accountId]);
  const navigateMonth = useCallback((offset: number) => {
    setMonth(previous => { const date = financialDate(`${previous}-01`); date.setMonth(date.getMonth() + offset); return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`; });
    setLimit(20);
  }, []);
  const clearFilters = useCallback(() => { setFilters(DEFAULT_SALDOS_FILTERS); setDraft(DEFAULT_SALDOS_FILTERS); setLimit(20); }, []);
  const openAccount = useCallback((account: Account) => {
    if (account.type === 'cartao_credito') onNavigate?.('cartao', account.id);
    else { setFilters({ ...DEFAULT_SALDOS_FILTERS, accountId: account.id }); setMonth(today.slice(0, 7)); setLimit(20); }
  }, [onNavigate, today]);
  const remove = useCallback(async (id: string, mode: 'single' | 'future' | 'all') => {
    try { await deleteTransaction(id, mode); }
    catch { if (Platform.OS === 'web') window.alert('Não foi possível excluir o lançamento. Tente novamente.'); else Alert.alert('Erro', 'Não foi possível excluir o lançamento. Tente novamente.'); }
  }, [deleteTransaction]);
  const promptDelete = useCallback((id: string) => {
    closeRow();
    const tx = transactions.find(t => t.id === id);
    if (!tx) return;
    if (tx.groupId) setDeleteFamilyId(id);
    else if (Platform.OS === 'web') { if (window.confirm('Deseja excluir este lançamento?')) void remove(id, 'single'); }
    else Alert.alert('Excluir lançamento', 'Deseja excluir este lançamento?', [{ text: 'Cancelar', style: 'cancel' }, { text: 'Excluir', style: 'destructive', onPress: () => { void remove(id, 'single'); } }]);
  }, [transactions, closeRow, remove]);
  const confirmPayment = useCallback((tx: Transaction) => {
    if (busyId) return;
    const run = async () => {
      setBusyId(tx.id);
      try { await updateTransaction({ ...tx, paid: true, date: today }, 'single'); }
      catch { if (Platform.OS === 'web') window.alert('Não foi possível confirmar o lançamento. Tente novamente.'); else Alert.alert('Erro', 'Não foi possível confirmar o lançamento. Tente novamente.'); }
      finally { setBusyId(null); }
    };
    const body = 'O pagamento ou recebimento já aconteceu? A data será atualizada para hoje.';
    if (Platform.OS === 'web') { if (window.confirm(body)) void run(); return; }
    Alert.alert('Confirmar realização', body, [{ text: 'Cancelar', style: 'cancel' }, { text: 'Confirmar', onPress: () => { void run(); } }]);
  }, [busyId, today, updateTransaction]);
  const onSwipeOpen = useCallback((id: string) => { if (openedRow.current !== id) closeRow(); openedRow.current = id; }, [closeRow]);
  const renderActions = useCallback((id: string) => <TouchableOpacity accessibilityRole="button" accessibilityLabel="Excluir lançamento" onPress={() => promptDelete(id)} style={[styles.deleteAction, { backgroundColor: colors.destructive }]}><Text style={{ color: '#FFF' }}>Excluir</Text></TouchableOpacity>, [promptDelete, colors.destructive]);
  const renderItem = useCallback(({ item: tx, index: position }: { item: Transaction; index: number }) => {
    const meta = index.metadata.get(tx.id)!;
    const previous = visibleTransactions[position - 1];
    const newDay = !!previous && index.metadata.get(previous.id)?.day !== meta.day;
    return <View style={newDay ? { marginTop: 16 } : undefined}>
      <TransactionItem transaction={tx} account={index.accountById.get(tx.accountId)} targetAccount={index.accountById.get(tx.targetAccountId || '')} selectedAccountId={filters.accountId} status={meta.status} tag={tagByLabel.get(tx.tag || '')} colors={colors} hideIcon swipeable rowRefs={rowRefs} onSwipeableWillOpen={onSwipeOpen} renderRightActions={renderActions} onConfirm={busyId ? undefined : confirmPayment} />
    </View>;
  }, [index, visibleTransactions, filters.accountId, tagByLabel, colors, rowRefs, onSwipeOpen, renderActions, busyId, confirmPayment]);
  const showSection = (id: string) => homeLayout.find(sec => sec.id === id)?.visible ?? true;
  const header = <View style={styles.section}>
    <SaldosBento index={index} month={month} today={today} accounts={accounts} projects={projects.filter(p => p.active !== false)} goals={goals}
      show={{ balance: showSection('balance'), accounts: showSection('accounts'), projects: showSection('projects'), goals: showSection('goals'), transactions: showSection('transactions') }}
      onNavigate={onNavigate} onProject={setSelectedProject} onAccount={openAccount} navigateMonth={navigateMonth} />
    {layout.transactions && <View style={styles.section}>
      <View style={styles.toolbar}><Text numberOfLines={1} style={[styles.title, { color: colors.foreground }]}>Lançamentos</Text><TouchableOpacity accessibilityRole="button" accessibilityLabel={`Filtrar lançamentos, ${activeCount} filtros ativos`} onPress={() => { setDraft(filters); setFilterOpen(true); }} style={[styles.iconButton, { paddingHorizontal: 16, borderRadius: 10, borderWidth: 1, borderColor: activeCount ? colors.primary : colors.border, backgroundColor: activeCount ? colors.primary + '1A' : colors.card }]}><Text style={{ color: activeCount ? colors.primary : colors.foreground, fontWeight: '600' }}>Filtros{activeCount ? ` (${activeCount})` : ''}</Text></TouchableOpacity></View>
      <Text style={[styles.caption, { color: colors.mutedForeground }]}>Filtros e busca alteram somente os lançamentos. O resumo acima considera todas as contas.</Text>
      <TextInput accessibilityLabel="Buscar lançamentos" placeholder="Buscar por descrição" placeholderTextColor={colors.mutedForeground} value={filters.query} onChangeText={query => { setFilters(previous => ({ ...previous, query })); setLimit(20); }} style={[styles.input, { color: colors.foreground, backgroundColor: colors.card, borderColor: colors.border }]} />
      <Text style={[styles.caption, { color: colors.mutedForeground }]}>{Math.min(limit, filtered.length)} de {filtered.length} lançamentos{filters.accountId !== 'todas' ? ` • ${index.accountById.get(filters.accountId)?.name || ''}` : ''}</Text>
    </View>}
  </View>;
  const footer = <View style={styles.section}>
    {layout.transactions && (limit < filtered.length ? <TouchableOpacity accessibilityRole="button" onPress={() => setLimit(v => v + 20)} style={[styles.button, { backgroundColor: colors.card, borderColor: colors.border }]}><Text style={{ color: colors.foreground }}>Carregar mais 20 lançamentos</Text></TouchableOpacity> : filtered.length > 0 ? <Text style={[styles.caption, { color: colors.mutedForeground }]}>Fim dos lançamentos deste filtro.</Text> : null)}
  </View>;
  return <View style={{ flex: 1, backgroundColor: colors.background }}>
    <FlatList data={layout.transactions ? visibleTransactions : EMPTY_TRANSACTIONS} keyExtractor={tx => tx.id} renderItem={renderItem} ListHeaderComponent={header} ListFooterComponent={footer} initialNumToRender={8} maxToRenderPerBatch={8} windowSize={5} keyboardShouldPersistTaps="handled" contentContainerStyle={[styles.content, bento && { paddingHorizontal: 32, paddingTop: 28, paddingBottom: 36 }]} contentOffset={{ x: 0, y: initial.current?.scrollOffset || 0 }} scrollEventThrottle={200} onScroll={event => { scrollOffset.current = event.nativeEvent.contentOffset.y; if (viewStateRef?.current) viewStateRef.current.scrollOffset = scrollOffset.current; }} ListEmptyComponent={layout.transactions ? <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
      <Text style={{ color: colors.foreground }}>{activeCount ? 'Nenhum lançamento corresponde aos filtros.' : `Nenhum lançamento em ${monthLabel(month)}.`}</Text>
      {activeCount > 0 && <TouchableOpacity accessibilityRole="button" onPress={clearFilters} style={styles.iconButton}><Text style={{ color: colors.foreground, textDecorationLine: 'underline' }}>Limpar filtros</Text></TouchableOpacity>}
    </View> : null} />
    <Modal visible={filterOpen} transparent animationType="slide" onRequestClose={() => setFilterOpen(false)}>
      <View style={styles.overlay}><Pressable accessibilityLabel="Cancelar filtros" style={StyleSheet.absoluteFill} onPress={() => setFilterOpen(false)} />
        <View style={[styles.modal, { backgroundColor: colors.card, paddingBottom: Math.max(24, insets.bottom + 16) }]}>
          <Text style={[styles.title, { color: colors.foreground }]}>Filtrar lançamentos</Text>
          <ScrollView keyboardShouldPersistTaps="handled">
            <Text style={[styles.label, { color: colors.foreground }]}>Tipo</Text>
            <View style={styles.chips}>{(['todas', 'receita', 'despesa', 'transferencia'] as const).map(type => <FilterChip key={type} label={{ todas: 'Todos os tipos', receita: 'Receita', despesa: 'Despesa', transferencia: 'Transferência' }[type]} selected={draft.type === type} onPress={() => setDraft(v => ({ ...v, type }))} colors={colors} />)}</View>
            <Text style={[styles.label, { color: colors.foreground }]}>Situação</Text>
            <View style={styles.chips}>{(['todos', 'realizado', 'previsto', 'vencido'] as const).map(status => <FilterChip key={status} label={{ todos: 'Todas as situações', realizado: 'Realizado', previsto: 'Previsto', vencido: 'Vencido' }[status]} selected={draft.status === status} onPress={() => setDraft(v => ({ ...v, status }))} colors={colors} />)}</View>
            <Text style={[styles.label, { color: colors.foreground }]}>Conta</Text>
            <View style={styles.chips}><FilterChip label="Todas as contas" selected={draft.accountId === 'todas'} onPress={() => setDraft(v => ({ ...v, accountId: 'todas' }))} colors={colors} />{accounts.map(account => <FilterChip key={account.id} label={account.name} selected={draft.accountId === account.id} onPress={() => setDraft(v => ({ ...v, accountId: account.id }))} colors={colors} />)}</View>
            <View style={styles.toolbar}><Text style={[styles.caption, { color: colors.foreground, flex: 1 }]}>Mostrar ajustes e saldos iniciais</Text><Switch accessibilityLabel="Mostrar ajustes e saldos iniciais" value={draft.includeAdjustments} onValueChange={includeAdjustments => setDraft(v => ({ ...v, includeAdjustments }))} /></View>
          </ScrollView>
          <TouchableOpacity accessibilityRole="button" style={[styles.button, { backgroundColor: colors.foreground }]} onPress={() => { setFilters(draft); setLimit(20); setFilterOpen(false); }}><Text style={{ color: colors.background }}>Aplicar filtros</Text></TouchableOpacity>
          <View style={styles.toolbar}><TouchableOpacity accessibilityRole="button" style={styles.iconButton} onPress={() => setDraft(DEFAULT_SALDOS_FILTERS)}><Text style={{ color: colors.foreground }}>Limpar seleção</Text></TouchableOpacity><TouchableOpacity accessibilityRole="button" style={styles.iconButton} onPress={() => setFilterOpen(false)}><Text style={{ color: colors.foreground }}>Cancelar</Text></TouchableOpacity></View>
        </View>
      </View>
    </Modal>
    <RecurrenceActionModal visible={!!deleteFamilyId} actionType="delete" onClose={() => setDeleteFamilyId(null)} onSelect={mode => { if (deleteFamilyId) void remove(deleteFamilyId, mode); setDeleteFamilyId(null); }} />
    {selectedProject && <ProjectTransactionsModal project={selectedProject} onClose={() => setSelectedProject(null)} />}
  </View>;
}

function FilterChip({ label, selected, onPress, colors }: { label: string; selected: boolean; onPress: () => void; colors: ThemeColors }) {
  return <TouchableOpacity accessibilityRole="button" accessibilityState={{ selected }} onPress={onPress} style={[styles.chip, { backgroundColor: selected ? colors.foreground : colors.card, borderColor: colors.border }]}><Text style={{ color: selected ? colors.background : colors.foreground }}>{label}</Text></TouchableOpacity>;
}
const styles = StyleSheet.create({
  bentoRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 14, alignItems: 'stretch' },
  cardRow: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 12 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 16, alignItems: 'flex-start' }, gridCell: { flexBasis: '48%', flexGrow: 1, flexShrink: 1, minWidth: 0 }, fullCell: { flexBasis: '100%', minWidth: 0 }, accountCardWide: { width: '23.8%', minWidth: 200, marginRight: 0, minHeight: 150 }, accountGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  monthCard: { padding: 8, gap: 0 }, monthNavigation: { flexDirection: 'row', alignItems: 'center' },
  content: { padding: 16, paddingBottom: 32 }, section: { gap: 12, marginBottom: 16 }, card: { padding: 20, borderRadius: 20, borderWidth: StyleSheet.hairlineWidth, gap: 8 },
  title: { fontSize: 17, fontWeight: '700', flexShrink: 1 }, label: { fontSize: 14, fontWeight: '600', marginVertical: 4 }, caption: { fontSize: 13, lineHeight: 19 }, balance: { fontSize: 32, fontWeight: '700', flexShrink: 1 }, cents: { fontSize: 20, fontWeight: '700' }, value: { fontSize: 17, fontWeight: '600', flexShrink: 1 },
  toolbar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }, iconButton: { padding: 12, minHeight: 44, minWidth: 44, alignItems: 'center', justifyContent: 'center' }, stats: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', columnGap: 48, rowGap: 12, marginVertical: 8 }, stat: { flexGrow: 0, flexShrink: 1, gap: 4 },
  smallCard: { padding: 16, borderRadius: 16, borderWidth: StyleSheet.hairlineWidth, marginRight: 12, gap: 6 }, wideCard: { padding: 20, borderRadius: 20, borderWidth: StyleSheet.hairlineWidth, marginRight: 12, gap: 8 }, track: { height: 8, borderRadius: 4, overflow: 'hidden', marginVertical: 8 }, fill: { height: 8, borderRadius: 4 },
  input: { padding: 14, borderRadius: 12, borderWidth: 1, fontSize: 16 }, button: { padding: 16, borderRadius: 14, borderWidth: StyleSheet.hairlineWidth, alignItems: 'center', marginVertical: 12 }, dayHeading: { fontSize: 13, fontWeight: '600', marginTop: 16, marginBottom: 8 }, deleteAction: { width: 88, alignItems: 'center', justifyContent: 'center' },
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'flex-end' }, modal: { maxHeight: '90%', borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 24, paddingBottom: 32, gap: 12 }, chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 16 }, chip: { borderWidth: 1, borderRadius: 20, padding: 12, minHeight: 44, maxWidth: '100%' },
});
