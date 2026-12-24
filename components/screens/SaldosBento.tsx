// components/screens/SaldosBento.tsx — tela Saldos no PC, igual ao protótipo A (Bento escuro) aprovado em 20/12/2026.
import React, { useEffect, useMemo, useState } from 'react'
import { View, Text, TouchableOpacity, StyleSheet, Platform, useWindowDimensions } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { useStoreContext } from '@/context/StoreContext'
import { formatCurrency, getInvoiceForTx } from '@/lib/utils'
import { financialDate } from '@/lib/financialDate'
import { EMPTY_PROJECT, FinancialIndex } from '@/lib/financialIndex'
import { Account, Goal, Project, TabType, Transaction } from '@/constants/types'
import { cloudBridge } from '@/lib/cloudBridge'
import type { SyncStatus } from '@/lib/cloudSync'
import { AreaLine, Bar, GradientBg, P, Ring, Spark, grid, mix, span, useBentoWide } from '../bento'

type Nav = (tab: TabType, accountId?: string) => void
const money = (v: number) => formatCurrency(v)

const MONTHS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']
const WEEKDAYS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb']
const WEEKDAYS_LONG = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado']
const addDays = (key: string, n: number) => { const d = financialDate(key); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }
const shiftMonth = (month: string, n: number) => { const d = financialDate(`${month}-01`); d.setMonth(d.getMonth() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}` }
const dayLabel = (key: string) => { const d = financialDate(key); return `${WEEKDAYS[d.getDay()]}, ${String(d.getDate()).padStart(2, '0')} ${MONTHS[d.getMonth()]}` }
const daysBetween = (a: string, b: string) => Math.round((financialDate(b).getTime() - financialDate(a).getTime()) / 86400000)
const ddmm = (key: string) => key.slice(8, 10) + '/' + key.slice(5, 7)

function cashDelta(tx: Transaction, index: FinancialIndex, accountId?: string) {
  const cash = (id?: string) => !!id && index.accountById.has(id) && index.accountById.get(id)!.type !== 'cartao_credito' && (!accountId || id === accountId)
  let delta = 0
  if (cash(tx.accountId)) delta += tx.type === 'receita' ? tx.amount : -tx.amount
  if (tx.type === 'transferencia' && cash(tx.targetAccountId)) delta += tx.amount
  return delta
}

/** Série diária do saldo no mês: realizado até hoje, previsto depois. */
export function monthSeries(index: FinancialIndex, month: string) {
  const current = index.todayKey.slice(0, 7)
  const prev = shiftMonth(month, -1)
  const days = new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0).getDate()
  const base = month > current ? index.projectedBalance(prev) : index.closingBalance(prev)
  const deltas = new Array(days + 1).fill(0)
  for (const tx of index.months.get(month) || []) {
    const meta = index.metadata.get(tx.id)!
    if (!(meta.status === 'realizado') && month < current) continue
    const eff = meta.status === 'realizado' || meta.day > index.todayKey ? meta.day : index.todayKey
    if (eff.slice(0, 7) !== month) continue
    deltas[Number(eff.slice(8, 10))] += cashDelta(tx, index)
  }
  if (month >= current) for (const inv of index.cardIndex.invoices.values()) {
    if (inv.due.slice(0, 7) !== month || inv.pending <= 0) continue
    const eff = inv.due < index.todayKey ? index.todayKey : inv.due
    if (eff.slice(0, 7) === month) deltas[Number(eff.slice(8, 10))] -= inv.pending / 100
  }
  const points: number[] = []
  let acc = base
  for (let d = 1; d <= days; d++) { acc += deltas[d]; points.push(Math.round(acc * 100) / 100) }
  const solidUntil = month < current ? days - 1 : month > current ? 0 : Number(index.todayKey.slice(8, 10)) - 1
  return { points, solidUntil, days }
}

/** Evolução do saldo de uma conta no mês (realizado), para o mini-gráfico do bloco. */
function accountSeries(index: FinancialIndex, account: Account, month: string) {
  const days = new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0).getDate()
  const start = `${month}-01`
  let sinceStart = 0
  const byDay = new Array(days + 1).fill(0)
  for (const [m, list] of index.months) {
    if (m < month) continue
    for (const tx of list) {
      const meta = index.metadata.get(tx.id)!
      if (meta.status !== 'realizado' || meta.day < start) continue
      const delta = cashDelta(tx, index, account.id)
      sinceStart += delta
      if (m === month) byDay[Number(meta.day.slice(8, 10))] += delta
    }
  }
  let acc = (index.balances.get(account.id) || 0) - sinceStart
  const out: number[] = []
  for (let d = 1; d <= days; d++) { acc += byDay[d]; out.push(acc) }
  return out
}

const TYPE_LABEL: Record<string, string> = { corrente: 'conta corrente', poupanca: 'poupança', investimento: 'investimento', carteira: 'carteira', vale_alimentacao: 'vale alimentação', vale_refeicao: 'vale refeição' }

function Card({ children, style, tint, radius = 24 }: { children: React.ReactNode; style?: any; tint?: string; radius?: number }) {
  return <View style={[s.card, { borderRadius: radius, backgroundColor: tint ? 'transparent' : P.card, borderColor: tint ? mix(P.card, tint, 0.38) : P.line }, style]}>
    {tint ? <GradientBg from={mix(P.card, tint, 0.28)} to={P.card} radius={radius} /> : null}
    {children}
  </View>
}

function Header({ month, today, onPrev, onNext }: { month: string; today: string; onPrev: () => void; onNext: () => void }) {
  const wide = useBentoWide()
  const [status, setStatus] = useState<any>(null)
  useEffect(() => {
    if (Platform.OS === 'web') { fetch('/api/cloud/status').then(r => r.json()).then(setStatus, () => undefined); return }
    if (!cloudBridge) return
    const stop = cloudBridge.sync.subscribe((s: SyncStatus) => setStatus(s))
    void cloudBridge.sync.refreshStatus().then(setStatus, () => undefined)
    return stop
  }, [])
  const label = financialDate(`${month}-01`).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' }).replace(' de ', ' ')
  const now = financialDate(today)
  const initials = status?.email ? String(status.email).split('@')[0].split(/[._-]/).filter(Boolean).slice(0, 2).map((p: string) => p[0].toUpperCase()).join('') : 'H'
  let chip = 'Nuvem não configurada', dot = P.muted
  if (status?.enabled) {
    if (status.conflicts?.length) { chip = `${status.conflicts.length} conflito(s) a resolver`; dot = P.down }
    else if (status.error) { chip = status.online === false ? 'Sem conexão com a nuvem' : 'Erro ao sincronizar'; dot = P.down }
    else if (status.pending) { chip = `${status.pending} alteração(ões) a enviar`; dot = P.accent }
    else if (status.lastSync) { chip = `Nuvem sincronizada · ${new Date(status.lastSync).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`; dot = P.up }
    else { chip = 'Nuvem ativa'; dot = P.up }
  }
  return <View style={[s.header, !wide && { flexDirection: 'column', alignItems: 'stretch', gap: 12 }]}>
    <View testID="saldos-month-card" style={[s.monthPill, !wide && { alignSelf: 'stretch' }]}>
      <TouchableOpacity accessibilityRole="button" accessibilityLabel="Mês anterior" onPress={onPrev} style={s.round}><Ionicons name="chevron-back" size={18} color={P.text2} /></TouchableOpacity>
      <Text accessibilityRole="header" numberOfLines={1} style={[s.monthText, !wide && { flex: 1, minWidth: 0 }]}>{label}</Text>
      <TouchableOpacity accessibilityRole="button" accessibilityLabel="Próximo mês" onPress={onNext} style={s.round}><Ionicons name="chevron-forward" size={18} color={P.text2} /></TouchableOpacity>
    </View>
    {wide ? <>
      <Text style={{ fontSize: 14, color: P.muted }}>Hoje · {WEEKDAYS_LONG[now.getDay()]}, {now.getDate()}</Text>
      <View style={{ flex: 1 }} />
      <View style={s.chip}><View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: dot }} /><Text style={{ fontSize: 13, color: P.text2 }}>{chip}</Text></View>
      <View style={s.avatar}><Text style={{ fontSize: 15, fontWeight: '700', color: P.text }}>{initials}</Text></View>
    </> : <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
      <Text numberOfLines={1} style={{ fontSize: 13, color: P.muted, flexShrink: 0 }}>Hoje · {WEEKDAYS[now.getDay()]}, {now.getDate()}</Text>
      <View style={[s.chip, { paddingHorizontal: 12, paddingVertical: 6, flexShrink: 1 }]}><View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: dot }} /><Text numberOfLines={1} style={{ fontSize: 12, color: P.text2, flexShrink: 1 }}>{chip}</Text></View>
    </View>}
  </View>
}

function Hero({ index, month, summary, totalExpenses }: { index: FinancialIndex; month: string; summary: ReturnType<FinancialIndex['summary']>; totalExpenses: number }) {
  const wide = useBentoWide()
  const { points, solidUntil, days } = useMemo(() => monthSeries(index, month), [index, month])
  const net = summary.income - summary.expense
  const current = index.todayKey.slice(0, 7)
  const { marks, legend } = useMemo(() => {
    let inc: Transaction | undefined, exp: Transaction | undefined
    for (const tx of index.months.get(month) || []) {
      if (tx.isAdjustment || tx.type === 'transferencia') continue
      if (tx.type === 'receita') { if (!inc || tx.amount > inc.amount) inc = tx } else if (!exp || tx.amount > exp.amount) exp = tx
    }
    const at = (tx?: Transaction) => tx ? Number(index.metadata.get(tx.id)!.day.slice(8, 10)) : 0
    const m: { i: number; color: string }[] = []
    const l: { color: string; text: string }[] = []
    if (inc) { m.push({ i: at(inc) - 1, color: P.up }); l.push({ color: P.upSoft, text: `${inc.description} dia ${at(inc)}` }) }
    if (exp) { m.push({ i: at(exp) - 1, color: P.down }); l.push({ color: P.downSoft, text: `${exp.description} dia ${at(exp)}` }) }
    return { marks: m, legend: l }
  }, [index, month])
  const mon = MONTHS[Number(month.slice(5, 7)) - 1]
  const projected = month >= current ? index.projectedBalance(month) : index.closingBalance(month)
  const [int, cents] = (() => { const t = money(index.totalBalance); const m = t.match(/,\d+$/); return [t.replace(/,\d+$/, ''), m ? m[0] : ''] })()
  const neg = index.totalBalance < 0
  return <View testID="saldos-summary" style={[s.hero, { borderColor: P.heroLine }, span(5, 2), !wide && { padding: 20, borderRadius: 24 }]}>
    <GradientBg from={P.heroA} to={P.card} stop={0.55} radius={28} />
    <Text style={{ fontSize: 14, color: P.accentSoft, fontWeight: '600' }}>Saldo realizado hoje</Text>
    <Text accessibilityLabel={money(index.totalBalance)} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.5} style={{ marginTop: 4, color: neg ? P.downSoft : P.text }}>
      <Text style={{ fontSize: wide ? 26 : 18, fontWeight: '600', color: P.text2 }}>R$ </Text>
      <Text style={{ fontSize: wide ? 68 : 42, fontWeight: '800', letterSpacing: wide ? -2 : -1 }}>{int.replace('R$', '').trim()}</Text>
      <Text style={{ fontSize: wide ? 30 : 20, fontWeight: '700', color: P.text2 }}>{cents}</Text>
    </Text>
    <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center', marginTop: 10, flexWrap: 'wrap' }}>
      <View style={{ backgroundColor: net >= 0 ? P.upBg : P.downBg, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 5, flexShrink: 1 }}><Text style={{ fontSize: 13, fontWeight: '700', color: net >= 0 ? P.upSoft : P.downSoft }}>{net >= 0 ? '▲' : '▼'} {money(Math.abs(net))} no mês</Text></View>
      <Text style={{ fontSize: 13, color: P.muted, flexShrink: 1 }}>{month >= current ? `projetado para ${days}/${month.slice(5, 7)}: ${money(projected)}` : `saldo no fim do mês: ${money(projected)}`}</Text>
    </View>
    <View style={{ marginTop: 18 }}>
      <AreaLine points={points} solidUntil={solidUntil} color={P.accent} projColor={P.accentSoft} height={wide ? 150 : 120} marks={marks} todayLabel={month === current ? 'hoje' : undefined} />
    </View>
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 2, gap: 8 }}>
      <Text numberOfLines={1} style={s.axis}>1 {mon}</Text>
      {wide ? <Text style={[s.axis, { flexShrink: 1, textAlign: 'center' }]} numberOfLines={1}>{legend.map((l, i) => <Text key={i}>{i ? '  ·  ' : ''}<Text style={{ color: l.color }}>●</Text> {l.text}</Text>)}</Text> : null}
      <Text numberOfLines={1} style={s.axis}>{days} {mon}</Text>
    </View>
    <View style={{ flexDirection: 'row', gap: 12, marginTop: 'auto' as any, paddingTop: wide ? 20 : 16 }}>
      <View style={[s.mini, !wide && { paddingHorizontal: 12, paddingVertical: 12 }]}><Text numberOfLines={1} style={{ fontSize: 12, color: P.muted }}>Receitas</Text><Text numberOfLines={1} adjustsFontSizeToFit style={{ fontSize: wide ? 19 : 16, fontWeight: '700', color: P.upSoft, marginTop: 2 }}>{money(summary.income)}</Text></View>
      <View style={[s.mini, !wide && { paddingHorizontal: 12, paddingVertical: 12 }]}><Text numberOfLines={1} style={{ fontSize: 12, color: P.muted }}>Despesas</Text><Text numberOfLines={1} adjustsFontSizeToFit style={{ fontSize: wide ? 19 : 16, fontWeight: '700', color: P.downSoft, marginTop: 2 }}>{money(totalExpenses)}</Text></View>
    </View>
  </View>
}

function Insights({ index, month, summary, totalExpenses, accounts, onNavigate }: { index: FinancialIndex; month: string; summary: ReturnType<FinancialIndex['summary']>; totalExpenses: number; accounts: Account[]; onNavigate?: Nav }) {
  const wide = useBentoWide()
  const totalIncome = summary.income + summary.pendingIncome
  const used = totalIncome > 0 ? totalExpenses / totalIncome : totalExpenses > 0 ? 1 : 0
  const left = totalIncome - totalExpenses
  const categories = useMemo(() => {
    const byTag = new Map<string, number>()
    for (const tx of index.months.get(month) || []) {
      if (tx.type !== 'despesa' || tx.isAdjustment) continue
      const k = tx.tag || 'Sem categoria'
      byTag.set(k, (byTag.get(k) || 0) + tx.amount)
    }
    const list = [...byTag].sort((a, b) => b[1] - a[1])
    return { top: list.slice(0, 4), total: list.reduce((t, [, v]) => t + v, 0) || 1 }
  }, [index, month])
  const upcoming = useMemo(() => {
    const today = index.todayKey, end = addDays(today, 14)
    const items: { id: string; date: string; title: string; sub: string; hot: boolean }[] = []
    for (const m of new Set([today.slice(0, 7), end.slice(0, 7)])) for (const tx of index.months.get(m) || []) {
      const meta = index.metadata.get(tx.id)!
      if (meta.status === 'realizado' || tx.isAdjustment || tx.type === 'transferencia') continue
      if (index.accountById.get(tx.accountId)?.type === 'cartao_credito' || meta.day > end) continue
      items.push({ id: tx.id, date: meta.day < today ? today : meta.day, title: money(tx.amount), sub: `${tx.type === 'receita' ? 'Receber' : 'Pagar'} · ${tx.description}`, hot: tx.type !== 'receita' && daysBetween(today, meta.day) <= 7 })
    }
    for (const inv of index.cardIndex.invoices.values()) {
      if (inv.pending <= 0 || inv.due > end) continue
      if (inv.due < today && inv.due.slice(0, 7) !== today.slice(0, 7)) continue
      items.push({ id: `inv-${inv.cardId}-${inv.due}`, date: inv.due < today ? today : inv.due, title: money(inv.pending / 100), sub: `Vence fatura ${index.accountById.get(inv.cardId)?.name || 'cartão'}`, hot: daysBetween(today, inv.due) <= 7 })
    }
    for (const card of accounts) {
      if (card.type !== 'cartao_credito' || !card.closingDay) continue
      for (const m of new Set([today.slice(0, 7), end.slice(0, 7)])) {
        const last = new Date(Number(m.slice(0, 4)), Number(m.slice(5, 7)), 0).getDate()
        const key = `${m}-${String(Math.min(card.closingDay, last)).padStart(2, '0')}`
        if (key >= today && key <= end) items.push({ id: `close-${card.id}-${key}`, date: key, title: 'Fatura fecha', sub: card.name, hot: false })
      }
    }
    return items.sort((a, b) => a.date.localeCompare(b.date)).slice(0, 3)
  }, [index, accounts])
  return <>
    <Card radius={28} style={[{ padding: 22, alignItems: 'center', gap: 10 }, span(3, undefined, 12)]}>
      <Text style={{ alignSelf: 'flex-start', fontSize: 14, fontWeight: '600', color: P.text2 }}>Renda usada</Text>
      <Ring value={used} size={150} stroke={13} color={used > 1 ? P.down : P.accent} label={`${Math.round(used * 100)}%`} sub={totalIncome > 0 ? 'da renda' : 'sem receitas'} labelScale={0.173} />
      <Text style={{ fontSize: 13, color: P.muted, textAlign: 'center', alignSelf: 'stretch' }}>{left >= 0 ? 'Sobram ' : 'Faltam '}<Text style={{ color: P.text, fontWeight: '700' }}>{money(Math.abs(left))}</Text> até o fim do mês</Text>
    </Card>
    <Card radius={28} style={[{ padding: 22, gap: 12 }, span(4)]}>
      <Text style={{ fontSize: 14, fontWeight: '600', color: P.text2 }}>Para onde foi</Text>
      {categories.top.length === 0 ? <Text style={{ fontSize: 13, color: P.muted }}>Sem despesas neste mês.</Text> :
        <View style={{ gap: 11 }}>{categories.top.map(([label, value], i) => <View key={label}>
          <View style={[s.between, { gap: 8 }]}><Text numberOfLines={1} style={{ fontSize: 13, color: P.text, flex: 1, minWidth: 0 }}>{label}</Text><Text numberOfLines={1} style={{ fontSize: 13, color: P.text2, flexShrink: 0 }}>{money(value)}</Text></View>
          <View style={{ marginTop: 5 }}><Bar value={value / categories.total} color={P.cat[i % P.cat.length]} /></View>
        </View>)}</View>}
    </Card>
    <Card radius={28} style={[{ paddingVertical: 22, paddingHorizontal: wide ? 24 : 20, gap: 14 }, span(7)]}>
      <View style={[s.between, { gap: 8 }]}>
        <Text numberOfLines={1} style={{ fontSize: 14, fontWeight: '600', color: P.text2, flexShrink: 1 }}>Próximos 14 dias</Text>
        <TouchableOpacity accessibilityRole="link" accessibilityLabel="Ver tudo em Horizonte" onPress={() => onNavigate?.('horizonte')}><Text style={[s.link, { color: P.accent }]}>ver tudo</Text></TouchableOpacity>
      </View>
      {upcoming.length === 0 ? <Text style={{ fontSize: 13, color: P.muted }}>Nada previsto para os próximos 14 dias.</Text> :
        <View style={{ flexDirection: wide ? 'row' : 'column', gap: 12 }}>{upcoming.map(item => {
          const n = daysBetween(index.todayKey, item.date)
          return <View key={item.id} style={[s.upItem, item.hot && { borderColor: P.heroLine }]}>
            <Text style={{ fontSize: 12, color: item.hot ? P.accentSoft : P.muted }}>{dayLabel(item.date)}{item.hot && n > 0 ? ` · em ${n} dia${n > 1 ? 's' : ''}` : ''}</Text>
            <Text numberOfLines={1} adjustsFontSizeToFit style={{ fontSize: 15, fontWeight: '700', color: P.text, marginTop: 6 }}>{item.title}</Text>
            <Text numberOfLines={1} style={{ fontSize: 13, color: P.muted }}>{item.sub}</Text>
          </View>
        })}</View>}
    </Card>
  </>
}

function AccountTiles({ accounts, index, month, onNavigate, onAccount }: { accounts: Account[]; index: FinancialIndex; month: string; onNavigate?: Nav; onAccount: (a: Account) => void }) {
  const wide = useBentoWide()
  const { width: winWidth, fontScale } = useWindowDimensions()
  // fonte grande ou tela estreita: uma conta por linha (duas colunas ficariam com ~150dp e estourariam)
  const oneColumn = !wide && (fontScale > 1.15 || winWidth < 340)
  return <>
    <View style={[s.between, span(12), { marginTop: 6, gap: 8 }]}>
      <Text accessibilityRole="header" numberOfLines={1} style={{ flexShrink: 1, fontSize: 16, fontWeight: '700', color: P.text }}>Contas e cartões</Text>
      <TouchableOpacity accessibilityRole="link" accessibilityLabel="Gerenciar contas" onPress={() => onNavigate?.('contas')}><Text style={[s.link, { color: P.accent }]}>gerenciar</Text></TouchableOpacity>
    </View>
    {accounts.length === 0 && <TouchableOpacity accessibilityRole="button" onPress={() => onNavigate?.('contas')} style={span(12)}><Text style={{ color: P.text }}>Cadastre sua primeira conta</Text></TouchableOpacity>}
    {accounts.map(account => {
      const card = account.type === 'cartao_credito'
      const color = account.color || P.accent
      const light = mix(color, '#FFFFFF', 0.5)
      const invoice = index.openInvoiceTotals.get(account.id) || 0
      const debt = index.cardDebt.get(account.id) || 0
      const limit = account.creditLimit || 0
      const balance = index.balances.get(account.id) || 0
      const open = card ? index.cardIndex.invoices.get(`${account.id}:${String(getInvoiceForTx(index.todayKey, account).value).slice(0, 4)}-${String(getInvoiceForTx(index.todayKey, account).value).slice(4)}`) : undefined
      const foot = [debt > invoice ? `de ${money(debt)} com parcelas` : '', limit > 0 ? `limite ${money(limit)}` : ''].filter(Boolean).join(' · ')
      return <TouchableOpacity key={account.id} accessibilityRole="button" accessibilityLabel={card ? `Abrir cartão ${account.name}` : `Ver lançamentos de ${account.name}`} onPress={() => onAccount(account)} style={oneColumn ? span(3, undefined, 12) : span(3)}>
        <Card tint={color} style={{ padding: wide ? 20 : 16, gap: 4, minHeight: wide ? 170 : 148, flex: 1 }}>
          <Text numberOfLines={1} style={{ fontSize: 13, color: light, fontWeight: '600' }}>{account.name}</Text>
          <Text numberOfLines={1} adjustsFontSizeToFit style={{ fontSize: wide ? 26 : 21, fontWeight: '800', color: !card && balance < 0 ? P.downSoft : P.text, marginTop: wide ? 10 : 6 }}>{money(card ? invoice : balance)}</Text>
          <Text numberOfLines={2} style={{ fontSize: 12, color: P.muted }}>{card ? `fatura aberta${open ? ` · vence ${ddmm(open.due)}` : ''}` : TYPE_LABEL[account.type] || account.type}</Text>
          <View style={{ marginTop: 'auto' as any }}>
            {card ? <>
              {limit > 0 && <Bar value={invoice / limit} color={mix(color, '#FFFFFF', 0.3)} height={7} />}
              {!!foot && <Text numberOfLines={2} style={{ fontSize: 11, color: P.muted, marginTop: 6 }}>{foot}</Text>}
            </> : <Spark points={accountSeries(index, account, month)} color={mix(color, '#FFFFFF', 0.25)} height={34} />}
          </View>
        </Card>
      </TouchableOpacity>
    })}
  </>
}

function Extras({ goals, projects, index, onNavigate, onProject, showTx }: { goals: Goal[]; projects: Project[]; index: FinancialIndex; onNavigate?: Nav; onProject: (p: Project) => void; showTx: boolean }) {
  const { accounts } = useStoreContext()
  const wide = useBentoWide()
  const recent = useMemo(() => {
    const out: Transaction[] = []
    const months = [...index.months.keys()].sort().reverse()
    for (const m of months) {
      for (const tx of index.months.get(m)!) {
        const meta = index.metadata.get(tx.id)!
        if (meta.status !== 'realizado' || tx.isAdjustment || tx.type === 'transferencia') continue
        out.push(tx)
      }
      if (out.length >= 3) break
    }
    return out.sort((a, b) => index.metadata.get(b.id)!.time - index.metadata.get(a.id)!.time).slice(0, 3)
  }, [index])
  const dateText = (key: string) => key === addDays(index.todayKey, -1) ? 'ontem' : key === index.todayKey ? 'hoje' : `${key.slice(8, 10)} ${MONTHS[Number(key.slice(5, 7)) - 1]}`
  return <>
    {(goals.length > 0 || projects.length > 0) && <View style={[span(12), { marginTop: 6 }]}>
      <Text accessibilityRole="header" style={{ fontSize: 16, fontWeight: '700', color: P.text }}>Metas e projetos</Text>
    </View>}
    {goals.map(goal => {
      const saved = index.goalAmounts.get(goal.id) || 0
      const progress = goal.targetAmount > 0 ? Math.min(saved / goal.targetAmount, 1) : 0
      const tint = mix(goal.color, '#FFFFFF', 0.5)
      return <TouchableOpacity key={goal.id} accessibilityRole="button" accessibilityLabel={`Gerenciar meta ${goal.name}`} onPress={() => onNavigate?.('metas', goal.id)} style={span(3, undefined, 12)}>
        <Card style={{ padding: 20, flexDirection: 'row', alignItems: 'center', gap: 16, flex: 1 }}>
          <Ring value={progress} size={84} stroke={9} color={goal.color} label={`${Math.round(progress * 100)}%`} labelScale={0.19} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text numberOfLines={1} style={{ fontSize: 13, color: tint, fontWeight: '600' }}>Meta · {goal.name}</Text>
            <Text numberOfLines={1} adjustsFontSizeToFit style={{ fontSize: 18, fontWeight: '700', color: P.text, marginTop: 4 }}>{money(saved)}</Text>
            <Text numberOfLines={1} style={{ fontSize: 12, color: P.muted }}>de {money(goal.targetAmount)}</Text>
            {goal.monthlyContribution > 0 && <Text numberOfLines={1} style={{ fontSize: 12, color: tint, marginTop: 2 }}>+ {money(goal.monthlyContribution)} por mês</Text>}
          </View>
        </Card>
      </TouchableOpacity>
    })}
    {projects.map(project => {
      const stats = index.projects.get(project.id) || EMPTY_PROJECT
      const isGastos = project.kind === 'gastos'
      const pending = Math.max(0, Math.round((stats.spent - stats.realisedSpent) * 100) / 100)
      const progress = project.targetBudget > 0 ? Math.min(stats.spent / project.targetBudget, 1) : 0
      return <TouchableOpacity key={project.id} accessibilityRole="button" accessibilityLabel={`Abrir projeto ${project.name}`} onPress={() => onProject(project)} style={span(3, undefined, 12)}>
        <Card style={{ padding: 20, gap: 8, justifyContent: 'center', flex: 1 }}>
          <Text numberOfLines={1} style={{ fontSize: 13, color: mix(project.color, '#FFFFFF', 0.5), fontWeight: '600' }}>Projeto · {project.name}</Text>
          {/* Original: <Text numberOfLines={2} style={{ fontSize: 18, fontWeight: '700', color: P.text }}>{money(stats.spent)} <Text style={{ fontSize: 13, color: P.muted, fontWeight: '500' }}>de {money(project.targetBudget)}</Text></Text> */}
          {/* Original: <Bar value={progress} color={stats.spent > project.targetBudget ? P.down : project.color} /> */}
          {isGastos ? <>
            <Text numberOfLines={1} adjustsFontSizeToFit style={{ fontSize: 18, fontWeight: '700', color: P.text }}>{money(stats.spent)}</Text>
            <Text numberOfLines={1} style={{ fontSize: 12, color: P.muted }}>{pending > 0 ? `Falta pagar: ${money(pending)}` : 'gasto até agora'}</Text>
          </> : <>
            <Text numberOfLines={2} style={{ fontSize: 18, fontWeight: '700', color: P.text }}>{money(stats.spent)} <Text style={{ fontSize: 13, color: P.muted, fontWeight: '500' }}>de {money(project.targetBudget)}</Text></Text>
            <Bar value={progress} color={stats.spent > project.targetBudget ? P.down : project.color} />
          </>}
        </Card>
      </TouchableOpacity>
    })}
    {showTx && <Card style={[{ paddingVertical: 20, paddingHorizontal: wide ? 22 : 16, gap: 10 }, span(6)]}>
      <View style={s.between}>
        <Text style={{ fontSize: 13, fontWeight: '600', color: P.text2 }}>Últimos lançamentos</Text>
      </View>
      {recent.length === 0 ? <Text style={{ fontSize: 13, color: P.muted }}>Nenhum lançamento realizado ainda.</Text> : recent.map(tx => {
        const inc = tx.type === 'receita'
        const meta = index.metadata.get(tx.id)!
        return <View key={tx.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View style={{ width: 34, height: 34, borderRadius: 12, backgroundColor: inc ? P.upBg : P.downBg, alignItems: 'center', justifyContent: 'center' }}><Ionicons name={inc ? 'arrow-up' : 'arrow-down'} size={16} color={inc ? P.upSoft : P.downSoft} /></View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text numberOfLines={1} style={{ fontSize: 14, fontWeight: '600', color: P.text }}>{tx.description}</Text>
            <Text numberOfLines={1} style={{ fontSize: 12, color: P.muted }}>{dateText(meta.day)} · {accounts.find(a => a.id === tx.accountId)?.name || ''}</Text>
          </View>
          <Text numberOfLines={1} style={{ fontWeight: '700', fontSize: 14, color: inc ? P.upSoft : P.downSoft, flexShrink: 0, maxWidth: '45%' }}>{inc ? '+' : '−'} {money(tx.amount)}</Text>
        </View>
      })}
    </Card>}
  </>
}

export interface SaldosBentoProps {
  index: FinancialIndex; month: string; today: string; accounts: Account[]; projects: Project[]; goals: Goal[]
  show: { balance: boolean; accounts: boolean; projects: boolean; goals: boolean; transactions: boolean }
  onNavigate?: Nav; onProject: (p: Project) => void; onAccount: (a: Account) => void; navigateMonth: (n: number) => void
}

export function SaldosBento({ index, month, today, accounts, projects, goals, show, onNavigate, onProject, onAccount, navigateMonth }: SaldosBentoProps) {
  const summary = index.summary(month)
  const totalExpenses = (Math.round(summary.expense * 100) + Math.round(summary.pendingExpense * 100)) / 100
  return <View style={{ gap: 20 }}>
    <Header month={month} today={today} onPrev={() => navigateMonth(-1)} onNext={() => navigateMonth(1)} />
    <View style={grid()}>
      {show.balance && <>
        <Hero index={index} month={month} summary={summary} totalExpenses={totalExpenses} />
        <Insights index={index} month={month} summary={summary} totalExpenses={totalExpenses} accounts={accounts} onNavigate={onNavigate} />
      </>}
      {show.accounts && <AccountTiles accounts={accounts} index={index} month={month} onNavigate={onNavigate} onAccount={onAccount} />}
      <Extras goals={show.goals ? goals : []} projects={show.projects ? projects : []} index={index} onNavigate={onNavigate} onProject={onProject} showTx={show.transactions} />
    </View>
  </View>
}

const s = StyleSheet.create({
  card: { borderWidth: 1, overflow: 'hidden', minWidth: 0 },
  hero: { borderWidth: 1, borderRadius: 28, padding: 28, overflow: 'hidden', minWidth: 0 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 16, flexWrap: 'wrap' },
  monthPill: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: P.card, borderWidth: 1, borderColor: P.line, borderRadius: 999, padding: 6 },
  round: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  monthText: { fontSize: 18, fontWeight: '700', color: P.text, paddingHorizontal: 10, minWidth: 150, textAlign: 'center' },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: P.card, borderWidth: 1, borderColor: P.line, borderRadius: 999, paddingHorizontal: 16, paddingVertical: 9 },
  avatar: { width: 42, height: 42, borderRadius: 21, backgroundColor: P.line, alignItems: 'center', justifyContent: 'center' },
  mini: { flex: 1, backgroundColor: P.bg, borderWidth: 1, borderColor: P.line, borderRadius: 18, paddingHorizontal: 16, paddingVertical: 14 },
  axis: { fontSize: 12, color: P.muted },
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  link: { fontSize: 13, fontWeight: '600' },
  upItem: { flex: 1, backgroundColor: P.bg, borderWidth: 1, borderColor: P.line, borderRadius: 20, paddingHorizontal: 16, paddingVertical: 14, minWidth: 0 },
})
