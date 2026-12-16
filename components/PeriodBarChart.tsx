import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import Svg, { Path, G, Text as SvgText, Line } from 'react-native-svg';
import { Transaction } from '@/constants/types';
import { useTheme } from '@/hooks/useTheme';
// eslint-disable-next-line @typescript-eslint/no-unused-vars
import { financialDate } from '@/lib/financialDate';
// eslint-disable-next-line @typescript-eslint/no-unused-vars
import { startOfWeek, endOfWeek, getDate, getMonth, getYear, getDaysInMonth } from 'date-fns';

type Period = 'semana' | 'mes' | 'ano';

interface PeriodBarChartProps {
  transactions: Transaction[];
  period: Period;
  refDate: Date;
  title?: string;
}

export function PeriodBarChart({ transactions, period, refDate, title = 'Comparativo de Gastos' }: PeriodBarChartProps) {
  const { colors } = useTheme();
  const [selectedBar, setSelectedBar] = useState<number | null>(null);
  const [containerWidth, setContainerWidth] = useState(320);

  const data = useMemo(() => {
    const expenses = transactions.filter((t) => t.type === 'despesa');
    const add = (bar: { paid: number; pending: number; items: Transaction[] }, tx: Transaction) => { bar.items.push(tx); if (tx.paid) bar.paid += tx.amount; else bar.pending += tx.amount; };
    let chartData: { label: string; paid: number; pending: number; items: Transaction[] }[] = [];

    if (period === 'ano') {
      const months = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
      chartData = months.map((label) => ({ label, paid: 0, pending: 0, items: [] as Transaction[] }));
      expenses.forEach((tx) => {
        const date = financialDate(tx.date);
        add(chartData[date.getMonth()], tx);
      });
    } else if (period === 'mes') {
      chartData = [
        { label: 'S1', paid: 0, pending: 0, items: [] },
        { label: 'S2', paid: 0, pending: 0, items: [] },
        { label: 'S3', paid: 0, pending: 0, items: [] },
        { label: 'S4', paid: 0, pending: 0, items: [] },
      ];
      const daysInMonth = getDaysInMonth(refDate);
      if (daysInMonth > 28) chartData.push({ label: 'S5', paid: 0, pending: 0, items: [] });

      expenses.forEach((tx) => {
        const date = financialDate(tx.date);
        const day = date.getDate();
        if (day <= 7) add(chartData[0], tx);
        else if (day <= 14) add(chartData[1], tx);
        else if (day <= 21) add(chartData[2], tx);
        else if (day <= 28) add(chartData[3], tx);
        else add(chartData[4], tx);
      });
    } else if (period === 'semana') {
      const weekDays = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sab'];
      chartData = weekDays.map((label) => ({ label, paid: 0, pending: 0, items: [] as Transaction[] }));
      expenses.forEach((tx) => {
        const date = financialDate(tx.date);
        add(chartData[date.getDay()], tx);
      });
    }

    return chartData;
  }, [transactions, period, refDate]);

  useEffect(() => { setSelectedBar(null); }, [period, refDate, transactions]);

  const totalSpent = useMemo(() => data.reduce((sum, d) => sum + d.paid + d.pending, 0), [data]);
  const totalPending = useMemo(() => data.reduce((sum, d) => sum + d.pending, 0), [data]);

  // Escala "redonda": 4 intervalos com passo 1, 2, 2,5 ou 5 x 10^n
  const { axisMax, step } = useMemo(() => {
    const max = Math.max(...data.map((d) => d.paid + d.pending));
    if (!(max > 0)) return { axisMax: 4, step: 1 };
    const raw = max / 4;
    const pow = Math.pow(10, Math.floor(Math.log10(raw)));
    const frac = raw / pow;
    const unit = frac <= 1 ? 1 : frac <= 2 ? 2 : frac <= 2.5 ? 2.5 : frac <= 5 ? 5 : 10;
    const st = unit * pow;
    return { axisMax: st * 4, step: st };
  }, [data]);

  const compact = (num: number) => {
    const comma = (value: string) => value.replace('.', ',');
    if (num >= 1000000) return `R$ ${comma((num / 1000000).toFixed(1).replace('.0', ''))} mi`;
    if (num >= 1000) return `R$ ${comma((num / 1000).toFixed(1).replace('.0', ''))} mil`;
    return `R$ ${comma(num.toFixed(step < 1 || step % 1 !== 0 ? 2 : 0))}`;
  };
  const full = (num: number) => num.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

  const height = 220;
  const top = 12;
  const bottom = 28;
  const left = 62;
  const right = 8;
  const width = Math.max(containerWidth, 240);
  const plotH = height - top - bottom;
  const section = (width - left - right) / data.length;
  const barWidth = Math.min(section * 0.7, 64);
  const yOf = (value: number) => top + plotH - (value / axisMax) * plotH;
  const paidColor = colors.primary;
  const pendingColor = colors.primary + '55';

  const roundedTop = (x: number, y: number, w: number, h: number, r: number) => {
    const rr = Math.min(r, w / 2, h);
    return `M${x},${y + h} L${x},${y + rr} Q${x},${y} ${x + rr},${y} L${x + w - rr},${y} Q${x + w},${y} ${x + w},${y + rr} L${x + w},${y + h} Z`;
  };

  const selected = selectedBar !== null ? data[selectedBar] : null;

  return (
    <View style={[styles.container, { backgroundColor: colors.card, borderColor: colors.border }]}>
      <Text style={[styles.title, { color: colors.foreground }]}>{title}</Text>

      {totalSpent === 0 ? (
        <View style={styles.emptyContainer}>
          <Text style={[styles.emptyText, { color: colors.mutedForeground }]}>Nenhum gasto neste período</Text>
        </View>
      ) : (
        <>
          <View style={styles.legend}>
            <View style={styles.legendItem}>
              <View style={[styles.swatch, { backgroundColor: paidColor }]} />
              <Text style={[styles.legendText, { color: colors.mutedForeground }]}>Gastos pagos</Text>
            </View>
            {totalPending > 0 && (
              <View style={styles.legendItem}>
                <View style={[styles.swatch, { backgroundColor: pendingColor }]} />
                <Text style={[styles.legendText, { color: colors.mutedForeground }]}>Gastos a pagar</Text>
              </View>
            )}
          </View>

          <View onLayout={(e) => setContainerWidth(e.nativeEvent.layout.width)} style={{ width: '100%' }}>
            <Svg width={width} height={height}>
              {Array.from({ length: 5 }, (_, i) => {
                const value = step * i;
                const y = yOf(value);
                return (
                  <React.Fragment key={i}>
                    <Line x1={left} y1={y} x2={width - right} y2={y} stroke={colors.border} strokeWidth={1} opacity={i === 0 ? 1 : 0.7} />
                    <SvgText fontFamily="sans-serif" x={left - 8} y={y + 4} fontSize={11} fontWeight="600" fill={colors.foreground} textAnchor="end">{compact(value)}</SvgText>
                  </React.Fragment>
                );
              })}

              {data.map((item, index) => {
                const cx = left + (index + 0.5) * section;
                const x = cx - barWidth / 2;
                const isSelected = selectedBar === index;
                const dim = selectedBar !== null && !isSelected ? 0.45 : 1;
                const paidH = (item.paid / axisMax) * plotH;
                const pendingH = (item.pending / axisMax) * plotH;
                const baseY = top + plotH;
                return (
                  <G key={item.label} opacity={dim}>
                    {item.paid > 0 && <Path d={item.pending > 0 ? `M${x},${baseY} L${x},${baseY - paidH} L${x + barWidth},${baseY - paidH} L${x + barWidth},${baseY} Z` : roundedTop(x, baseY - paidH, barWidth, paidH, 4)} fill={paidColor} />}
                    {item.pending > 0 && <Path d={roundedTop(x, baseY - paidH - pendingH, barWidth, pendingH, 4)} fill={pendingColor} />}
                    <SvgText fontFamily="sans-serif" x={cx} y={height - 8} fontSize={11} fontWeight={isSelected ? '700' : '500'} fill={isSelected ? colors.primary : colors.foreground} textAnchor="middle">{item.label}</SvgText>
                  </G>
                );
              })}
            </Svg>

            <View style={[StyleSheet.absoluteFillObject, { flexDirection: 'row', paddingLeft: left, paddingRight: right }]}>
              {data.map((item, index) => (
                <TouchableOpacity
                  key={item.label}
                  accessibilityRole="button"
                  accessibilityLabel={`${item.label}: ${full(item.paid + item.pending)}`}
                  accessibilityState={{ selected: selectedBar === index }}
                  activeOpacity={0.6}
                  style={{ flex: 1, height }}
                  onPress={() => setSelectedBar(selectedBar === index ? null : index)}
                />
              ))}
            </View>
          </View>

          {selected ? (
            <>
            <View style={[styles.detail, { backgroundColor: colors.primary + '14', borderColor: colors.primary + '40' }]}>
              <Text style={[styles.detailTitle, { color: colors.foreground }]}>{selected.label}: {full(selected.paid + selected.pending)}</Text>
              <Text style={[styles.detailText, { color: colors.mutedForeground }]}>Pagos {full(selected.paid)} · A pagar {full(selected.pending)}</Text>
            </View>
            <View style={[styles.list, { borderColor: colors.border }]}>
              {[...selected.items].sort((a, b) => b.date.localeCompare(a.date)).map((tx, i) => (
                <View key={tx.id} style={[styles.row, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border }]}>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.rowTitle, { color: colors.foreground }]} numberOfLines={1}>{tx.description}</Text>
                    <Text style={[styles.rowMeta, { color: colors.mutedForeground }]} numberOfLines={1}>
                      {financialDate(tx.date).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' })}{tx.tag ? ` · ${tx.tag}` : ''} · {tx.paid ? 'Pago' : 'A pagar'}
                    </Text>
                  </View>
                  <Text style={[styles.rowAmount, { color: tx.paid ? colors.foreground : colors.mutedForeground }]}>{full(tx.amount)}</Text>
                </View>
              ))}
            </View>
            </>
          ) : (
            <View style={[styles.hint, { borderColor: colors.border }]}>
              <Text style={[styles.hintText, { color: colors.mutedForeground }]}>Você pode clicar nas barras para ver os detalhes</Text>
            </View>
          )}
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { padding: 20, borderRadius: 24, borderWidth: StyleSheet.hairlineWidth, marginTop: 12 },
  title: { fontSize: 16, fontWeight: '700', marginBottom: 8 },
  legend: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 16, marginBottom: 12 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  swatch: { width: 14, height: 14, borderRadius: 4 },
  legendText: { fontSize: 13 },
  list: { marginTop: 12, borderWidth: StyleSheet.hairlineWidth, borderRadius: 14, paddingHorizontal: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 },
  rowTitle: { fontSize: 14, fontWeight: '600' },
  rowMeta: { fontSize: 12, marginTop: 2 },
  rowAmount: { fontSize: 14, fontWeight: '700' },
  detail: { alignSelf: 'center', alignItems: 'center', marginTop: 12, paddingHorizontal: 16, paddingVertical: 8, borderRadius: 14, borderWidth: 1, gap: 2 },
  detailTitle: { fontSize: 15, fontWeight: '700' },
  detailText: { fontSize: 13 },
  hint: { alignSelf: 'center', marginTop: 12, paddingHorizontal: 14, paddingVertical: 6, borderRadius: 16, borderWidth: 1 },
  hintText: { fontSize: 12 },
  emptyContainer: { alignItems: 'center', justifyContent: 'center', paddingVertical: 40 },
  emptyText: { fontSize: 14, fontWeight: '500' },
});
