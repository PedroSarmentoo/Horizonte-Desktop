// components/screens/ReceberBento.tsx — tela A receber no PC (grade em blocos, protótipo aprovado em 20/12/2026).
import React, { useState } from 'react'
import { View, Text, TouchableOpacity, TextInput } from 'react-native'
import { Account } from '@/constants/types'
import { formatCurrency } from '@/lib/utils'
import { paidOf, pendingOf, Receivable, ReceivablesSummary } from '@/lib/receivables'
import { Bar, GradientBg, P, Pill, Ring, grid, mix, span, useBentoWide } from '../bento'

const MONTHS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']
const dayLabel = (key: string) => `${key.slice(8, 10)} ${MONTHS[Number(key.slice(5, 7)) - 1] || ''}`
const PERSON_COLORS = [P.cat[1], P.cat[2], P.cat[3], P.cat[4], P.cat[0]]

type Receiving = { id: string; amount: string; accountId: string }
export interface ReceberBentoProps {
  list: Receivable[]; summary: ReceivablesSummary; banks: Account[]; receiving: Receiving | null; message: string
  form: { person: string; description: string; amount: string; origin: string }
  setForm: (f: ReceberBentoProps['form']) => void
  setReceiving: (r: Receiving | null) => void
  onAdd: () => void; onConfirm: () => void; onRemove: (r: Receivable) => void
  none: string
}

export function ReceberBento(p: ReceberBentoProps) {
  const { list, summary, banks, receiving, form, setForm, setReceiving, none } = p
  const wide = useBentoWide()
  const [tab, setTab] = useState<'pendentes' | 'recebidos' | 'todos'>('pendentes')
  // Original: const card = { backgroundColor: P.card, borderColor: P.line, borderWidth: 1, borderRadius: 24, padding: wide ? 22 : 18, gap: 10, minWidth: 0, overflow: 'hidden' as const }
  const card = { backgroundColor: P.card, borderColor: P.line, borderWidth: 1, borderRadius: 24, padding: wide ? 22 : 16, gap: 10, minWidth: 0, overflow: 'hidden' as const }
  const lbl = { color: P.muted, fontSize: 13, fontWeight: '600' as const }
  const ratio = summary.original > 0 ? summary.paid / summary.original : 0
  const openCount = list.filter(r => pendingOf(r) > 0).length
  const maxPending = Math.max(0, ...summary.people.map(x => x.pending))
  const rows = list.filter(r => tab === 'todos' || (tab === 'pendentes' ? pendingOf(r) > 0 : pendingOf(r) <= 0))
    .slice().sort((a, b) => a.date.localeCompare(b.date))
  const selected = receiving ? list.find(r => r.id === receiving.id) : undefined
  // Original:
  // const field = (label: string, value: string, onChange: (v: string) => void, flex = 1) => (
  //   <TextInput accessibilityLabel={label} placeholder={label} placeholderTextColor={P.muted} value={value} onChangeText={onChange}
  //     style={{ flex, minWidth: 0, padding: 10, borderRadius: 12, borderWidth: 1, borderColor: P.line, backgroundColor: P.bg, color: P.text, fontSize: 14 } as any} />
  // )
  const field = (label: string, value: string, onChange: (v: string) => void, flex = 1, inRow = true, numeric = false) => (
    <TextInput accessibilityLabel={label} placeholder={label} placeholderTextColor={P.muted} value={value} onChangeText={onChange}
      keyboardType={numeric ? 'decimal-pad' : 'default'}
      style={{ ...(inRow ? { flex } : { alignSelf: 'stretch' as const }), minWidth: 0, minHeight: wide ? undefined : 44, padding: 10, borderRadius: 12, borderWidth: 1, borderColor: P.line, backgroundColor: P.bg, color: P.text, fontSize: 14 } as any} />
  )
  // Original:
  // const btn = (label: string, onPress: () => void, primary = false, shown = label, full = false) => (
  //   <TouchableOpacity accessibilityRole="button" accessibilityLabel={label} onPress={onPress}
  //     style={{ paddingHorizontal: 16, paddingVertical: 10, borderRadius: 14, alignItems: 'center', backgroundColor: primary ? P.accent : P.bg, borderWidth: primary ? 0 : 1, borderColor: P.line, ...(full ? { alignSelf: 'stretch' as const } : {}) }}>
  //     <Text style={{ color: primary ? '#1A0E04' : P.text, fontWeight: '700' }}>{shown}</Text>
  //   </TouchableOpacity>
  // )
  const btn = (label: string, onPress: () => void, primary = false, shown = label, full = false) => (
    <TouchableOpacity accessibilityRole="button" accessibilityLabel={label} onPress={onPress}
      style={{ paddingHorizontal: 16, paddingVertical: 10, minHeight: wide ? undefined : 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: primary ? P.accent : P.bg, borderWidth: primary ? 0 : 1, borderColor: P.line, ...(full ? { alignSelf: 'stretch' as const } : {}) }}>
      <Text numberOfLines={2} style={{ color: primary ? '#1A0E04' : P.text, fontWeight: '700', textAlign: 'center', flexShrink: 1 }}>{shown}</Text>
    </TouchableOpacity>
  )
  // Original:
  // const tabBtn = (id: typeof tab, label: string) => (
  //   <TouchableOpacity key={id} accessibilityRole="button" accessibilityLabel={`Ver ${label}`} accessibilityState={{ selected: tab === id }} onPress={() => setTab(id)}
  //     style={{ paddingHorizontal: 14, paddingVertical: 6, borderRadius: 999, backgroundColor: tab === id ? P.navActive : 'transparent', borderWidth: 1, borderColor: tab === id ? P.navActiveLine : 'transparent' }}>
  //     <Text style={{ color: tab === id ? P.accent : P.muted, fontSize: 13, fontWeight: '600' }}>{label}</Text>
  //   </TouchableOpacity>
  // )
  const tabBtn = (id: typeof tab, label: string) => (
    <TouchableOpacity key={id} accessibilityRole="button" accessibilityLabel={`Ver ${label}`} accessibilityState={{ selected: tab === id }} onPress={() => setTab(id)}
      style={{ paddingHorizontal: wide ? 14 : 12, paddingVertical: wide ? 6 : 8, minHeight: wide ? undefined : 44, justifyContent: 'center', borderRadius: 999, backgroundColor: tab === id ? P.navActive : 'transparent', borderWidth: 1, borderColor: tab === id ? P.navActiveLine : 'transparent' }}>
      <Text numberOfLines={1} style={{ color: tab === id ? P.accent : P.muted, fontSize: 13, fontWeight: '600' }}>{label}</Text>
    </TouchableOpacity>
  )

  return (
    <View style={{ gap: 16 }}>
      <View>
        <Text accessibilityRole="header" style={{ color: P.text, fontSize: wide ? 30 : 26, fontWeight: '800' }}>A receber</Text>
        <Text style={{ color: P.muted, fontSize: 14, marginTop: 2 }}>Quem te deve e quanto já foi recebido. Ao receber, você pode lançar como receita na conta escolhida.</Text>
      </View>
      {!!p.message && <Text accessibilityRole="alert" style={{ color: P.text2, fontSize: 13 }}>{p.message}</Text>}

      <View style={grid()}>
        {/* Hero */}
        <View style={[card, span(5), { borderColor: P.heroLine }]}>
          <GradientBg from={P.heroA} to={P.card} />
          <Text style={[lbl, { color: P.accentSoft }]}>Total a receber</Text>
          {/* Original: <Text accessibilityLabel={`Pendente: ${formatCurrency(summary.pending)}`} numberOfLines={1} adjustsFontSizeToFit style={{ color: P.text, fontSize: wide ? 56 : 40, fontWeight: '800', letterSpacing: -1 }}>{formatCurrency(summary.pending)}</Text> */}
          <Text accessibilityLabel={`Pendente: ${formatCurrency(summary.pending)}`} numberOfLines={1} adjustsFontSizeToFit style={{ color: P.text, fontSize: wide ? 56 : 36, fontWeight: '800', letterSpacing: -1 }}>{formatCurrency(summary.pending)}</Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <Pill color={P.up}>{formatCurrency(summary.paid)} já recebido</Pill>
            {/* Original: <Text style={{ color: P.muted, fontSize: 13 }}>de {formatCurrency(summary.original)}</Text> */}
            <Text style={{ color: P.muted, fontSize: 13, flexShrink: 1 }}>de {formatCurrency(summary.original)}</Text>
          </View>
          <View style={{ marginTop: 12 }}><Bar value={ratio} color={P.accent} height={12} /></View>
          {/* Original:
          <View style={{ flexDirection: 'row', gap: 12, marginTop: 14 }}>
            {([['Cobrado', formatCurrency(summary.original), P.text], ['Recebido', formatCurrency(summary.paid), P.up], ['Em aberto', `${openCount} ${openCount === 1 ? 'cobrança' : 'cobranças'}`, P.text]] as const).map(([l, v, c]) => (
              <View key={l} accessibilityLabel={l === 'Em aberto' ? undefined : `${l}: ${v}`} accessible={l !== 'Em aberto'} style={{ flex: 1, backgroundColor: P.bg + 'AA', borderRadius: 16, padding: 12, minWidth: 0 }}>
                <Text style={{ color: P.muted, fontSize: 12 }}>{l}</Text>
                <Text numberOfLines={1} adjustsFontSizeToFit style={{ color: c, fontSize: wide ? 16 : 14, fontWeight: '800' }}>{v}</Text>
              </View>
            ))}
          </View> */}
          <View style={{ flexDirection: 'row', flexWrap: wide ? 'nowrap' : 'wrap', gap: wide ? 12 : 8, marginTop: 14 }}>
            {([['Cobrado', formatCurrency(summary.original), P.text], ['Recebido', formatCurrency(summary.paid), P.up], ['Em aberto', `${openCount} ${openCount === 1 ? 'cobrança' : 'cobranças'}`, P.text]] as const).map(([l, v, c]) => (
              <View key={l} accessibilityLabel={l === 'Em aberto' ? undefined : `${l}: ${v}`} accessible={l !== 'Em aberto'}
                style={wide ? { flex: 1, backgroundColor: P.bg + 'AA', borderRadius: 16, padding: 12, minWidth: 0 } : { flexGrow: 1, flexShrink: 1, flexBasis: '45%', minWidth: 110, backgroundColor: P.bg + 'AA', borderRadius: 16, padding: 10 }}>
                <Text numberOfLines={1} style={{ color: P.muted, fontSize: 12 }}>{l}</Text>
                <Text numberOfLines={1} adjustsFontSizeToFit style={{ color: c, fontSize: wide ? 16 : 14, fontWeight: '800' }}>{v}</Text>
              </View>
            ))}
          </View>
        </View>

        {/* Por pessoa */}
        <View style={[card, span(4)]}>
          <Text style={lbl}>Por pessoa</Text>
          {summary.people.length === 0 && <Text style={{ color: P.muted, fontSize: 13 }}>Nenhuma cobrança cadastrada.</Text>}
          <View style={{ gap: 14 }}>
            {summary.people.slice(0, 6).map((x, i) => (
              <View key={x.person} accessible accessibilityLabel={`${x.person}: ${x.items} ${x.items === 1 ? 'item' : 'itens'}, pendente ${formatCurrency(x.pending)}`}>
                {/* Original:
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
                  <Text numberOfLines={1} style={{ color: P.text, fontSize: 13, flex: 1 }}>{x.person} <Text style={{ color: P.muted }}>· {x.items} {x.items === 1 ? 'item' : 'itens'}</Text></Text>
                  <Text style={{ color: x.pending > 0 ? P.text2 : P.muted, fontSize: 13 }}>{x.pending > 0 ? formatCurrency(x.pending) : 'Quitado'}</Text>
                </View> */}
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <Text numberOfLines={1} style={{ color: P.text, fontSize: 13, flex: 1, minWidth: 0 }}>{x.person} <Text style={{ color: P.muted }}>· {x.items} {x.items === 1 ? 'item' : 'itens'}</Text></Text>
                  <Text numberOfLines={1} style={{ color: x.pending > 0 ? P.text2 : P.muted, fontSize: 13, flexShrink: 0 }}>{x.pending > 0 ? formatCurrency(x.pending) : 'Quitado'}</Text>
                </View>
                <View style={{ marginTop: 5 }}><Bar value={maxPending > 0 ? x.pending / maxPending : 0} color={PERSON_COLORS[i % PERSON_COLORS.length]} /></View>
              </View>
            ))}
          </View>
        </View>

        {/* Anel */}
        <View style={[card, span(3, undefined, 12), { alignItems: 'center' }]}>
          <Text style={[lbl, { alignSelf: 'flex-start' }]}>Recebido</Text>
          {/* Original: <View style={{ marginTop: 6 }}><Ring value={ratio} size={130} stroke={12} color={P.up} label={`${Math.round(ratio * 100)}%`} /></View> */}
          <View style={{ marginTop: 6 }}><Ring value={ratio} size={wide ? 130 : 116} stroke={12} color={P.up} label={`${Math.round(ratio * 100)}%`} /></View>
          <Text style={{ color: P.muted, fontSize: 13 }}>do combinado</Text>
        </View>

        {/* Linha do tempo */}
        <View style={[card, span(7)]}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <Text style={lbl}>Cobranças</Text>
            {/* Original: <View style={{ flexDirection: 'row', gap: 4 }}>{tabBtn('pendentes', 'Pendentes')}{tabBtn('recebidos', 'Recebidos')}{tabBtn('todos', 'Todos')}</View> */}
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4 }}>{tabBtn('pendentes', 'Pendentes')}{tabBtn('recebidos', 'Recebidos')}{tabBtn('todos', 'Todos')}</View>
          </View>
          {rows.length === 0 && <Text style={{ color: P.muted, fontSize: 13, marginTop: 10 }}>{list.length ? 'Nenhuma cobrança nesta aba.' : 'Nenhuma cobrança cadastrada.'}</Text>}
          <View style={{ marginTop: 10, gap: 4 }}>
            {rows.map(r => {
              const pending = pendingOf(r), done = pending <= 0, partial = !done && paidOf(r) > 0, open = receiving?.id === r.id
              const color = done ? P.up : partial ? P.accentSoft : P.accent
              return (
                /* Original:
                <View key={r.id} style={{ flexDirection: 'row', gap: 14, paddingVertical: 10, borderTopWidth: 1, borderColor: P.line }}>
                  <View style={{ width: 10, height: 10, borderRadius: 5, marginTop: 5, backgroundColor: color }} />
                  <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                      <Text numberOfLines={1} style={{ color: P.text, fontSize: 14, fontWeight: '700', flex: 1 }}>{r.person} · {r.description}</Text>
                      <Pill color={color}>{done ? 'recebido' : partial ? 'parcial' : 'pendente'}</Pill>
                    </View>
                    <Text style={{ color: P.muted, fontSize: 13 }}>{dayLabel(r.date)} · {r.origin ? `${r.origin} · ` : ''}cobrado {formatCurrency(r.amount)} · recebido {formatCurrency(paidOf(r))}{r.notes ? ` · ${r.notes}` : ''}</Text>
                    <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center', marginTop: 6 }}>
                      <Text style={{ color: done ? P.muted : P.text, fontWeight: '800', flex: 1 }}>{done ? 'Quitado' : formatCurrency(pending)}</Text>
                      {pending > 0 && !open && btn(`Receber de ${r.person}: ${r.description}`, () => setReceiving({ id: r.id, amount: pending.toFixed(2).replace('.', ','), accountId: banks[0]?.id || none }), false, 'Receber')}
                      {!open && <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Remover cobrança ${r.description} de ${r.person}`} onPress={() => p.onRemove(r)}
                        style={{ paddingHorizontal: 16, paddingVertical: 10, borderRadius: 14, borderWidth: 1, borderColor: P.down }}><Text style={{ color: P.down, fontWeight: '700' }}>Remover</Text></TouchableOpacity>}
                    </View>
                  </View>
                </View> */
                <View key={r.id} style={{ flexDirection: 'row', gap: wide ? 14 : 10, paddingVertical: 10, borderTopWidth: 1, borderColor: P.line }}>
                  <View style={{ width: 10, height: 10, borderRadius: 5, marginTop: 5, backgroundColor: color, flexShrink: 0 }} />
                  <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: wide ? 'nowrap' : 'wrap' }}>
                      <Text numberOfLines={1} style={{ color: P.text, fontSize: 14, fontWeight: '700', flex: 1, minWidth: 0 }}>{r.person} · {r.description}</Text>
                      <Pill color={color}>{done ? 'recebido' : partial ? 'parcial' : 'pendente'}</Pill>
                    </View>
                    <Text style={{ color: P.muted, fontSize: 13 }}>{dayLabel(r.date)} · {r.origin ? `${r.origin} · ` : ''}cobrado {formatCurrency(r.amount)} · recebido {formatCurrency(paidOf(r))}{r.notes ? ` · ${r.notes}` : ''}</Text>
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center', marginTop: 6 }}>
                      <Text numberOfLines={1} style={{ color: done ? P.muted : P.text, fontWeight: '800', flexGrow: 1, flexShrink: 1, minWidth: 90 }}>{done ? 'Quitado' : formatCurrency(pending)}</Text>
                      {pending > 0 && !open && btn(`Receber de ${r.person}: ${r.description}`, () => setReceiving({ id: r.id, amount: pending.toFixed(2).replace('.', ','), accountId: banks[0]?.id || none }), false, 'Receber')}
                      {!open && <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Remover cobrança ${r.description} de ${r.person}`} onPress={() => p.onRemove(r)}
                        style={{ paddingHorizontal: 16, paddingVertical: 10, minHeight: wide ? undefined : 44, justifyContent: 'center', alignItems: 'center', borderRadius: 14, borderWidth: 1, borderColor: P.down }}><Text style={{ color: P.down, fontWeight: '700' }}>Remover</Text></TouchableOpacity>}
                    </View>
                  </View>
                </View>
              )
            })}
          </View>
        </View>

        {/* Marcar como recebido */}
        <View style={[card, span(5)]}>
          {receiving && selected ? <>
            <Text style={{ color: P.text, fontSize: 15, fontWeight: '700' }}>Marcar como recebido</Text>
            <Text style={{ color: P.muted, fontSize: 13 }}>{selected.person} · {selected.description} · saldo {formatCurrency(pendingOf(selected))}. Escolha em qual conta o dinheiro entrou.</Text>
            {/* Original: <View style={{ flexDirection: 'row', marginTop: 6 }}>{field('Valor recebido', receiving.amount, amount => setReceiving({ ...receiving, amount }))}</View> */}
            <View style={{ flexDirection: 'row', marginTop: 6 }}>{field('Valor recebido', receiving.amount, amount => setReceiving({ ...receiving, amount }), 1, true, true)}</View>
            <View style={{ gap: 10, marginTop: 6 }}>
              {banks.map(a => {
                const on = receiving.accountId === a.id
                return (
                  <TouchableOpacity key={a.id} accessibilityRole="button" accessibilityLabel={`Conta ${a.name}`} accessibilityState={{ selected: on }} onPress={() => setReceiving({ ...receiving, accountId: a.id })}
                    style={{ flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: P.bg, borderWidth: 1, borderColor: on ? P.navActiveLine : P.line, borderRadius: 16, paddingHorizontal: 14, paddingVertical: 12 }}>
                    <View style={{ width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', backgroundColor: mix(P.bg, P.accent, 0.25) }}><Text style={{ color: P.accentSoft, fontWeight: '800' }}>{a.name.charAt(0).toUpperCase()}</Text></View>
                    {/* Original: <Text numberOfLines={1} style={{ color: P.text, fontWeight: '700', flex: 1 }}>{a.name}</Text> */}
                    <Text numberOfLines={1} style={{ color: P.text, fontWeight: '700', flex: 1, minWidth: 0 }}>{a.name}</Text>
                    {on && <Text style={{ color: P.accent }}>●</Text>}
                  </TouchableOpacity>
                )
              })}
              {/* Original:
              <TouchableOpacity accessibilityRole="button" accessibilityLabel="Só abater, sem lançar" accessibilityState={{ selected: receiving.accountId === none }} onPress={() => setReceiving({ ...receiving, accountId: none })}
                style={{ backgroundColor: P.bg, borderWidth: 1, borderColor: receiving.accountId === none ? P.navActiveLine : P.line, borderRadius: 16, paddingHorizontal: 14, paddingVertical: 12 }}> */}
              <TouchableOpacity accessibilityRole="button" accessibilityLabel="Só abater, sem lançar" accessibilityState={{ selected: receiving.accountId === none }} onPress={() => setReceiving({ ...receiving, accountId: none })}
                style={{ backgroundColor: P.bg, borderWidth: 1, borderColor: receiving.accountId === none ? P.navActiveLine : P.line, borderRadius: 16, paddingHorizontal: 14, paddingVertical: 12, minHeight: wide ? undefined : 44, justifyContent: 'center' }}>
                <Text style={{ color: P.text }}>Só abater (sem lançar)</Text>
              </TouchableOpacity>
            </View>
            <View style={{ gap: 8, marginTop: 8 }}>
              {btn('Confirmar recebimento', p.onConfirm, true, `Confirmar recebimento · ${formatCurrency(Number(receiving.amount.replace(/\./g, '').replace(',', '.')) || 0)}`, true)}
              {btn('Cancelar', () => setReceiving(null), false, 'Cancelar', true)}
            </View>
          </> : <>
            <Text style={{ color: P.text, fontSize: 15, fontWeight: '700' }}>Marcar como recebido</Text>
            <Text style={{ color: P.muted, fontSize: 13 }}>Toque em “Receber” numa cobrança para escolher a conta onde o dinheiro entrou.</Text>
          </>}
        </View>

        {/* Nova cobrança */}
        <View style={[card, span(12)]}>
          <Text style={lbl}>Nova cobrança</Text>
          {/* Original:
          <View style={{ flexDirection: wide ? 'row' : 'column', gap: 10, alignItems: wide ? 'center' : 'stretch' }}>
            {field('Pessoa', form.person, person => setForm({ ...form, person }), 2)}
            {field('Descrição', form.description, description => setForm({ ...form, description }), 3)}
            {field('Origem (opcional)', form.origin, origin => setForm({ ...form, origin }), 2)}
            {field('Valor', form.amount, amount => setForm({ ...form, amount }), 1.3)}
            {btn('Adicionar cobrança', p.onAdd, true)}
          </View> */}
          <View style={{ flexDirection: wide ? 'row' : 'column', gap: 10, alignItems: wide ? 'center' : 'stretch' }}>
            {field('Pessoa', form.person, person => setForm({ ...form, person }), 2, wide)}
            {field('Descrição', form.description, description => setForm({ ...form, description }), 3, wide)}
            {field('Origem (opcional)', form.origin, origin => setForm({ ...form, origin }), 2, wide)}
            {field('Valor', form.amount, amount => setForm({ ...form, amount }), 1.3, wide, true)}
            {btn('Adicionar cobrança', p.onAdd, true, 'Adicionar cobrança', !wide)}
          </View>
        </View>
      </View>
    </View>
  )
}
