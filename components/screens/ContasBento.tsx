// components/screens/ContasBento.tsx — tela Contas no PC (protótipo bento aprovado em 20/12/2026).
import React, { useMemo } from 'react'
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { formatCurrency, getInvoiceForTx } from '@/lib/utils'
import { financialDate } from '@/lib/financialDate'
import { FinancialIndex } from '@/lib/financialIndex'
import { Account, Transaction } from '@/constants/types'
import { AreaLine, Bar, GradientBg, P, Ring, Spark, grid, mix, span, useBentoWide } from '../bento'

const money = (v: number) => formatCurrency(v)
const TYPE_LABEL: Record<string, string> = { corrente: 'conta corrente', poupanca: 'poupança', investimento: 'investimento', carteira: 'carteira', vale_alimentacao: 'vale alimentação', vale_refeicao: 'vale refeição' }
const ddmm = (key: string) => key.slice(8, 10) + '/' + key.slice(5, 7)
const daysBetween = (a: string, b: string) => Math.round((financialDate(b).getTime() - financialDate(a).getTime()) / 86400000)
const isCard = (a: Account) => a.type === 'cartao_credito'

function Card({ children, style, tint, radius = 24 }: { children: React.ReactNode; style?: any; tint?: string; radius?: number }) {
  return <View style={[s.card, { borderRadius: radius, backgroundColor: tint ? 'transparent' : P.card, borderColor: tint ? mix(P.card, tint, 0.38) : P.line }, style]}>
    {tint ? <GradientBg from={mix(P.card, tint, 0.28)} to={P.card} radius={radius} /> : null}
    {children}
  </View>
}

function openInvoice(index: FinancialIndex, account: Account) {
  const v = String(getInvoiceForTx(index.todayKey, account).value)
  return index.cardIndex.invoices.get(`${account.id}:${v.slice(0, 4)}-${v.slice(4)}`)
}

/** Saldo diário da conta no mês (realizado). */
function accountSeries(index: FinancialIndex, account: Account, month: string) {
  const days = new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0).getDate()
  const start = `${month}-01`
  const delta = (tx: Transaction) => {
    let d = 0
    if (tx.accountId === account.id) d += tx.type === 'receita' ? tx.amount : -tx.amount
    if (tx.type === 'transferencia' && tx.targetAccountId === account.id) d += tx.amount
    return d
  }
  let sinceStart = 0
  const byDay = new Array(days + 1).fill(0)
  for (const [m, list] of index.months) {
    if (m < month) continue
    for (const tx of list) {
      const meta = index.metadata.get(tx.id)!
      if (meta.status !== 'realizado' || meta.day < start) continue
      const d = delta(tx)
      sinceStart += d
      if (m === month) byDay[Number(meta.day.slice(8, 10))] += d
    }
  }
  let acc = (index.balances.get(account.id) || 0) - sinceStart
  const out: number[] = []
  for (let d = 1; d <= days; d++) { acc += byDay[d]; out.push(acc) }
  return out
}

export interface ContasBentoProps {
  index: FinancialIndex
  accounts: Account[]
  primaryId?: string
  onAdd: () => void
  onEdit: (a: Account) => void
  onDelete: (a: Account) => void
  onSetPrimary: (id: string) => void
}

export function ContasBento({ index, accounts, primaryId, onAdd, onEdit, onDelete, onSetPrimary }: ContasBentoProps) {
  const wide = useBentoWide()
  const month = index.todayKey.slice(0, 7)
  const cash = accounts.filter(a => !isCard(a))
  const cards = accounts.filter(isCard)
  const summary = index.summary(month)
  const total = cash.reduce((sum, a) => sum + (index.balances.get(a.id) || 0), 0)
  const net = summary.income - summary.expense
  const positive = cash.filter(a => (index.balances.get(a.id) || 0) > 0)
  const positiveSum = positive.reduce((sum, a) => sum + (index.balances.get(a.id) || 0), 0)
  const invoices = cards.map(c => ({ card: c, total: index.openInvoiceTotals.get(c.id) || 0, open: openInvoice(index, c) }))
  const invoiceSum = invoices.reduce((sum, i) => sum + i.total, 0)
  const limited = cards.filter(c => (c.creditLimit || 0) > 0)
  const limitSum = limited.reduce((sum, c) => sum + (c.creditLimit || 0), 0)
  const usedSum = limited.reduce((sum, c) => sum + (index.cardDebt.get(c.id) || 0), 0)
  const lines = useMemo(() => cash.slice(0, 3).map(a => ({ account: a, points: accountSeries(index, a, month) })), [index, accounts, month]) // eslint-disable-line react-hooks/exhaustive-deps
  const cardsLabel = `${cards.length} ${cards.length === 1 ? 'cartão' : 'cartões'}`
  const monthName = financialDate(`${month}-01`).toLocaleDateString('pt-BR', { month: 'long' })

  return <View style={{ gap: 20 }}>
    <View style={[s.header, !wide && { flexWrap: 'wrap', gap: 12 }]}>
      <View style={{ flex: 1, minWidth: wide ? 0 : 200 }}>
        <Text accessibilityRole="header" style={{ fontSize: wide ? 26 : 24, fontWeight: '800', color: P.text, letterSpacing: -0.5 }}>Contas</Text>
        <Text style={{ fontSize: 14, color: P.muted }}>{cash.length} conta{cash.length !== 1 ? 's' : ''} · {cardsLabel} · patrimônio líquido {money(total - cards.reduce((sum, c) => sum + (index.cardDebt.get(c.id) || 0), 0))}</Text>
      </View>
    </View>

    <View style={grid()}>
      {/* Hero */}
      <View style={[s.hero, { borderColor: P.heroLine }, span(5, 2), !wide && { padding: 20, borderRadius: 24 }]}>
        <GradientBg from={P.heroA} to={P.card} stop={0.55} radius={28} />
        <Text style={{ fontSize: 14, fontWeight: '600', color: P.accentSoft }}>Patrimônio em contas</Text>
        <Text numberOfLines={1} adjustsFontSizeToFit style={{ fontSize: wide ? 56 : 38, fontWeight: '800', color: total < 0 ? P.downSoft : P.text, letterSpacing: wide ? -1.5 : -1, marginTop: 6 }}>{money(total)}</Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 10, flexWrap: 'wrap' }}>
          <View style={{ backgroundColor: net >= 0 ? P.upBg : P.downBg, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 5 }}>
            <Text style={{ color: net >= 0 ? P.upSoft : P.downSoft, fontWeight: '700', fontSize: 13 }}>{net >= 0 ? '▲' : '▼'} {money(Math.abs(net))} no mês</Text>
          </View>
          <Text style={{ fontSize: 12, color: P.muted }}>{cash.length} conta{cash.length !== 1 ? 's' : ''} · {cardsLabel}</Text>
        </View>
        <View style={{ marginTop: wide ? 26 : 20 }}>
          <Text style={{ fontSize: 12, color: P.muted, marginBottom: 8 }}>Distribuição do saldo</Text>
          <View style={{ flexDirection: 'row', height: 16, gap: 3 }}>
            {positiveSum > 0 ? positive.map(a => <View key={a.id} style={{ flex: Math.max(0.5, ((index.balances.get(a.id) || 0) / positiveSum) * 100), backgroundColor: a.color || P.accent, borderRadius: 99 }} />) : <View style={{ flex: 1, backgroundColor: P.line, borderRadius: 99 }} />}
          </View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 18, marginTop: 12 }}>
            {positive.map(a => <Text key={a.id} numberOfLines={1} style={{ fontSize: 12, color: P.muted, maxWidth: '100%' }}><Text style={{ color: a.color || P.accent }}>● </Text>{a.name} · {Math.round(((index.balances.get(a.id) || 0) / positiveSum) * 100)}%</Text>)}
          </View>
        </View>
        <View style={{ flexDirection: 'row', flexWrap: wide ? 'nowrap' : 'wrap', gap: 12, marginTop: wide ? 34 : 22 }}>
          <View style={s.mini}><Text style={{ fontSize: 12, color: P.muted }}>Entradas no mês</Text><Text numberOfLines={1} adjustsFontSizeToFit style={{ fontSize: wide ? 19 : 16, fontWeight: '700', color: P.upSoft, marginTop: 2 }}>{money(summary.income)}</Text></View>
          <View style={s.mini}><Text style={{ fontSize: 12, color: P.muted }}>Saídas no mês</Text><Text numberOfLines={1} adjustsFontSizeToFit style={{ fontSize: wide ? 19 : 16, fontWeight: '700', color: P.downSoft, marginTop: 2 }}>{money(summary.expense)}</Text></View>
        </View>
      </View>

      {/* Faturas abertas */}
      <Card radius={28} style={[span(4), { padding: 22 }]}>
        <Text style={{ fontSize: 14, fontWeight: '600', color: P.text2 }}>Faturas abertas</Text>
        <Text numberOfLines={1} adjustsFontSizeToFit style={{ fontSize: wide ? 34 : 30, fontWeight: '800', color: P.text, letterSpacing: -1, marginTop: 8 }}>{money(invoiceSum)}</Text>
        <Text style={{ fontSize: 12, color: P.muted }}>{cards.length ? 'fatura em aberto de cada cartão' : 'nenhum cartão cadastrado'}</Text>
        <View style={{ marginTop: 16, gap: 12 }}>
          {invoices.map(({ card, total: t, open }) => <View key={card.id}>
            <View style={s.between}>
              <Text numberOfLines={1} style={{ fontSize: 12, color: P.muted, flex: 1, minWidth: 0 }}>{card.name}{open ? ` · ${ddmm(open.due)}` : ''}</Text>
              <Text numberOfLines={1} style={{ fontSize: 12, color: P.muted, flexShrink: 0 }}>{money(t)}</Text>
            </View>
            <View style={{ marginTop: 5 }}><Bar value={invoiceSum > 0 ? t / invoiceSum : 0} color={card.color || P.accent} /></View>
          </View>)}
        </View>
      </Card>

      {/* Limite usado */}
      <Card radius={28} style={[span(3, undefined, 12), { padding: 22, alignItems: 'center' }]}>
        <Text style={{ fontSize: 14, fontWeight: '600', color: P.text2, alignSelf: 'flex-start' }}>Limite usado</Text>
        <View style={{ marginTop: 10 }}><Ring value={limitSum > 0 ? usedSum / limitSum : 0} size={130} color={P.accent} label={limitSum > 0 ? `${Math.round((usedSum / limitSum) * 100)}%` : '—'} labelScale={0.18} /></View>
        <Text style={{ fontSize: 12, color: P.muted, marginTop: 10, textAlign: 'center' }}>{limitSum > 0 ? `${money(usedSum)} de ${money(limitSum)}` : 'defina o limite dos cartões'}</Text>
      </Card>

      {/* Movimento por conta */}
      <Card radius={28} style={[span(7), { padding: 22 }]}>
        <Text style={{ fontSize: 14, fontWeight: '600', color: P.text2 }}>Movimento por conta · {monthName}</Text>
        <View style={{ marginTop: 10, height: 120 }}>
          {lines.map(({ account, points }, i) => <View key={account.id} style={i === 0 ? undefined : { position: 'absolute', left: 0, right: 0, top: 0 }}>
            <AreaLine points={points} color={account.color || P.accent} height={120} fill={i === 0} />
          </View>)}
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 16, marginTop: 8 }}>
          {lines.map(({ account }) => <Text key={account.id} style={{ fontSize: 12, color: P.muted }}><Text style={{ color: account.color || P.accent }}>● </Text>{account.name}</Text>)}
        </View>
      </Card>

      {/* Contas */}
      <View style={[s.between, span(12), { marginTop: 4 }]}>
        <Text accessibilityRole="header" style={{ fontSize: 16, fontWeight: '700', color: P.text }}>Contas correntes e carteiras</Text>
      </View>
      {cash.map(account => {
        const color = account.color || P.accent
        const light = mix(color, '#FFFFFF', 0.5)
        const balance = index.balances.get(account.id) || 0
        const primary = account.id === primaryId
        return <View key={account.id} style={span(3, undefined, 12)}>
          <Card tint={color} style={{ padding: 20, gap: 4, minHeight: wide ? 190 : 150, flexGrow: 1 }}>
            <View style={s.between}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1, minWidth: 0 }}>
                <Ionicons name={account.icon as any} size={16} color={light} />
                <Text numberOfLines={1} style={{ fontSize: 13, color: light, fontWeight: '600', flexShrink: 1 }}>{account.name}</Text>
              </View>
              <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
                {primary
                  ? <Ionicons name="star" size={17} color={P.accent} />
                  : <TouchableOpacity onPress={() => onSetPrimary(account.id)} hitSlop={12} accessibilityRole="button" accessibilityLabel={`Definir ${account.name} como conta principal`}><Ionicons name="star-outline" size={17} color={P.accent} /></TouchableOpacity>}
                <TouchableOpacity onPress={() => onEdit(account)} hitSlop={12} accessibilityRole="button" accessibilityLabel={`Editar ${account.name}`}><Ionicons name="pencil-outline" size={17} color={P.muted} /></TouchableOpacity>
                <TouchableOpacity onPress={() => onDelete(account)} hitSlop={12} accessibilityRole="button" accessibilityLabel={`Excluir ${account.name}`}><Ionicons name="trash-outline" size={17} color={P.down} /></TouchableOpacity>
              </View>
            </View>
            <Text numberOfLines={1} adjustsFontSizeToFit style={{ fontSize: wide ? 26 : 28, fontWeight: '800', color: balance < 0 ? P.downSoft : P.text, marginTop: 10 }}>{money(balance)}</Text>
            <Text style={{ fontSize: 12, color: P.muted }}>{TYPE_LABEL[account.type] || account.type}{primary ? ' · principal' : ''}</Text>
            <View style={{ marginTop: 'auto' as any }}>
              {balance < 0
                ? <View style={{ alignSelf: 'flex-start', backgroundColor: P.downBg, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 5 }}><Text style={{ color: P.downSoft, fontWeight: '700', fontSize: 13 }}>saldo negativo</Text></View>
                : <Spark points={accountSeries(index, account, month)} color={mix(color, '#FFFFFF', 0.25)} height={34} />}
            </View>
          </Card>
        </View>
      })}
      <TouchableOpacity onPress={onAdd} accessibilityRole="button" accessibilityLabel="Adicionar conta" style={[span(3, undefined, 12), s.dashed, !wide && { minHeight: 90 }]}>
        <Text style={{ fontSize: 30, color: P.accent }}>+</Text>
        <Text style={{ fontSize: 13, fontWeight: '600', color: P.muted }}>Adicionar conta</Text>
      </TouchableOpacity>

      {/* Cartões */}
      {cards.length > 0 && <Text accessibilityRole="header" style={[span(12), { fontSize: 16, fontWeight: '700', color: P.text, marginTop: 4 }]}>Cartões de crédito</Text>}
      {cards.map(card => {
        const color = card.color || P.accent
        const light = mix(color, '#FFFFFF', 0.5)
        const invoice = index.openInvoiceTotals.get(card.id) || 0
        const debt = index.cardDebt.get(card.id) || 0
        const limit = card.creditLimit || 0
        const open = openInvoice(index, card)
        const left = open ? daysBetween(index.todayKey, open.closing) : null
        const closed = left !== null && left < 0
        const pill = left === null ? null : closed ? { t: 'fatura fechada', c: P.upSoft, b: P.upBg } : { t: left === 0 ? 'fecha hoje' : `fecha em ${left} dia${left !== 1 ? 's' : ''}`, c: '#FCD34D', b: '#3D2800' }
        return <View key={card.id} style={span(6)}>
          <Card tint={color} radius={28} style={{ padding: 22, flexGrow: 1 }}>
            <View style={[s.between, !wide && { flexWrap: 'wrap' }]}>
              <View style={{ flex: 1, minWidth: wide ? 0 : 140 }}>
                <Text numberOfLines={1} style={{ fontSize: 14, fontWeight: '700', color: light }}>{card.name}</Text>
                <Text style={{ fontSize: 12, color: P.muted }}>fecha dia {card.closingDay || 25} · vence dia {card.dueDay || 5}</Text>
              </View>
              {pill && <View style={{ backgroundColor: pill.b, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 5, marginRight: wide ? 0 : 'auto' as any }}><Text style={{ color: pill.c, fontWeight: '700', fontSize: 13 }}>{pill.t}</Text></View>}
              <View style={{ flexDirection: 'row', gap: 14, marginLeft: wide ? 14 : 0 }}>
                <TouchableOpacity onPress={() => onEdit(card)} hitSlop={12} accessibilityRole="button" accessibilityLabel={`Editar ${card.name}`}><Ionicons name="pencil-outline" size={17} color={P.muted} /></TouchableOpacity>
                <TouchableOpacity onPress={() => onDelete(card)} hitSlop={12} accessibilityRole="button" accessibilityLabel={`Excluir ${card.name}`}><Ionicons name="trash-outline" size={17} color={P.down} /></TouchableOpacity>
              </View>
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'flex-end', marginTop: 18, flexWrap: wide ? 'nowrap' : 'wrap', columnGap: 12, rowGap: 8 }}>
              <View style={{ flexShrink: 1, minWidth: 0, maxWidth: '100%' }}><Text style={{ fontSize: 12, color: P.muted }}>fatura aberta</Text><Text numberOfLines={1} adjustsFontSizeToFit style={{ fontSize: wide ? 36 : 30, fontWeight: '800', color: P.text, letterSpacing: -1 }}>{money(invoice)}</Text></View>
              <View style={{ marginLeft: 'auto' as any, alignItems: 'flex-end', flexShrink: 0 }}><Text style={{ fontSize: 12, color: P.muted }}>com parcelas</Text><Text numberOfLines={1} style={{ fontWeight: '700', color: P.text }}>{money(debt)}</Text></View>
            </View>
            {limit > 0 ? <>
              <View style={{ marginTop: 16 }}><Bar value={debt / limit} color={mix(color, '#FFFFFF', 0.3)} /></View>
              <View style={[s.between, { marginTop: 6 }, !wide && { flexWrap: 'wrap' }]}><Text style={{ fontSize: 12, color: P.muted, flexShrink: 1 }}>{money(debt)} de {money(limit)}</Text><Text style={{ fontSize: 12, color: P.muted, flexShrink: 1 }}>limite livre {money(Math.max(0, limit - debt))}</Text></View>
            </> : <Text style={{ fontSize: 12, color: P.muted, marginTop: 16 }}>limite não definido</Text>}
          </Card>
        </View>
      })}
    </View>
  </View>
}

const s = StyleSheet.create({
  card: { borderWidth: 1, overflow: 'hidden', minWidth: 0 },
  hero: { borderWidth: 1, borderRadius: 28, padding: 28, overflow: 'hidden', minWidth: 0 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  addBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 999, paddingHorizontal: 20, paddingVertical: 11 },
  mini: { flexGrow: 1, flexShrink: 1, flexBasis: 130, minWidth: 0, backgroundColor: P.bg, borderWidth: 1, borderColor: P.line, borderRadius: 18, paddingHorizontal: 16, paddingVertical: 14 },
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  dashed: { borderWidth: 1, borderStyle: 'dashed', borderColor: P.line, borderRadius: 24, alignItems: 'center', justifyContent: 'center', minHeight: 190, gap: 4 },
})
