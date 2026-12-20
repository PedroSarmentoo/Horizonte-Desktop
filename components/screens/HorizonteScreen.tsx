import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, TouchableOpacity, View, useWindowDimensions } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { useTheme } from '@/hooks/useTheme';
import { useStoreContext } from '@/context/StoreContext';
import { formatCurrency, formatDateShort } from '@/lib/utils';
import { financialDate } from '@/lib/financialDate';
import { buildHorizonProjection, HorizonDayProjection, parseBudgetMoney } from '@/lib/horizonProjection';
import { useToday } from '@/hooks/useToday';
import { AreaLine, BENTO_WIDE, Grid, Pill, Tile, TileTitle, tone } from '@/components/bento';

const MONTHS = ['Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro'];
const SHORT = ['Jan','Fev','Mar','Abr','Mai','Jun','Jul','Ago','Set','Out','Nov','Dez'];
const ACTIVE = '@horizonte:active_accounts', MODE = '@horizonte:view_mode', CARDS = '@horizonte:include_card_invoices';
const RESERVE = '@horizonte:reserve_future_invoices';
type Mode = 'list' | 'grid';
const key = (year: number, month: number) => `${year}-${month}`;
const move = (year: number, month: number, offset: number) => { const date = new Date(year, month + offset, 1, 12); return { year: date.getFullYear(), month: date.getMonth() }; };
const compact = (value: number) => { const sign = value < 0 ? '-' : '', n = Math.abs(value); if (n >= 1e6) return `${sign}${(n / 1e6).toFixed(n >= 1e7 ? 0 : 1)}M`; if (n >= 1e3) return `${sign}${(n / 1e3).toFixed(n >= 1e4 ? 0 : 1)}K`; return `${sign}${Math.round(n)}`; };

export function HorizonteScreen() {
  const { colors } = useTheme(), insets = useSafeAreaInsets(), router = useRouter();
  const { accounts, transactions, getEffectiveBudget, saveMonthlyBudget } = useStoreContext();
  const { width: winWidth, fontScale } = useWindowDimensions();
  const wide = winWidth / fontScale >= BENTO_WIDE;
  const cols = wide ? 3 : 1; // PC: dias em 3 colunas
  const todayKey = useToday(), today = useMemo(() => financialDate(todayKey), [todayKey]);
  const [year, setYear] = useState(today.getFullYear()), [month, setMonth] = useState(today.getMonth());
  const [ids, setIds] = useState<string[]>([]), [includeCards, setIncludeCards] = useState(true), [loaded, setLoaded] = useState(false);
  const [reserveFuture, setReserveFuture] = useState(true), [reserveSaving, setReserveSaving] = useState(false), [reserveError, setReserveError] = useState('');
  const reserveBusy = useRef(false);
  const [mode, setMode] = useState<Mode>('list'), [configOpen, setConfigOpen] = useState(false), [periodOpen, setPeriodOpen] = useState(false);
  const [selectedDay, setSelectedDay] = useState<HorizonDayProjection | null>(null), [budgetInput, setBudgetInput] = useState(''), [periodInput, setPeriodInput] = useState(''), [error, setError] = useState('');
  const listRef = useRef<FlatList<HorizonDayProjection>>(null);
  const gridRef = useRef<ScrollView>(null);
  const scrollTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const scrollAttempts = useRef(0);
  const targetDayIndex = year === today.getFullYear() && month === today.getMonth() ? today.getDate() - 1 : 0;
  const scrollToCurrentDay = useCallback(() => {
    if (mode === 'list') listRef.current?.scrollToIndex({ index: Math.floor(targetDayIndex / cols), animated: false });
    else gridRef.current?.scrollTo({ y: targetDayIndex * 44, animated: false });
  }, [mode, targetDayIndex, cols]);
  const retryDayScroll = useCallback((info: { averageItemLength: number; index: number }) => {
    if (scrollAttempts.current >= 3) return;
    scrollAttempts.current += 1;
    listRef.current?.scrollToOffset({ offset: info.averageItemLength * info.index, animated: false });
    if (scrollTimer.current) clearTimeout(scrollTimer.current);
    scrollTimer.current = setTimeout(scrollToCurrentDay, 100);
  }, [scrollToCurrentDay]);
  const cashIds = useMemo(() => accounts.filter(a => a.type !== 'cartao_credito').map(a => a.id), [accounts]);
  useEffect(() => { let cancelled = false; void (async () => { try { const [storedIds, storedMode, storedCards, storedReserve] = await Promise.all([AsyncStorage.getItem(ACTIVE), AsyncStorage.getItem(MODE), AsyncStorage.getItem(CARDS), AsyncStorage.getItem(RESERVE)]); if (cancelled) return; const parsed = storedIds ? JSON.parse(storedIds) : cashIds; setIds(Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string' && cashIds.includes(id)) : cashIds); if (storedMode === 'list' || storedMode === 'grid') setMode(storedMode); if (storedCards === 'false') setIncludeCards(false); if (storedReserve === 'false') setReserveFuture(false); } catch { if (!cancelled) setIds(cashIds); } finally { if (!cancelled) setLoaded(true); } })(); return () => { cancelled = true; };
  // A tela só é exibida depois que o armazenamento global está pronto.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => { if (!loaded) return; setIds(previous => { const valid = previous.filter(id => cashIds.includes(id)); if (valid.length !== previous.length) void AsyncStorage.setItem(ACTIVE, JSON.stringify(valid)); return valid; }); }, [cashIds, loaded]);
  useEffect(() => {
    if (!loaded) return;
    scrollAttempts.current = 0;
    scrollTimer.current = setTimeout(scrollToCurrentDay, 80);
    return () => { if (scrollTimer.current) clearTimeout(scrollTimer.current); };
  }, [loaded, month, year, scrollToCurrentDay]);
  useEffect(() => { if (configOpen) { setBudgetInput(getEffectiveBudget(year, month).toFixed(2).replace('.', ',')); setError(''); } }, [configOpen, getEffectiveBudget, month, year]);
  const projection = useMemo(() => buildHorizonProjection({ accounts, transactions, activeAccountIds: ids, year, month, today, getBudget: getEffectiveBudget, includeCardInvoices: includeCards, reserveFutureInvoices: reserveFuture }), [accounts, transactions, ids, year, month, today, getEffectiveBudget, includeCards, reserveFuture]);
  const days = projection[key(year, month)] || [], budget = getEffectiveBudget(year, month), activeBalance = accounts.filter(a => ids.includes(a.id) && a.type !== 'cartao_credito').reduce((sum, a) => sum + a.balance, 0);
  const income = days.reduce((sum, d) => sum + d.income, 0), expense = days.reduce((sum, d) => sum + d.expense, 0), end = days.at(-1)?.balance ?? activeBalance, plan = days.find(d => d.isToday || !d.isPast)?.dailyPlan ?? 0;
  const money = useCallback((value: number) => formatCurrency(value), []);
  const go = useCallback((offset: number) => { const next = move(year, month, offset); setYear(next.year); setMonth(next.month); }, [year, month]);
  const toggleAccount = useCallback((id: string) => setIds(previous => { const next = previous.includes(id) ? previous.filter(value => value !== id) : [...previous, id]; void AsyncStorage.setItem(ACTIVE, JSON.stringify(next)); return next; }), []);
  const toggleCards = useCallback((value: boolean) => { setIncludeCards(value); void AsyncStorage.setItem(CARDS, value ? 'true' : 'false'); }, []);
  const toggleReserve = useCallback(async (value: boolean) => {
    if (reserveBusy.current) return;
    reserveBusy.current = true;
    setReserveSaving(true);
    setReserveError('');
    try {
      const values: [string, string][] = [[RESERVE, String(value)]];
      if (value) values.push([CARDS, 'true']);
      await AsyncStorage.multiSet(values);
      setReserveFuture(value);
      if (value) setIncludeCards(true);
    } catch {
      setReserveError('Não foi possível salvar a opção de faturas. Tente novamente.');
    } finally {
      reserveBusy.current = false;
      setReserveSaving(false);
    }
  }, []);
  const toggleMode = useCallback(() => setMode(previous => { const next: Mode = previous === 'list' ? 'grid' : 'list'; void AsyncStorage.setItem(MODE, next); return next; }), []);
  const saveBudget = useCallback(async () => { try { await saveMonthlyBudget(year, month, parseBudgetMoney(budgetInput)); setConfigOpen(false); } catch (cause) { setError(cause instanceof Error ? cause.message : 'Não foi possível salvar o orçamento.'); } }, [budgetInput, month, saveMonthlyBudget, year]);
  const choosePeriod = useCallback(() => { const match = /^(0[1-9]|1[0-2])\/(\d{4})$/.exec(periodInput.trim()); if (!match) { setError('Informe o mês como MM/AAAA.'); return; } setMonth(Number(match[1]) - 1); setYear(Number(match[2])); setError(''); setPeriodOpen(false); }, [periodInput]);
  if (!loaded) return <View style={[styles.center, { backgroundColor: colors.background }]}><ActivityIndicator size="large" color={colors.primary} /></View>;
  const columns = [0, 1, 2].map(offset => ({ ...move(year, month, offset), offset }));
  const renderDay = ({ item }: { item: HorizonDayProjection }) => { const difference = Math.abs(item.dailyPlan - item.variableExpense), tone = item.isPast && budget > 0 ? item.variableExpense <= item.dailyPlan ? colors.success : colors.destructive : colors.mutedForeground; const dayCard = <TouchableOpacity accessibilityRole="button" accessibilityLabel={`${item.day} de ${MONTHS[month]}, saldo ${money(item.balance)}`} onPress={() => setSelectedDay(item)} style={[styles.day, cols > 1 && styles.dayCard, { backgroundColor: item.isToday ? colors.primary + '10' : colors.card, borderColor: colors.border }]}><View style={styles.dayNo}><Text style={[styles.dayNumber, { color: item.isToday ? colors.primary : colors.foreground }]}>{item.day}</Text><Text style={{ color: colors.mutedForeground, fontSize: 11 }}>{item.weekDay}</Text></View><View style={styles.flows}><Text style={{ color: item.income ? colors.success : colors.mutedForeground }}>↑ {money(item.income)}</Text><Text style={{ color: item.expense ? colors.destructive : colors.mutedForeground }}>↓ {money(item.expense)}</Text>{budget > 0 && <Text style={{ color: tone, fontSize: 11 }}>Meta {money(item.dailyPlan)}{item.isPast ? ` • ${item.variableExpense <= item.dailyPlan ? '+' : '-'}${money(difference)}` : ''}</Text>}</View><View style={[styles.balance, { backgroundColor: item.balance >= 0 ? colors.successLight : colors.dangerLight }]}><Text numberOfLines={1} adjustsFontSizeToFit style={{ color: item.balance >= 0 ? colors.success : colors.destructive, fontWeight: '800', fontSize: 15 }}>{money(item.balance)}</Text></View></TouchableOpacity>; return cols > 1 ? <View style={styles.dayCell}>{dayCard}</View> : dayCard; };
  return <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.background }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
    <View style={[styles.toolbar, { backgroundColor: colors.card, borderColor: colors.border }]}><Button label="Mês anterior" onPress={() => go(-1)}><Ionicons name="chevron-back" size={24} color={colors.foreground} /></Button><TouchableOpacity accessibilityRole="button" accessibilityLabel="Escolher mês da projeção" onPress={() => { setPeriodInput(`${String(month + 1).padStart(2, '0')}/${year}`); setError(''); setPeriodOpen(true); }} style={styles.monthButton}><Text style={[styles.monthTitle, { color: colors.foreground }]}>{MONTHS[month]} {year}</Text><Ionicons name="chevron-down" size={16} color={colors.mutedForeground} /></TouchableOpacity><Button label="Próximo mês" onPress={() => go(1)}><Ionicons name="chevron-forward" size={24} color={colors.foreground} /></Button></View>
    <View style={[styles.actions, { borderColor: colors.border, backgroundColor: colors.card }]}><TouchableOpacity accessibilityRole="button" onPress={() => { setYear(today.getFullYear()); setMonth(today.getMonth()); scrollAttempts.current = 0; if (year === today.getFullYear() && month === today.getMonth()) scrollToCurrentDay(); }} style={styles.textButton}><Text style={{ color: colors.foreground }}>Mês atual</Text></TouchableOpacity><Button label={mode === 'list' ? 'Exibir grade de meses' : 'Exibir lista diária'} onPress={toggleMode}><Ionicons name={mode === 'list' ? 'grid-outline' : 'list-outline'} size={22} color={colors.foreground} /></Button><Button label="Configurar planejamento" onPress={() => setConfigOpen(true)}><Ionicons name="options-outline" size={22} color={colors.foreground} /></Button></View>
    {mode === 'list' && wide ? <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: Math.max(24, insets.bottom + 12) }}><BentoHorizon days={days} month={month} activeBalance={activeBalance} accountCount={ids.length} budget={budget} plan={plan} income={income} expense={expense} end={end} money={money} onSelect={setSelectedDay} colors={colors} /></ScrollView> : mode === 'list' ? <FlatList key={cols} numColumns={cols} ref={listRef} data={days} keyExtractor={item => String(item.day)} renderItem={renderDay} initialNumToRender={Math.max(8, targetDayIndex + 1)} maxToRenderPerBatch={8} windowSize={5} onScrollToIndexFailed={retryDayScroll} contentContainerStyle={{ paddingBottom: Math.max(24, insets.bottom + 12), paddingHorizontal: cols > 1 ? 10 : 0 }} ListHeaderComponent={<><View style={[styles.overview, { backgroundColor: colors.card, borderColor: colors.border }]}><View><Text style={[styles.caption, { color: colors.mutedForeground }]}>Saldo das contas selecionadas ({ids.length})</Text><Text style={[styles.overviewValue, { color: colors.foreground }]}>{money(activeBalance)}</Text></View><View style={{ alignItems: 'flex-end' }}><Text style={[styles.caption, { color: colors.mutedForeground }]}>Meta diária</Text><Text style={[styles.plan, { color: colors.primary }]}>{budget > 0 ? money(plan) : 'Não definida'}</Text></View></View><View style={[styles.summary, { backgroundColor: colors.secondary, borderColor: colors.border }]}><Summary label="Entradas" value={money(income)} color={colors.success} /><Summary label="Saídas" value={money(expense)} color={colors.destructive} /><Summary label="Fim do mês" value={money(end)} color={end >= 0 ? colors.success : colors.destructive} /></View></>} /> : <ScrollView ref={gridRef} contentContainerStyle={[styles.gridContent, { paddingBottom: Math.max(24, insets.bottom + 12) }]}><View style={[styles.grid, { borderColor: colors.border }]}><View style={styles.gridHeader}><View style={styles.gridDay}><Text style={{ color: colors.mutedForeground }}>Dia</Text></View>{columns.map(column => <View key={column.offset} style={styles.gridColumn}><Text style={[styles.gridTitle, { color: colors.foreground }]}>{SHORT[column.month]}/{String(column.year).slice(-2)}</Text></View>)}</View>{Array.from({ length: 31 }, (_, i) => i + 1).map(day => <View key={day} style={[styles.gridRow, { borderColor: colors.border }]}><View style={styles.gridDay}><Text style={{ color: colors.mutedForeground }}>{day}</Text></View>{columns.map(column => { const item = projection[key(column.year, column.month)]?.[day - 1]; if (!item) return <View key={column.offset} style={styles.gridColumn} />; const backgroundColor = item.balance < 0 ? colors.dangerLight : item.balance < 500 ? colors.warningLight : colors.successLight; return <TouchableOpacity key={column.offset} accessibilityRole="button" accessibilityLabel={`${day} ${SHORT[column.month]}, saldo ${money(item.balance)}`} onPress={() => setSelectedDay(item)} style={[styles.gridCell, { backgroundColor }]}><Text numberOfLines={1} adjustsFontSizeToFit style={{ color: item.balance < 0 ? colors.destructive : colors.foreground, fontWeight: '700', fontSize: 12 }}>{compact(item.balance)}</Text></TouchableOpacity>; })}</View>)}</View></ScrollView>}
    <Modal visible={configOpen} transparent animationType="slide" onRequestClose={() => setConfigOpen(false)}><View style={styles.overlay}><Pressable style={StyleSheet.absoluteFill} onPress={() => setConfigOpen(false)} /><KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.modalPosition}><View style={[styles.modal, { backgroundColor: colors.card, borderColor: colors.border }]}><ModalTitle title="Planejamento" close={() => setConfigOpen(false)} colors={colors} /><ScrollView keyboardShouldPersistTaps="handled"><Text style={[styles.label, { color: colors.foreground }]}>Orçamento mensal</Text><Text style={[styles.caption, { color: colors.mutedForeground }]}>Use 1.234,56. Zero desativa a meta diária.</Text><TextInput accessibilityLabel="Orçamento mensal" value={budgetInput} onChangeText={setBudgetInput} keyboardType="decimal-pad" placeholder="0,00" placeholderTextColor={colors.mutedForeground} style={[styles.input, { color: colors.foreground, borderColor: colors.border, backgroundColor: colors.background }]} />{error && <Text style={[styles.error, { color: colors.destructive }]}>{error}</Text>}<View style={styles.switchRow}><View style={{ flex: 1 }}><Text style={[styles.label, { color: colors.foreground, marginTop: 0 }]}>Incluir faturas de cartões</Text><Text style={[styles.caption, { color: colors.mutedForeground }]}>Inclui o saldo pendente dos cartões. Use Faturas no dia 1 abaixo para antecipar a reserva dos próximos meses.</Text></View><Switch accessibilityLabel="Incluir faturas de cartões" value={includeCards} onValueChange={toggleCards} /></View>    <View style={[styles.switchRow, { backgroundColor: colors.card, borderColor: colors.border }]}>
      <View style={{ flex: 1 }}>
        <Text style={[styles.label, { color: colors.foreground, marginTop: 0 }]}>Faturas no dia 1</Text>
        <Text style={[styles.caption, { color: colors.mutedForeground }]}>Reserva o valor pendente das faturas dos próximos meses no primeiro dia.</Text>
        {!!reserveError && <Text accessibilityRole="alert" style={[styles.error, { color: colors.destructive }]}>{reserveError}</Text>}
      </View>
      <Switch accessibilityLabel="Reservar faturas no primeiro dia dos próximos meses" accessibilityState={{ busy: reserveSaving }} disabled={reserveSaving} value={includeCards && reserveFuture} onValueChange={value => void toggleReserve(value)} trackColor={{ false: colors.border, true: colors.primary }} />
    </View>
<Text style={[styles.label, { color: colors.foreground }]}>Contas no planejamento</Text><Text style={[styles.caption, { color: colors.mutedForeground }]}>Somente movimentos dessas contas entram no saldo projetado.</Text>{accounts.filter(account => account.type !== 'cartao_credito').map(account => { const selected = ids.includes(account.id); return <TouchableOpacity key={account.id} accessibilityRole="checkbox" accessibilityState={{ checked: selected }} onPress={() => toggleAccount(account.id)} style={[styles.account, { borderColor: selected ? colors.primary : colors.border, backgroundColor: selected ? colors.primary + '12' : colors.background }]}><Text style={{ color: colors.foreground, fontWeight: '600' }}>{account.name}</Text><Ionicons name={selected ? 'checkmark-circle' : 'ellipse-outline'} size={24} color={selected ? colors.primary : colors.mutedForeground} /></TouchableOpacity>; })}</ScrollView><TouchableOpacity accessibilityRole="button" onPress={() => void saveBudget()} style={[styles.primary, { backgroundColor: colors.primary }]}><Text style={{ color: colors.primaryForeground, fontWeight: '700' }}>Salvar planejamento</Text></TouchableOpacity></View></KeyboardAvoidingView></View></Modal>
    <Modal visible={periodOpen} transparent animationType="fade" onRequestClose={() => setPeriodOpen(false)}><View style={styles.overlay}><Pressable style={StyleSheet.absoluteFill} onPress={() => setPeriodOpen(false)} /><View style={[styles.smallModal, { backgroundColor: colors.card, borderColor: colors.border }]}><Text style={[styles.modalTitle, { color: colors.foreground }]}>Escolher mês</Text><Text style={[styles.caption, { color: colors.mutedForeground }]}>Informe MM/AAAA.</Text><TextInput accessibilityLabel="Mês da projeção" value={periodInput} onChangeText={setPeriodInput} placeholder="MM/AAAA" placeholderTextColor={colors.mutedForeground} keyboardType="numbers-and-punctuation" style={[styles.input, { color: colors.foreground, borderColor: colors.border, backgroundColor: colors.background }]} />{error && <Text style={[styles.error, { color: colors.destructive }]}>{error}</Text>}<View style={styles.modalActions}><TouchableOpacity accessibilityRole="button" onPress={() => setPeriodOpen(false)} style={styles.textButton}><Text style={{ color: colors.foreground }}>Cancelar</Text></TouchableOpacity><TouchableOpacity accessibilityRole="button" onPress={choosePeriod} style={[styles.primary, { backgroundColor: colors.primary, flex: 1, marginTop: 0 }]}><Text style={{ color: colors.primaryForeground, fontWeight: '700' }}>Consultar</Text></TouchableOpacity></View></View></View></Modal>
    <Modal visible={!!selectedDay} transparent animationType="slide" onRequestClose={() => setSelectedDay(null)}><View style={styles.overlayBottom}><View style={[styles.details, { backgroundColor: colors.card, borderColor: colors.border, paddingBottom: Math.max(20, insets.bottom + 12) }]}><ModalTitle title="Detalhes do dia" subtitle={selectedDay ? formatDateShort(selectedDay.fullDate) : ''} close={() => setSelectedDay(null)} colors={colors} /><FlatList data={selectedDay?.transactions || []} keyExtractor={item => item.id} ListEmptyComponent={<Text style={[styles.empty, { color: colors.mutedForeground }]}>Nenhuma movimentação neste dia.</Text>} renderItem={({ item }) => <TouchableOpacity disabled={!!item.isVirtual} onPress={() => { setSelectedDay(null); router.push(`/transaction/${item.id}` as never); }} style={[styles.transaction, { borderColor: colors.border }]}><View style={{ flex: 1 }}><Text numberOfLines={1} style={{ color: colors.foreground, fontWeight: '600' }}>{item.description}</Text>{item.isVirtual && <Text style={{ color: colors.mutedForeground, fontSize: 12 }}>Fatura incluída na projeção</Text>}</View><Text style={{ color: item.type === 'receita' ? colors.success : colors.destructive, fontWeight: '700' }}>{item.type === 'receita' ? '+' : '-'}{money(item.amount)}</Text></TouchableOpacity>} /></View></View></Modal>
  </KeyboardAvoidingView>;
}
type Colors = ReturnType<typeof useTheme>['colors'];
const CHART_H = 200;
function BentoHorizon({ days, month, activeBalance, accountCount, budget, plan, income, expense, end, money, onSelect, colors }: { days: HorizonDayProjection[]; month: number; activeBalance: number; accountCount: number; budget: number; plan: number; income: number; expense: number; end: number; money: (v: number) => string; onSelect: (d: HorizonDayProjection) => void; colors: Colors }) {
  const points = days.map(d => d.balance);
  const todayIdx = days.findIndex(d => d.isToday);
  const solidUntil = todayIdx >= 0 ? todayIdx : days.length && days[0].isPast ? days.length - 1 : 0;
  const lowest = days.reduce<HorizonDayProjection | null>((m, d) => (!m || d.balance < m.balance ? d : m), null);
  const negative = !!lowest && lowest.balance < 0;
  const future = days.filter(d => d.isToday || !d.isPast);
  const nextIncome = future.find(d => d.income > 0);
  const incomeTx = nextIncome?.transactions.filter(t => t.type === 'receita')[0];
  let bigExpense: { day: HorizonDayProjection; description: string; amount: number } | null = null;
  future.forEach(d => d.transactions.forEach(t => { if (t.type === 'despesa' && (!bigExpense || t.amount > bigExpense.amount)) bigExpense = { day: d, description: t.description, amount: t.amount }; }));
  const cardsTotal = days.reduce((sum, d) => sum + d.transactions.filter(t => t.isVirtual && t.type === 'despesa').reduce((a, t) => a + t.amount, 0), 0);
  const min = points.length ? Math.min(...points) : 0, max = points.length ? Math.max(...points) : 0, span = max - min || 1;
  const markerY = (v: number) => 6 + (1 - (v - min) / span) * (CHART_H - 12);
  const eventDays = days.map((d, i) => ({ d, i })).filter(({ d }) => d.transactions.length > 0);
  const timeline: ({ kind: 'day'; day: HorizonDayProjection } | { kind: 'gap'; count: number; key: string })[] = [];
  let gap = 0;
  days.forEach(d => { if (d.transactions.length) { if (gap) timeline.push({ kind: 'gap', count: gap, key: `gap-${d.day}` }); gap = 0; timeline.push({ kind: 'day', day: d }); } else gap += 1; });
  if (gap) timeline.push({ kind: 'gap', count: gap, key: 'gap-end' });
  const heroColor = negative ? tone.expense : tone.teal;
  return <Grid>
    <View style={{ flex: 2, minWidth: 560, gap: 14 }}>
      <Tile tint={heroColor} style={{ gap: 6 }}>
        <TileTitle right={<Pill color={negative ? tone.expense : tone.income}>{negative ? 'Atenção: saldo negativo previsto' : 'Sem saldo negativo previsto'}</Pill>}>Saldo projetado no fim do mês</TileTitle>
        <Text style={{ color: end >= 0 ? colors.foreground : tone.expense, fontSize: 40, fontWeight: '800' }}>{money(end)}</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 24 }}>
          <View><Text style={[styles.caption, { color: colors.mutedForeground }]}>Menor saldo previsto</Text><Text style={{ color: negative ? tone.expense : colors.foreground, fontWeight: '700', fontSize: 16 }}>{lowest ? `${money(lowest.balance)} · dia ${lowest.day}` : '—'}</Text></View>
          <View><Text style={[styles.caption, { color: colors.mutedForeground }]}>Saldo atual ({accountCount} {accountCount === 1 ? 'conta' : 'contas'})</Text><Text style={{ color: colors.foreground, fontWeight: '700', fontSize: 16 }}>{money(activeBalance)}</Text></View>
          <View><Text style={[styles.caption, { color: colors.mutedForeground }]}>Meta diária</Text><Text style={{ color: tone.warn, fontWeight: '700', fontSize: 16 }}>{budget > 0 ? money(plan) : 'Não definida'}</Text></View>
          <View><Text style={[styles.caption, { color: colors.mutedForeground }]}>Entradas / Saídas</Text><Text style={{ fontWeight: '700', fontSize: 16 }}><Text style={{ color: tone.income }}>{money(income)}</Text><Text style={{ color: colors.mutedForeground }}> / </Text><Text style={{ color: tone.expense }}>{money(expense)}</Text></Text></View>
        </View>
        <View style={{ height: CHART_H, marginTop: 10 }}>
          <AreaLine points={points} solidUntil={solidUntil} color={heroColor} height={CHART_H} />
          {points.length > 1 && eventDays.map(({ d, i }) => { const hasIn = d.income > 0, hasOut = d.expense > 0; return <View key={d.day} pointerEvents="none" style={{ position: 'absolute', left: `${(i / (points.length - 1)) * 100}%`, top: markerY(d.balance) - 4, width: 8, height: 8, marginLeft: -4, borderRadius: 4, backgroundColor: hasIn && !hasOut ? tone.income : hasOut && !hasIn ? tone.expense : tone.warn, borderWidth: 1, borderColor: colors.card }} />; })}
        </View>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}><Text style={[styles.caption, { color: colors.mutedForeground }]}>1 {SHORT[month]}</Text><Text style={[styles.caption, { color: colors.mutedForeground }]}>{days.length} {SHORT[month]}</Text></View>
      </Tile>
      <Grid>
        <Tile style={{ flex: 1, minWidth: 180 }}><Text style={[styles.caption, { color: colors.mutedForeground }]}>Próxima entrada</Text><Text style={{ color: tone.income, fontSize: 22, fontWeight: '800' }}>{nextIncome ? money(nextIncome.income) : '—'}</Text><Text numberOfLines={1} style={{ color: colors.foreground }}>{nextIncome ? `${incomeTx?.description ?? 'Receita'} · dia ${nextIncome.day}` : 'Nenhuma prevista'}</Text></Tile>
        <Tile style={{ flex: 1, minWidth: 180 }}><Text style={[styles.caption, { color: colors.mutedForeground }]}>Maior saída à frente</Text><Text style={{ color: tone.expense, fontSize: 22, fontWeight: '800' }}>{bigExpense ? money((bigExpense as { amount: number }).amount) : '—'}</Text><Text numberOfLines={1} style={{ color: colors.foreground }}>{bigExpense ? `${(bigExpense as { description: string }).description} · dia ${(bigExpense as { day: HorizonDayProjection }).day.day}` : 'Nenhuma prevista'}</Text></Tile>
        <Tile style={{ flex: 1, minWidth: 180 }}><Text style={[styles.caption, { color: colors.mutedForeground }]}>A pagar nos cartões</Text><Text style={{ color: tone.violet, fontSize: 22, fontWeight: '800' }}>{money(cardsTotal)}</Text><Text style={{ color: colors.foreground }}>faturas no mês</Text></Tile>
      </Grid>
    </View>
    <Tile style={{ flex: 1, minWidth: 340, gap: 10 }}>
      <TileTitle right={<Text style={[styles.caption, { color: colors.mutedForeground }]}>{eventDays.length} {eventDays.length === 1 ? 'dia' : 'dias'} com movimento</Text>}>Agenda</TileTitle>
      {timeline.length === 0 && <Text style={[styles.empty, { color: colors.mutedForeground }]}>Nenhuma movimentação neste mês.</Text>}
      {timeline.map(item => item.kind === 'gap'
        ? <View key={item.key} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingLeft: 4 }}><View style={{ width: 2, height: 18, backgroundColor: colors.border, marginLeft: 22 }} /><Text style={[styles.caption, { color: colors.mutedForeground }]}>{item.count} {item.count === 1 ? 'dia sem movimento' : 'dias sem movimento'}</Text></View>
        : <TouchableOpacity key={item.day.day} accessibilityRole="button" accessibilityLabel={`${item.day.day} de ${MONTHS[month]}, saldo ${money(item.day.balance)}`} onPress={() => onSelect(item.day)} style={{ flexDirection: 'row', gap: 12, padding: 12, borderRadius: 16, borderWidth: 1, borderColor: item.day.isToday ? colors.primary : colors.border, backgroundColor: item.day.isToday ? colors.primary + '14' : 'transparent' }}>
            <View style={{ width: 44, alignItems: 'center' }}><Text style={{ color: item.day.isToday ? colors.primary : colors.foreground, fontSize: 20, fontWeight: '800' }}>{item.day.day}</Text><Text style={{ color: colors.mutedForeground, fontSize: 11 }}>{item.day.weekDay}</Text></View>
            <View style={{ flex: 1, gap: 6 }}>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                {item.day.transactions.slice(0, 4).map(t => <View key={t.id} style={{ maxWidth: '100%', backgroundColor: (t.type === 'receita' ? tone.income : tone.expense) + '26', borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 }}><Text numberOfLines={1} style={{ color: t.type === 'receita' ? tone.income : tone.expense, fontSize: 12, fontWeight: '700' }}>{t.type === 'receita' ? '+' : '-'}{money(t.amount)} · {t.description}</Text></View>)}
                {item.day.transactions.length > 4 && <View style={{ borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4, backgroundColor: colors.border }}><Text style={{ color: colors.mutedForeground, fontSize: 12 }}>+{item.day.transactions.length - 4}</Text></View>}
              </View>
              <Text style={{ color: item.day.balance >= 0 ? colors.mutedForeground : tone.expense, fontSize: 12 }}>Saldo {money(item.day.balance)}</Text>
            </View>
          </TouchableOpacity>)}
    </Tile>
  </Grid>;
}
function Button({ label, onPress, children }: { label: string; onPress: () => void; children: React.ReactNode }) { return <TouchableOpacity accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={styles.iconButton}>{children}</TouchableOpacity>; }
function Summary({ label, value, color }: { label: string; value: string; color: string }) { return <View style={styles.summaryItem}><Text style={styles.summaryLabel}>{label}</Text><Text numberOfLines={1} adjustsFontSizeToFit style={[styles.summaryValue, { color }]}>{value}</Text></View>; }
function ModalTitle({ title, subtitle, close, colors }: { title: string; subtitle?: string; close: () => void; colors: ReturnType<typeof useTheme>['colors'] }) { return <View style={styles.modalHeader}><View><Text style={[styles.modalTitle, { color: colors.foreground }]}>{title}</Text>{subtitle && <Text style={[styles.caption, { color: colors.mutedForeground }]}>{subtitle}</Text>}</View><Button label="Fechar" onPress={close}><Ionicons name="close" size={22} color={colors.foreground} /></Button></View>; }
const styles = StyleSheet.create({
  center:{flex:1,alignItems:'center',justifyContent:'center'}, toolbar:{minHeight:52,flexDirection:'row',alignItems:'center',borderBottomWidth:StyleSheet.hairlineWidth,paddingHorizontal:8}, actions:{minHeight:52,flexDirection:'row',justifyContent:'flex-end',alignItems:'center',gap:4,paddingHorizontal:12,borderBottomWidth:StyleSheet.hairlineWidth}, iconButton:{width:48,height:48,alignItems:'center',justifyContent:'center',borderRadius:24}, textButton:{minHeight:44,paddingHorizontal:12,alignItems:'center',justifyContent:'center',borderRadius:10}, monthButton:{minHeight:48,flex:1,flexDirection:'row',justifyContent:'center',alignItems:'center',gap:6}, monthTitle:{fontSize:17,fontWeight:'700'}, overview:{margin:16,padding:16,borderWidth:1,borderRadius:16,flexDirection:'row',justifyContent:'space-between',gap:12}, caption:{fontSize:12,lineHeight:17}, overviewValue:{fontSize:24,fontWeight:'800',marginTop:3}, plan:{fontSize:16,fontWeight:'700',marginTop:5}, summary:{flexDirection:'row',borderTopWidth:StyleSheet.hairlineWidth,borderBottomWidth:StyleSheet.hairlineWidth,paddingVertical:10}, summaryItem:{flex:1,alignItems:'center',paddingHorizontal:5}, summaryLabel:{fontSize:10,textTransform:'uppercase',color:'#737373',textAlign:'center'}, summaryValue:{fontSize:13,fontWeight:'700',marginTop:3,textAlign:'center'}, notice:{marginHorizontal:16,marginTop:12,padding:12,borderRadius:10,fontSize:13}, day:{minHeight:90,flexDirection:'row',borderBottomWidth:StyleSheet.hairlineWidth}, dayCard:{borderWidth:1,borderRadius:14,overflow:'hidden'}, dayCell:{width:'33.333%',padding:6}, dayNo:{width:54,alignItems:'center',justifyContent:'center'}, dayNumber:{fontSize:18,fontWeight:'800'}, flows:{flex:1,justifyContent:'center',gap:3,paddingVertical:10,paddingHorizontal:8}, balance:{width:124,justifyContent:'center',alignItems:'flex-end',paddingHorizontal:10,marginVertical:12,marginRight:12,borderRadius:12}, gridContent:{padding:12}, grid:{borderWidth:1,borderRadius:12,overflow:'hidden'}, gridHeader:{minHeight:42,flexDirection:'row',alignItems:'center'}, gridRow:{height:44,flexDirection:'row',borderTopWidth:StyleSheet.hairlineWidth}, gridDay:{width:32,alignItems:'center',justifyContent:'center'}, gridColumn:{flex:1,minWidth:0,alignItems:'center',justifyContent:'center'}, gridTitle:{fontSize:12,fontWeight:'700'}, gridCell:{flex:1,alignSelf:'stretch',margin:3,borderRadius:6,alignItems:'center',justifyContent:'center',paddingHorizontal:2}, overlay:{flex:1,justifyContent:'center',padding:16,backgroundColor:'rgba(0,0,0,0.55)'}, modalPosition:{width:'100%',alignItems:'center'}, modal:{width:'100%',maxWidth:560,maxHeight:'90%',borderWidth:1,borderRadius:20,padding:16}, smallModal:{width:'100%',maxWidth:420,alignSelf:'center',borderWidth:1,borderRadius:20,padding:20}, modalHeader:{minHeight:48,flexDirection:'row',alignItems:'center',justifyContent:'space-between',marginBottom:8}, modalTitle:{fontSize:19,fontWeight:'800'}, label:{fontSize:14,fontWeight:'700',marginTop:14,marginBottom:5}, input:{minHeight:48,borderWidth:1,borderRadius:10,paddingHorizontal:12,fontSize:16,marginTop:8}, error:{fontSize:13,marginTop:8}, switchRow:{flexDirection:'row',gap:12,alignItems:'center',marginTop:18}, account:{minHeight:52,borderWidth:1,borderRadius:12,marginTop:8,paddingHorizontal:14,flexDirection:'row',justifyContent:'space-between',alignItems:'center'}, primary:{minHeight:48,borderRadius:12,alignItems:'center',justifyContent:'center',paddingHorizontal:16,marginTop:16}, modalActions:{flexDirection:'row',alignItems:'center',justifyContent:'flex-end',gap:8,marginTop:10}, overlayBottom:{flex:1,justifyContent:'flex-end',backgroundColor:'rgba(0,0,0,0.55)'}, details:{maxHeight:'82%',borderTopLeftRadius:24,borderTopRightRadius:24,borderWidth:1,padding:16}, empty:{textAlign:'center',paddingVertical:36}, transaction:{minHeight:60,flexDirection:'row',alignItems:'center',gap:12,borderBottomWidth:StyleSheet.hairlineWidth,paddingVertical:10},
});
