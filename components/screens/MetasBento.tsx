// components/screens/MetasBento.tsx — tela Metas no PC (grade em blocos), conforme protótipo aprovado.
import React from 'react'
import { View, Text, TouchableOpacity, useWindowDimensions } from 'react-native'
// Original: import { View, Text, TouchableOpacity } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { Goal } from '@/constants/types'
import { formatCurrency } from '@/lib/utils'
import { goalForecast } from '@/lib/financialDate'
import { AreaLine, GradientBg, P, Pill, Ring, grid, mix, span, useBentoWide } from '../bento'

const money = (v: number) => formatCurrency(v)
const card = { backgroundColor: P.card, borderColor: P.line, borderWidth: 1, borderRadius: 24, padding: 22, minWidth: 0, overflow: 'hidden' as const }

type Props = {
  goals: Goal[]
  getSaved: (id: string) => number
  today: Date
  onNew: () => void
  onEdit: (goal: Goal) => void
  onDelete: (id: string) => void
}

function Actions({ goal, onEdit, onDelete, wide }: { goal: Goal; onEdit: Props['onEdit']; onDelete: Props['onDelete']; wide?: boolean }) {
  // Original: <View style={{ flexDirection: 'row', gap: 14 }}> com hitSlop={10} (38dp e áreas sobrepostas no celular)
  const btnStyle = wide ? undefined : { minWidth: 44, minHeight: 44, alignItems: 'center' as const, justifyContent: 'center' as const }
  return <View style={{ flexDirection: 'row', gap: wide ? 14 : 4, flexShrink: 0 }}>
    <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Editar meta ${goal.name}`} onPress={() => onEdit(goal)} hitSlop={wide ? 10 : 4} style={btnStyle}><Ionicons name="pencil-outline" size={18} color={P.accent} /></TouchableOpacity>
    <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Excluir meta ${goal.name}`} onPress={() => onDelete(goal.id)} hitSlop={wide ? 10 : 4} style={btnStyle}><Ionicons name="trash-outline" size={18} color={P.down} /></TouchableOpacity>
  </View>
}

export function MetasBento({ goals, getSaved, today, onNew, onEdit, onDelete }: Props) {
  const wide = useBentoWide()
  const { fontScale } = useWindowDimensions()
  const ringFontDiv = Math.min(Math.max(1, fontScale), 1.8)
  const info = (g: Goal) => {
    const saved = getSaved(g.id)
    const remaining = Math.max(0, g.targetAmount - saved)
    const pct = g.targetAmount > 0 ? Math.min(1, Math.max(0, saved / g.targetAmount)) : 0
    return { saved, remaining, pct }
  }
  const main = goals.find(g => info(g).remaining > 0) || goals[0]
  const others = goals.filter(g => g.id !== main.id)
  const m = info(main)
  const months = main.monthlyContribution > 0 ? Math.ceil(m.remaining / main.monthlyContribution) : 0
  const color = main.color

  // Curva: 6 meses de histórico estimado (sólido) + projeção até a meta (tracejado).
  const past = 6, future = Math.max(1, Math.min(months, 24))
  const points: number[] = []
  for (let k = past; k >= 1; k--) points.push(Math.max(0, m.saved - main.monthlyContribution * k))
  points.push(m.saved)
  for (let k = 1; k <= future; k++) points.push(Math.min(main.targetAmount, m.saved + main.monthlyContribution * k))

  const base = main.monthlyContribution
  const scen = base > 0 ? [Math.max(10, Math.round(base * 0.6 / 10) * 10), base, Math.round(base * 1.6 / 10) * 10] : []

  return <View style={grid()}>
    {/* Original: !wide && { padding: 18 } */}
    <View style={[card, span(8), { backgroundColor: P.heroA, borderColor: P.heroLine, gap: 0 }, !wide && { padding: 16 }]} testID="metas-principal">
      <GradientBg from={mix(color, '#000000', 0.78)} to={P.card} />
      {wide ? (
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={{ color: P.accentSoft, fontSize: 12, fontWeight: '700' }}>Meta principal</Text>
            <Text style={{ color: P.text, fontSize: 30, fontWeight: '800', marginTop: 6 }} numberOfLines={1}>{main.name}</Text>
          </View>
          <View style={{ alignItems: 'flex-end', gap: 10 }}>
            <Pill color={P.up}>{m.remaining <= 0 ? 'Concluída' : `previsão: ${goalForecast(m.remaining, main.monthlyContribution, today)}`}</Pill>
            <Actions goal={main} onEdit={onEdit} onDelete={onDelete} wide />
          </View>
        </View>
      ) : (
        /* Mobile: empilha nome e pílula para não esmagar título em 360dp / fontScale até 2 (Original: sempre row com Pill à direita) */
        <View style={{ gap: 8 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
            <Text style={{ color: P.accentSoft, fontSize: 12, fontWeight: '700', flexShrink: 1 }}>Meta principal</Text>
            <Actions goal={main} onEdit={onEdit} onDelete={onDelete} />
          </View>
          <Text style={{ color: P.text, fontSize: 24, fontWeight: '800' }} numberOfLines={2}>{main.name}</Text>
          <View style={{ maxWidth: '100%' }}>
            <Pill color={P.up}>{m.remaining <= 0 ? 'Concluída' : `previsão: ${goalForecast(m.remaining, main.monthlyContribution, today)}`}</Pill>
          </View>
        </View>
      )}
      <View style={{ flexDirection: wide ? 'row' : 'column', alignItems: 'center', gap: wide ? 34 : 18, marginTop: 22 }}>
        {/* Original: size={wide ? 190 : 150} labelScale={0.2} */}
        <Ring value={m.pct} size={wide ? 190 : 144} stroke={wide ? 15 : 13} color={color} label={`${Math.round(m.pct * 100)}%`} labelScale={wide ? 0.2 : 0.2 / ringFontDiv} />
        {/* Original: style={wide ? { flex: 1 } : { alignSelf: 'stretch' }} */}
        <View style={wide ? { flex: 1, minWidth: 0 } : { alignSelf: 'stretch', minWidth: 0 }}>
          <Text style={{ color: P.muted, fontSize: 13 }}>guardado</Text>
          {/* Original: sem maxFontSizeMultiplier */}
          <Text style={{ color: P.text, fontSize: wide ? 46 : 36, fontWeight: '800' }} numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.35}>{money(m.saved)}</Text>
          <Text style={{ color: P.muted, fontSize: 13, flexShrink: 1 }}>de {money(main.targetAmount)} · faltam {money(m.remaining)}</Text>
          <View style={{ flexDirection: 'row', gap: 12, marginTop: 18, flexWrap: 'wrap' }}>
            {/* Original: chips sem flexGrow/flexShrink/minWidth e valores sem numberOfLines */}
            <View style={[{ backgroundColor: P.bg, borderColor: P.line, borderWidth: 1, borderRadius: 16, paddingHorizontal: 14, paddingVertical: 10 }, !wide && { flexGrow: 1, flexShrink: 1, minWidth: 0, maxWidth: '100%' }]}>
              <Text style={{ color: P.muted, fontSize: 12 }} numberOfLines={2}>Aporte mensal</Text>
              <Text style={{ color: P.upSoft, fontWeight: '800', fontSize: 16 }} numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.4}>+ {money(main.monthlyContribution)}</Text>
            </View>
            <View style={[{ backgroundColor: P.bg, borderColor: P.line, borderWidth: 1, borderRadius: 16, paddingHorizontal: 14, paddingVertical: 10 }, !wide && { flexGrow: 1, flexShrink: 1, minWidth: 0, maxWidth: '100%' }]}>
              <Text style={{ color: P.muted, fontSize: 12 }} numberOfLines={2}>Meses restantes</Text>
              <Text style={{ color: P.text, fontWeight: '800', fontSize: 16 }} numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.4}>{m.remaining <= 0 ? 0 : main.monthlyContribution > 0 ? months : '—'}</Text>
            </View>
          </View>
        </View>
      </View>
      <View style={{ marginTop: 18 }}><AreaLine points={points} solidUntil={past} color={color} projColor={mix(color, '#FFFFFF', 0.4)} height={70} fill={false} bg={P.card} /></View>
    </View>

    {/* Original: style={[card, span(4)]} */}
    <View style={[card, span(4), !wide && { padding: 16 }]} testID="metas-simular">
      <Text style={{ color: P.text, fontSize: 15, fontWeight: '700' }}>Simular aporte</Text>
      <Text style={{ color: P.muted, fontSize: 13, marginTop: 2 }}>Veja quando você chega com outro valor</Text>
      <View style={{ gap: 10, marginTop: 16 }}>
        {scen.length === 0 || m.remaining <= 0 ? <Text style={{ color: P.muted, fontSize: 13 }}>{m.remaining <= 0 ? 'Meta concluída.' : 'Defina um aporte mensal para simular.'}</Text> : scen.map((v, i) => {
          const cur = v === base && i === 1
          /* Original: flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' sem gap/flexWrap/flexShrink */
          return <View key={i} style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', columnGap: 10, rowGap: 4, borderRadius: 16, borderWidth: 1, paddingHorizontal: 14, paddingVertical: 12, borderColor: cur ? P.navActiveLine : P.line, backgroundColor: cur ? P.navActive : P.bg }}>
            <Text style={{ color: cur ? P.accentSoft : P.muted, fontSize: 12, flexShrink: 1, minWidth: 0 }} numberOfLines={2}>{money(v)} / mês{cur ? ' · atual' : ''}</Text>
            <Text style={{ color: P.text, fontWeight: '800', flexShrink: 1 }} numberOfLines={1} maxFontSizeMultiplier={1.4}>{goalForecast(m.remaining, v, today)}</Text>
          </View>
        })}
      </View>
    </View>

    {others.map(g => {
      const i = info(g)
      /* Original: sempre flexDirection: 'row' com Ring size=84 ao lado do título+Actions */
      return wide ? (
        <View key={g.id} style={[card, span(4), { flexDirection: 'row', alignItems: 'center', gap: 16 }]}>
          <Ring value={i.pct} size={84} stroke={9} color={g.color} label={`${Math.round(i.pct * 100)}%`} labelScale={0.19} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
              <Text style={{ color: g.color, fontSize: 13, fontWeight: '600', flexShrink: 1 }} numberOfLines={1}>Meta · {g.name}</Text>
              <Actions goal={g} onEdit={onEdit} onDelete={onDelete} wide />
            </View>
            <Text style={{ color: P.text, fontSize: 18, fontWeight: '700', marginTop: 3 }} numberOfLines={1}>{money(i.saved)}</Text>
            <Text style={{ color: P.muted, fontSize: 12 }} numberOfLines={2}>de {money(g.targetAmount)} · + {money(g.monthlyContribution)}/mês · {i.remaining <= 0 ? 'Concluída' : `previsão ${goalForecast(i.remaining, g.monthlyContribution, today)}`}</Text>
          </View>
        </View>
      ) : (
        <View key={g.id} style={[card, span(4), { padding: 16, gap: 12 }]}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
            <Text style={{ color: g.color, fontSize: 13, fontWeight: '600', flex: 1, minWidth: 0 }} numberOfLines={2}>Meta · {g.name}</Text>
            <Actions goal={g} onEdit={onEdit} onDelete={onDelete} />
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
            <Ring value={i.pct} size={72} stroke={8} color={g.color} label={`${Math.round(i.pct * 100)}%`} labelScale={0.19 / ringFontDiv} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={{ color: P.text, fontSize: 18, fontWeight: '700' }} numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.4}>{money(i.saved)}</Text>
              <Text style={{ color: P.muted, fontSize: 12, marginTop: 2 }} numberOfLines={3}>de {money(g.targetAmount)} · + {money(g.monthlyContribution)}/mês · {i.remaining <= 0 ? 'Concluída' : `previsão ${goalForecast(i.remaining, g.monthlyContribution, today)}`}</Text>
            </View>
          </View>
        </View>
      )
    })}

    {/* Original: style={[card, span(4), { borderStyle: 'dashed', alignItems: 'center', justifyContent: 'center', minHeight: 120 }]} */}
    <TouchableOpacity accessibilityRole="button" accessibilityLabel="Criar nova meta" onPress={onNew} style={[card, span(4), !wide && { padding: 16 }, { borderStyle: 'dashed', alignItems: 'center', justifyContent: 'center', minHeight: 120 }]}>
      <Text style={{ color: P.accent, fontSize: 28 }}>+</Text>
      <Text style={{ color: P.muted, fontSize: 13, fontWeight: '600', textAlign: 'center' }}>Criar nova meta</Text>
    </TouchableOpacity>
  </View>
}
