import React, { useMemo, useState } from 'react';
import { View, Text, ScrollView, StyleSheet, TouchableOpacity, Modal } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@/hooks/useTheme';
import { formatCurrency } from '@/lib/utils';
import { financialDate } from '@/lib/financialDate';
import { buildTotalsData, TotalsChartFilter, TotalsPeriod } from '@/lib/totals';
import { useToday } from '@/hooks/useToday';
import { useStoreContext } from '@/context/StoreContext';
import { CategoryDonutChart } from '../CategoryDonutChart';
import { CategoryTransactionsModal } from '../CategoryTransactionsModal';
import { PeriodBarChart } from '../PeriodBarChart';
import Svg, { Circle, G } from 'react-native-svg';
import { Transaction } from '@/constants/types';
import { Bar, Grid, Pill, Ring, Spark, Tile, TileTitle, tone, useBentoWide } from '../bento';

const MONTH_NAMES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
const money = formatCurrency;

export function TotaisScreen() {
  const { colors } = useTheme();
  const { transactions, showPending, setShowPending, totaisLayout, tags } = useStoreContext();
  const todayKey = useToday();
  const today = useMemo(() => financialDate(todayKey), [todayKey]);
  const [period, setPeriod] = useState<TotalsPeriod>('mes');
  const [selectedChart, setSelectedChart] = useState<TotalsChartFilter>('total');
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerYear, setPickerYear] = useState(() => financialDate(todayKey).getFullYear());
  const [refDate, setRefDate] = useState(() => financialDate(todayKey));

  const movePeriod = (offset: number) => setRefDate(value => {
    const next = new Date(value.getFullYear(), value.getMonth(), 1, 12);
    if (period === 'semana') next.setDate(value.getDate() + offset * 7);
    else if (period === 'mes') next.setMonth(next.getMonth() + offset);
    else next.setFullYear(next.getFullYear() + offset);
    return next;
  });
  const setCurrentPeriod = () => setRefDate(financialDate(todayKey));
  const openPicker = () => { setPickerYear(refDate.getFullYear()); setPickerOpen(true); };
  const label = useMemo(() => {
    if (period === 'ano') return String(refDate.getFullYear());
    if (period === 'mes') return `${MONTH_NAMES[refDate.getMonth()]} ${refDate.getFullYear()}`;
    const start = new Date(refDate.getFullYear(), refDate.getMonth(), refDate.getDate(), 12);
    start.setDate(start.getDate() - start.getDay());
    const end = new Date(start); end.setDate(end.getDate() + 6);
    return `${start.getDate()} ${MONTH_NAMES[start.getMonth()].slice(0, 3)} - ${end.getDate()} ${MONTH_NAMES[end.getMonth()].slice(0, 3)}`;
  }, [period, refDate]);
  const totals = useMemo(() => buildTotalsData({ transactions, period, refDate, today, includePending: showPending }), [transactions, period, refDate, today, showPending]);
  const prevTotals = useMemo(() => {
    const prev = new Date(refDate.getFullYear(), refDate.getMonth(), 1, 12);
    if (period === 'semana') prev.setDate(refDate.getDate() - 7);
    else if (period === 'mes') prev.setMonth(prev.getMonth() - 1);
    else prev.setFullYear(prev.getFullYear() - 1);
    return buildTotalsData({ transactions, period, refDate: prev, today, includePending: showPending });
  }, [transactions, period, refDate, today, showPending]);
  const chartTransactions = selectedChart === 'debito' ? totals.debit : selectedChart === 'credito' ? totals.credit : totals.transactions;
  const status = showPending ? 'Inclui lançamentos previstos' : 'Somente lançamentos realizados até hoje';

  return <ScrollView style={{ flex: 1, backgroundColor: colors.background }} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
    <View style={styles.topRow}>
      <View style={[styles.segmented, { backgroundColor: colors.secondary }]}>
        {(['semana', 'mes', 'ano'] as TotalsPeriod[]).map(value => <TouchableOpacity key={value} accessibilityRole="button" accessibilityState={{ selected: period === value }} accessibilityLabel={`Exibir ${value}`} style={[styles.segBtn, period === value && { backgroundColor: colors.card }]} onPress={() => { setPeriod(value); setCurrentPeriod(); }}><Text style={[styles.segText, { color: period === value ? colors.foreground : colors.mutedForeground }]}>{value === 'mes' ? 'Mês' : value[0].toUpperCase() + value.slice(1)}</Text></TouchableOpacity>)}
      </View>
    </View>
    <View style={[styles.periodNav, { borderColor: colors.border, backgroundColor: colors.card }]}>
      <TouchableOpacity accessibilityRole="button" accessibilityLabel="Período anterior" onPress={() => movePeriod(-1)} style={styles.navBtn}><Ionicons name="chevron-back" size={22} color={colors.foreground} /></TouchableOpacity>
      <TouchableOpacity accessibilityRole="button" accessibilityLabel="Escolher período" onPress={period === 'semana' ? setCurrentPeriod : openPicker} style={styles.periodTitleButton}><Text numberOfLines={1} adjustsFontSizeToFit style={[styles.periodTitle, { color: colors.foreground }]}>{label}</Text><Text style={[styles.currentHint, { color: colors.mutedForeground }]}>{period === 'semana' ? 'Toque para voltar ao atual' : 'Toque para escolher'}</Text></TouchableOpacity>
      <TouchableOpacity accessibilityRole="button" accessibilityLabel="Próximo período" onPress={() => movePeriod(1)} style={styles.navBtn}><Ionicons name="chevron-forward" size={22} color={colors.foreground} /></TouchableOpacity>
    </View>
    <TouchableOpacity accessibilityRole="switch" accessibilityState={{ checked: showPending }} accessibilityLabel="Incluir lançamentos previstos" onPress={() => setShowPending(!showPending)} style={[styles.pendingControl, { backgroundColor: colors.secondary, borderColor: colors.border }]}><Ionicons name={showPending ? 'calendar-outline' : 'checkmark-circle-outline'} size={18} color={colors.primary} /><Text style={[styles.pendingText, { color: colors.foreground }]}>{status}</Text></TouchableOpacity>
    <Grid>{totaisLayout.filter(section => section.visible).map(section => {
      if (section.id === 'stats') return <WideStats key="stats" totals={totals} prev={prevTotals} period={period} refDate={refDate} />;
      if (section.id === 'category') return <WideCategory key="category" transactions={chartTransactions} tags={tags} selectedChart={selectedChart} setSelectedChart={setSelectedChart} onCategoryPress={setSelectedCategory} />;
      if (section.id === 'period') return <WidePeriod key="period" transactions={totals.transactions} period={period} refDate={refDate} />;
      return null;
    })}</Grid>
    {selectedCategory && <CategoryTransactionsModal category={selectedCategory} transactions={chartTransactions} onClose={() => setSelectedCategory(null)} />}
    <Modal visible={pickerOpen} transparent animationType="fade" onRequestClose={() => setPickerOpen(false)}><View style={styles.pickerOverlay}><View style={[styles.picker, { backgroundColor: colors.card, borderColor: colors.border }]}><View style={styles.pickerHeader}><TouchableOpacity accessibilityRole="button" accessibilityLabel="Ano anterior" style={styles.navBtn} onPress={() => setPickerYear(year => year - 1)}><Ionicons name="chevron-back" size={22} color={colors.foreground} /></TouchableOpacity><Text numberOfLines={2} style={[styles.pickerTitle, { color: colors.foreground }]}>{period === 'mes' ? `Escolher mês de ${pickerYear}` : 'Escolher ano'}</Text><TouchableOpacity accessibilityRole="button" accessibilityLabel="Ano seguinte" style={styles.navBtn} onPress={() => setPickerYear(year => year + 1)}><Ionicons name="chevron-forward" size={22} color={colors.foreground} /></TouchableOpacity></View><View style={styles.pickerGrid}>{period === 'mes' ? MONTH_NAMES.map((month, index) => <TouchableOpacity key={month} accessibilityRole="button" accessibilityState={{ selected: refDate.getFullYear() === pickerYear && refDate.getMonth() === index }} style={[styles.pickerCell, refDate.getFullYear() === pickerYear && refDate.getMonth() === index && { backgroundColor: colors.primary }]} onPress={() => { setRefDate(new Date(pickerYear, index, 1, 12)); setPickerOpen(false); }}><Text style={{ color: refDate.getFullYear() === pickerYear && refDate.getMonth() === index ? '#FFF' : colors.foreground, fontWeight: '700' }}>{month.slice(0, 3)}</Text></TouchableOpacity>) : Array.from({ length: 12 }, (_, index) => pickerYear - 5 + index).map(year => <TouchableOpacity key={year} accessibilityRole="button" accessibilityState={{ selected: refDate.getFullYear() === year }} style={[styles.pickerCell, refDate.getFullYear() === year && { backgroundColor: colors.primary }]} onPress={() => { setRefDate(new Date(year, 0, 1, 12)); setPickerOpen(false); }}><Text style={{ color: refDate.getFullYear() === year ? '#FFF' : colors.foreground, fontWeight: '700' }}>{year}</Text></TouchableOpacity>)}</View><TouchableOpacity accessibilityRole="button" style={styles.closePicker} onPress={() => setPickerOpen(false)}><Text style={{ color: colors.primary, fontWeight: '800' }}>Fechar</Text></TouchableOpacity></View></View></Modal>
  </ScrollView>;
}

type SetChart = (value: TotalsChartFilter) => void;
const cardFlex = (basis: number, grow = 1) => ({ flexGrow: grow, flexShrink: 1, flexBasis: basis, minWidth: 0, maxWidth: '100%' as const });
const compactMoney = (n: number) => n >= 1_000_000 ? `${(n / 1_000_000).toFixed(1).replace('.', ',')} mi` : n >= 1000 ? `${(n / 1000).toFixed(1).replace('.0', '').replace('.', ',')} mil` : String(Math.round(n));

function periodBuckets(transactions: Transaction[], period: TotalsPeriod, refDate: Date) {
  const labels = period === 'ano' ? ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez']
    : period === 'semana' ? ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb']
    : Array.from({ length: new Date(refDate.getFullYear(), refDate.getMonth() + 1, 0).getDate() > 28 ? 5 : 4 }, (_, i) => `S${i + 1}`);
  const buckets = labels.map(label => ({ label, income: 0, expense: 0, txs: [] as Transaction[] }));
  transactions.forEach(tx => {
    const date = financialDate(tx.date);
    const index = period === 'ano' ? date.getMonth() : period === 'semana' ? date.getDay() : Math.min(buckets.length - 1, Math.floor((date.getDate() - 1) / 7));
    if (tx.type === 'receita') { buckets[index].income += tx.amount; buckets[index].txs.push(tx); }
    else if (tx.type === 'despesa') { buckets[index].expense += tx.amount; buckets[index].txs.push(tx); }
  });
  return buckets;
}

function delta(current: number, previous: number) {
  if (previous <= 0) return null;
  return ((current - previous) / previous) * 100;
}

function WideStats({ totals, prev, period, refDate }: { totals: ReturnType<typeof buildTotalsData>; prev: ReturnType<typeof buildTotalsData>; period: TotalsPeriod; refDate: Date }) {
  const { colors } = useTheme();
  const buckets = useMemo(() => periodBuckets(totals.transactions, period, refDate), [totals.transactions, period, refDate]);
  const positive = totals.performance >= 0;
  const perfColor = positive ? tone.income : tone.expense;
  const expenseDelta = delta(totals.expense, prev.expense);
  const incomeDelta = delta(totals.income, prev.income);
  const ratio = totals.income > 0 ? totals.expense / totals.income : totals.expense > 0 ? 1 : 0;
  const unit = period === 'semana' ? 'a semana anterior' : period === 'mes' ? 'ao mês anterior' : 'ao ano anterior';
  const deltaText = (value: number | null) => value === null ? 'Sem período anterior para comparar' : `${value >= 0 ? '▲' : '▼'} ${Math.abs(value).toFixed(0)}% em relação ${unit}`;
  return <>
    <Tile tint={tone.warn} testID="totais-hero" style={[cardFlex(420, 2), { gap: 10 }]}>
      <Text style={[styles.kicker, { color: colors.mutedForeground }]}>Cálculos do período</Text>
      <Text style={[styles.heroLabel, { color: colors.foreground }]}>Performance</Text>
      <Text numberOfLines={1} adjustsFontSizeToFit style={[styles.heroValue, { color: perfColor }]}>{money(totals.performance)}</Text>
      <Pill color={perfColor}>{positive ? 'Sobrou dinheiro' : 'Faltou dinheiro'}</Pill>
      <View style={{ marginTop: 6, gap: 6 }}>
        <Text style={[styles.statStatus, { color: colors.mutedForeground }]}>Gasto = {(ratio * 100).toFixed(0)}% da renda</Text>
        <Bar value={ratio} color={ratio > 1 ? tone.expense : tone.warn} height={10} />
      </View>
    </Tile>
    <Tile style={cardFlex(220)}>
      <Text style={[styles.kicker, { color: colors.mutedForeground }]}>Receitas</Text>
      <Text numberOfLines={1} adjustsFontSizeToFit style={[styles.bigValue, { color: tone.income }]}>{money(totals.income)}</Text>
      <Text style={[styles.statStatus, { color: colors.mutedForeground }]}>{deltaText(incomeDelta)}</Text>
      <View style={{ marginTop: 'auto' }}><Spark points={buckets.map(b => b.income)} color={tone.income} height={44} /></View>
    </Tile>
    <Tile style={cardFlex(220)}>
      <Text style={[styles.kicker, { color: colors.mutedForeground }]}>Despesas (custo de vida)</Text>
      <Text numberOfLines={1} adjustsFontSizeToFit style={[styles.bigValue, { color: tone.expense }]}>{money(totals.expense)}</Text>
      <Text style={[styles.statStatus, { color: colors.mutedForeground }]}>{deltaText(expenseDelta)} · {totals.expense > totals.income ? 'Acima da renda' : 'Dentro da renda'}</Text>
      <View style={{ marginTop: 'auto' }}><Spark points={buckets.map(b => b.expense)} color={tone.expense} height={44} /></View>
    </Tile>
    <Tile style={[cardFlex(220), { alignItems: 'center', justifyContent: 'center' }]}>
      <Text style={[styles.kicker, { color: colors.mutedForeground, alignSelf: 'flex-start' }]}>Economizado</Text>
      <Ring value={totals.savingsPercent / 100} size={110} stroke={11} color={tone.teal} label={`${totals.savingsPercent.toFixed(0)}%`} sub={totals.savingsPercent > 0 ? 'Guardado' : 'Nada guardado'} />
      <Text style={[styles.statStatus, { color: colors.mutedForeground }]}>Diário médio: {money(totals.dailyAverage)}</Text>
    </Tile>
  </>;
}

function WideCategory({ transactions, tags, selectedChart, setSelectedChart, onCategoryPress }: { transactions: Transaction[]; tags: { label: string; color?: string }[]; selectedChart: TotalsChartFilter; setSelectedChart: SetChart; onCategoryPress: (name: string) => void }) {
  const { colors } = useTheme();
  const data = useMemo(() => {
    const expenses = transactions.filter(t => t.type === 'despesa');
    const total = expenses.reduce((sum, t) => sum + t.amount, 0);
    const map = new Map<string, number>();
    expenses.forEach(t => { const name = (t as any).tag || 'Outros'; map.set(name, (map.get(name) || 0) + t.amount); });
    const items = Array.from(map.entries()).map(([name, value]) => ({ name, value, percent: total > 0 ? (value / total) * 100 : 0, color: (tags.find(t => t.label === name) || tags.find(t => t.label === 'Outros'))?.color || '#AFB1B6' })).sort((a, b) => b.value - a.value);
    return { total, items };
  }, [transactions, tags]);
  const size = 190, stroke = 26, r = (size - stroke) / 2, c = 2 * Math.PI * r;
  let acc = 0;
  const top = data.items[0];
  const rest = data.items.slice(1);
  const wide = useBentoWide();
  const selector = <View style={[styles.chartSelector, { backgroundColor: colors.secondary, marginBottom: 0 }, !wide && { alignSelf: 'stretch' }]}>{(['debito', 'credito', 'total'] as TotalsChartFilter[]).map(value => <TouchableOpacity key={value} accessibilityRole="button" accessibilityState={{ selected: selectedChart === value }} accessibilityLabel={`Exibir gastos no ${value}`} style={[styles.chartSelectorBtn, { minHeight: wide ? 34 : 44, paddingHorizontal: 12 }, selectedChart === value && { backgroundColor: colors.card }]} onPress={() => setSelectedChart(value)}><Text style={[styles.chartSelectorText, { color: selectedChart === value ? colors.foreground : colors.mutedForeground }]}>{value === 'debito' ? 'Débito' : value === 'credito' ? 'Crédito' : 'Total'}</Text></TouchableOpacity>)}</View>;
  return <Tile style={[cardFlex(520, 3)]}>
    {wide ? <TileTitle right={selector}>Gastos por categoria</TileTitle> : <><TileTitle>Gastos por categoria</TileTitle>{selector}</>}
    {data.total === 0 ? <Text style={[styles.statStatus, { color: colors.mutedForeground, paddingVertical: 40, textAlign: 'center' }]}>Nenhum gasto registrado</Text> : <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: wide ? 24 : 16, alignItems: 'center', justifyContent: wide ? 'flex-start' : 'center', marginTop: 8 }}>
      <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
        <Svg width={size} height={size}><G rotation="-90" origin={`${size / 2}, ${size / 2}`}>
          <Circle cx={size / 2} cy={size / 2} r={r} stroke={colors.border} strokeWidth={stroke} fill="none" opacity={0.3} />
          {data.items.map(item => { const arc = (item.percent / 100) * c; const drawn = Math.max(0, arc - (data.items.length > 1 ? 3 : 0)); const node = <Circle key={item.name} cx={size / 2} cy={size / 2} r={r} stroke={item.color} strokeWidth={stroke} strokeDasharray={`${drawn} ${c - drawn}`} strokeDashoffset={-acc} fill="none" />; acc += arc; return node; })}
        </G></Svg>
        <View style={{ position: 'absolute', alignItems: 'center', width: size - stroke * 2 - 16 }}><Text maxFontSizeMultiplier={1.2} style={[styles.kicker, { color: colors.mutedForeground }]}>Total</Text><Text numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.2} style={{ color: colors.foreground, fontSize: 17, fontWeight: '800', maxWidth: '100%' }}>{money(data.total)}</Text></View>
      </View>
      <View style={wide ? { flex: 1, minWidth: 260, gap: 12 } : { width: '100%', gap: 12 }}>
        {top && <TouchableOpacity accessibilityRole="button" accessibilityLabel={`${top.name}, ${top.percent.toFixed(0)}%, ${money(top.value)}`} onPress={() => onCategoryPress(top.name)} style={{ backgroundColor: top.color + '22', borderColor: top.color + '55', borderWidth: 1, borderRadius: 16, padding: 14, gap: 4 }}>
          <Text style={[styles.kicker, { color: top.color }]}>Maior categoria</Text>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: 8 }}><Text numberOfLines={1} style={{ flex: 1, color: colors.foreground, fontSize: 18, fontWeight: '800' }}>{top.name}</Text><Text numberOfLines={1} style={{ flexShrink: 0, maxWidth: '60%', color: colors.foreground, fontSize: 18, fontWeight: '800' }}>{money(top.value)}</Text></View>
          <Bar value={top.percent / 100} color={top.color} height={8} />
          <Text style={[styles.statStatus, { color: colors.mutedForeground }]}>{top.percent.toFixed(0)}% dos gastos</Text>
        </TouchableOpacity>}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {rest.map(item => <TouchableOpacity key={item.name} accessibilityRole="button" accessibilityLabel={`${item.name}, ${item.percent.toFixed(0)}%, ${money(item.value)}`} onPress={() => onCategoryPress(item.name)} style={{ flexGrow: 1, flexBasis: wide ? 150 : '45%', minWidth: 0, backgroundColor: colors.secondary, borderRadius: 14, padding: 10, gap: 6 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}><View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: item.color }} /><Text numberOfLines={1} style={{ flex: 1, color: colors.foreground, fontSize: 13, fontWeight: '600' }}>{item.name}</Text><Text style={{ color: colors.mutedForeground, fontSize: 12 }}>{item.percent.toFixed(0)}%</Text></View>
            <Text numberOfLines={1} adjustsFontSizeToFit style={{ color: colors.foreground, fontSize: 14, fontWeight: '700' }}>{money(item.value)}</Text>
          </TouchableOpacity>)}
        </View>
      </View>
    </View>}
  </Tile>;
}

function WidePeriod({ transactions, period, refDate }: { transactions: Transaction[]; period: TotalsPeriod; refDate: Date }) {
  const { colors } = useTheme();
  const wide = useBentoWide();
  const [selected, setSelected] = useState<number | null>(null);
  const buckets = useMemo(() => periodBuckets(transactions, period, refDate), [transactions, period, refDate]);
  React.useEffect(() => { setSelected(null); }, [period, refDate, transactions]);
  const max = Math.max(1, ...buckets.flatMap(b => [b.income, b.expense]));
  const chartH = 170;
  const sel = selected !== null ? buckets[selected] : null;
  const empty = buckets.every(b => b.income === 0 && b.expense === 0);
  return <Tile style={cardFlex(380, 2)}>
    <TileTitle>Evolução: receitas x despesas</TileTitle>
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 14 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}><View style={{ width: 10, height: 10, borderRadius: 3, backgroundColor: tone.income }} /><Text style={[styles.statStatus, { color: colors.mutedForeground, marginTop: 0 }]}>Receitas</Text></View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}><View style={{ width: 10, height: 10, borderRadius: 3, backgroundColor: tone.expense }} /><Text style={[styles.statStatus, { color: colors.mutedForeground, marginTop: 0 }]}>Despesas</Text></View>
    </View>
    {empty ? <Text style={[styles.statStatus, { color: colors.mutedForeground, paddingVertical: 40, textAlign: 'center' }]}>Nenhum lançamento neste período</Text> : <>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', height: chartH + 22, gap: wide ? 6 : 3, marginTop: 8 }}>
        {buckets.map((b, i) => <TouchableOpacity key={b.label} accessibilityRole="button" accessibilityLabel={`${b.label}: receitas ${money(b.income)}, despesas ${money(b.expense)}`} accessibilityState={{ selected: selected === i }} activeOpacity={0.7} onPress={() => setSelected(selected === i ? null : i)} style={{ flex: 1, height: chartH + 22, justifyContent: 'flex-end', alignItems: 'center', opacity: selected !== null && selected !== i ? 0.45 : 1 }}>
          <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 3, height: chartH, width: '100%', justifyContent: 'center' }}>
            <View style={{ width: '38%', maxWidth: 26, height: Math.max(b.income > 0 ? 3 : 0, (b.income / max) * chartH), backgroundColor: tone.income, borderTopLeftRadius: 6, borderTopRightRadius: 6 }} />
            <View style={{ width: '38%', maxWidth: 26, height: Math.max(b.expense > 0 ? 3 : 0, (b.expense / max) * chartH), backgroundColor: tone.expense, borderTopLeftRadius: 6, borderTopRightRadius: 6 }} />
          </View>
          <Text numberOfLines={1} maxFontSizeMultiplier={1.1} style={{ color: selected === i ? colors.foreground : colors.mutedForeground, fontSize: 11, fontWeight: '600', height: 22, paddingTop: 6 }}>{b.label}</Text>
        </TouchableOpacity>)}
      </View>
      <Text style={[styles.statStatus, { color: colors.mutedForeground, textAlign: 'center' }]}>{sel ? `${sel.label}: receitas ${money(sel.income)} · despesas ${money(sel.expense)}` : `Maior barra: R$ ${compactMoney(max)}. ${wide ? 'Clique' : 'Toque'} numa barra para ver os valores`}</Text>
      {sel && <View testID="period-transactions" style={{ marginTop: 10, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border, paddingTop: 8 }}>
        <Text style={{ color: colors.mutedForeground, fontSize: 12, fontWeight: '700', marginBottom: 4 }}>Lançamentos de {sel.label} ({sel.txs.length})</Text>
        {sel.txs.length === 0 ? <Text style={{ color: colors.mutedForeground, fontSize: 13, paddingVertical: 8 }}>Nenhum lançamento neste período</Text> : <ScrollView style={{ maxHeight: 240 }} nestedScrollEnabled>
          {[...sel.txs].sort((a, b) => financialDate(b.date).getTime() - financialDate(a.date).getTime()).map(tx => {
            const d = financialDate(tx.date);
            return <View key={tx.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 7 }}>
              <Text style={{ color: colors.mutedForeground, fontSize: 12, minWidth: 42 }}>{String(d.getDate()).padStart(2, '0')}/{String(d.getMonth() + 1).padStart(2, '0')}</Text>
              <Text numberOfLines={1} style={{ flex: 1, color: colors.foreground, fontSize: 13, fontWeight: '600' }}>{tx.description}</Text>
              <Text numberOfLines={1} style={{ color: tx.type === 'receita' ? tone.income : tone.expense, fontSize: 13, fontWeight: '700', flexShrink: 0, maxWidth: '45%' }}>{tx.type === 'receita' ? '+' : '–'} {money(tx.amount)}</Text>
            </View>;
          })}
        </ScrollView>}
      </View>}
    </>}
  </Tile>;
}

function Stat({ label, value, status, color, last = false }: { label: string; value: string; status: string; color: string; last?: boolean }) {
  const { colors } = useTheme();
  return <View style={[styles.statRow, !last && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border }]}><View><Text style={[styles.statLabel, { color: colors.foreground }]}>{label}</Text><Text style={[styles.statStatus, { color: colors.mutedForeground }]}>{status}</Text></View><Text style={[styles.statValue, { color }]}>{value}</Text></View>;
}

const styles = StyleSheet.create({
  kicker: { fontSize: 12, fontWeight: '800', textTransform: 'uppercase', letterSpacing: 0.5 }, heroLabel: { fontSize: 16, fontWeight: '700' }, heroValue: { fontSize: 40, fontWeight: '800' }, bigValue: { fontSize: 28, fontWeight: '800' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 16, rowGap: 12, alignItems: 'flex-start' }, cell: { flexBasis: '48%', flexGrow: 1, flexShrink: 1, minWidth: 0 },
  content: { padding: 16, paddingBottom: 32, gap: 12 }, topRow: { flexDirection: 'row', alignItems: 'center', gap: 8 }, segmented: { flexDirection: 'row', flex: 1, borderRadius: 12, padding: 3 }, segBtn: { minHeight: 44, flex: 1, borderRadius: 9, alignItems: 'center', justifyContent: 'center' }, segText: { fontSize: 13, fontWeight: '700' }, iconButton: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center', borderRadius: 12, borderWidth: StyleSheet.hairlineWidth }, periodNav: { minHeight: 64, flexDirection: 'row', alignItems: 'center', borderRadius: 16, borderWidth: StyleSheet.hairlineWidth, paddingHorizontal: 4 }, navBtn: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center', borderRadius: 24 }, periodTitleButton: { flex: 1, alignItems: 'center', justifyContent: 'center', minHeight: 48, paddingHorizontal: 6 }, periodTitle: { fontSize: 16, fontWeight: '800' }, currentHint: { fontSize: 11, marginTop: 2, textAlign: 'center' }, pendingControl: { minHeight: 44, borderRadius: 12, borderWidth: StyleSheet.hairlineWidth, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 8, paddingHorizontal: 12 }, pendingText: { fontSize: 12, fontWeight: '600', flexShrink: 1, textAlign: 'center' }, sectionTitle: { fontSize: 12, fontWeight: '800', textTransform: 'uppercase', marginLeft: 4, marginBottom: 8 }, stats: { borderRadius: 16, borderWidth: 1, overflow: 'hidden' }, statRow: { minHeight: 74, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 12, gap: 12 }, statLabel: { fontSize: 15, fontWeight: '700' }, statStatus: { fontSize: 12, marginTop: 3 }, statValue: { fontSize: 16, fontWeight: '800', textAlign: 'right' }, chartSelector: { flexDirection: 'row', borderRadius: 10, padding: 3, marginBottom: 12 }, chartSelectorBtn: { flex: 1, minHeight: 42, borderRadius: 8, alignItems: 'center', justifyContent: 'center' }, chartSelectorText: { fontSize: 12, fontWeight: '700' }, pickerOverlay: { flex: 1, justifyContent: 'center', padding: 20, backgroundColor: 'rgba(0,0,0,0.5)' }, picker: { width: '100%', maxWidth: 440, alignSelf: 'center', borderRadius: 20, borderWidth: 1, padding: 16 }, pickerHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }, pickerTitle: { flex: 1, textAlign: 'center', fontSize: 16, fontWeight: '800' }, pickerGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 }, pickerCell: { width: '31%', flexGrow: 1, minHeight: 44, borderRadius: 10, alignItems: 'center', justifyContent: 'center' }, closePicker: { minHeight: 48, alignItems: 'center', justifyContent: 'center', marginTop: 12 },
});
