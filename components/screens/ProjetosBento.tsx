// components/screens/ProjetosBento.tsx — tela Projetos no PC, seguindo o protótipo Bento aprovado.
import React, { useMemo } from 'react'
import { View, Text, TouchableOpacity } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { Transaction } from '@/constants/types'
import { formatCurrency } from '@/lib/utils'
import { Bar, GradientBg, P, Pill, Ring, grid, mix, span, useBentoWide } from '../bento'

export interface BentoProject {
  // Original: id: string; name: string; color: string; targetBudget: number; active?: boolean; kind?: 'projeto' | 'limite'
  id: string; name: string; color: string; targetBudget: number; active?: boolean; kind?: 'projeto' | 'limite' | 'gastos'
  totalIncome: number; totalSpent: number; available: number; isOverBudget: boolean
  pending?: number
}

const money = (v: number) => formatCurrency(v)
const ddmm = (key: string) => key.slice(8, 10) + '/' + key.slice(5, 7)

type Handlers = { onEdit: (p: any) => void; onDelete: (id: string) => void }

function Actions({ project, onEdit, onDelete }: { project: BentoProject } & Handlers) {
  // Original: <View style={{ flexDirection: 'row', gap: 14, alignItems: 'center' }}> com hitSlop 10 (área 39dp e sobreposição entre botões)
  return <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center', flexShrink: 0 }}>
    <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Editar ${project.name}`} onPress={() => onEdit(project)} hitSlop={{ top: 4, bottom: 4, left: 4, right: 4 }} style={{ minWidth: 36, minHeight: 36, alignItems: 'center', justifyContent: 'center' }}>
      <Ionicons name="pencil-outline" size={19} color={P.muted} />
    </TouchableOpacity>
    <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Excluir ${project.name}`} onPress={() => onDelete(project.id)} hitSlop={{ top: 4, bottom: 4, left: 4, right: 4 }} style={{ minWidth: 36, minHeight: 36, alignItems: 'center', justifyContent: 'center' }}>
      <Ionicons name="trash-outline" size={19} color={P.down} />
    </TouchableOpacity>
  </View>
}

const statusOf = (p: BentoProject) => {
  if (p.active === false) return { label: 'inativo', color: P.muted }
  if (p.kind === 'gastos') return { label: 'só gastos', color: P.muted }
  if (p.isOverBudget) return { label: p.kind === 'limite' ? 'limite estourado' : 'estourou', color: P.down }
  if (p.kind === 'limite') {
    const pct = p.targetBudget > 0 ? p.totalSpent / p.targetBudget : 0
    return pct >= 0.8 ? { label: 'perto do limite', color: P.accent } : { label: 'dentro do limite', color: P.up }
  }
  return { label: 'dentro do orçamento', color: P.up }
}

function categoriesOf(list: Transaction[]): [string, number][] {
  const byTag = new Map<string, number>()
  for (const tx of list) {
    if (tx.type !== 'despesa') continue
    const k = tx.tag || 'Sem categoria'
    byTag.set(k, (byTag.get(k) || 0) + tx.amount)
  }
  return [...byTag].sort((a, b) => b[1] - a[1])
}

function CategoryBar({ categories, max = 5, height = 12, emptyText }: { categories: [string, number][]; max?: number; height?: number; emptyText?: string }) {
  const wide = useBentoWide()
  const total = categories.reduce((t, [, v]) => t + v, 0)
  const items = categories.slice(0, max)
  return <>
    <View style={{ flexDirection: 'row', height, borderRadius: 99, backgroundColor: P.line, overflow: 'hidden', gap: 2 }}>
      {items.map(([label, v], i) => <View key={label} style={{ flex: v, backgroundColor: P.cat[i % P.cat.length] }} />)}
    </View>
    {categories.length === 0
      ? (emptyText ? <Text style={{ color: P.muted, fontSize: 13, marginTop: 8 }}>{emptyText}</Text> : null)
      /* Original: gap: 16 fixo e itens da legenda sem maxWidth/flexShrink/numberOfLines */
      : <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: wide ? 16 : 10, rowGap: wide ? 12 : 6, marginTop: 10 }}>
        {items.map(([label, v], i) => <View key={label} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, maxWidth: '100%' }}>
          <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: P.cat[i % P.cat.length], flexShrink: 0 }} />
          <Text style={{ color: P.text2, fontSize: 12, flexShrink: 1 }} numberOfLines={1}>{label} · {Math.round((v / (total || 1)) * 100)}%</Text>
        </View>)}
      </View>}
  </>
}

function Hero({ project, categories, count, onEdit, onDelete }: { project: BentoProject; categories: [string, number][]; count: number } & Handlers) {
  const wide = useBentoWide()
  const gastos = project.kind === 'gastos'
  const pending = project.pending || 0
  const pct = project.targetBudget > 0 ? project.totalSpent / project.targetBudget : 0
  const st = statusOf(project)
  const eyebrow = gastos ? 'Controle de gastos em destaque' : project.kind === 'limite' ? 'Orçamento limite em destaque' : 'Projeto em destaque'
  // Original: const total = categories.reduce((t, [, v]) => t + v, 0)
  return <View style={[{ borderRadius: 24, borderWidth: 1, borderColor: mix(project.color, P.card, 0.7), padding: wide ? 24 : 16, overflow: 'hidden', minWidth: 0 }, span(7, 2)]} testID="projetos-hero">
    <GradientBg from={mix(P.card, project.color, 0.22)} to={P.card} />
    {/* Original: sempre em linha única (flexDirection: 'row') com Pill + Actions à direita, o que esmagava o título no celular com fontScale alto */}
    {wide ? (
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
        <View style={{ flex: 1, minWidth: 0 }}>
          {/* Original: <Text style={{ color: project.color, fontSize: 12, fontWeight: '700' }}>{project.kind === 'limite' ? 'Orçamento limite em destaque' : 'Projeto em destaque'}</Text> */}
          <Text style={{ color: project.color, fontSize: 12, fontWeight: '700' }}>{eyebrow}</Text>
          <Text style={{ color: P.text, fontSize: 30, fontWeight: '800', marginTop: 6 }} numberOfLines={1}>{project.name}</Text>
        </View>
        <View style={{ alignItems: 'flex-end', gap: 10, flexShrink: 0 }}><Pill color={st.color}>{st.label}</Pill><Actions project={project} onEdit={onEdit} onDelete={onDelete} /></View>
      </View>
    ) : (
      <View style={{ gap: 8, minWidth: 0 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          {/* Original: <Text style={{ color: project.color, fontSize: 12, fontWeight: '700', flex: 1, minWidth: 0 }} numberOfLines={2}>{project.kind === 'limite' ? 'Orçamento limite em destaque' : 'Projeto em destaque'}</Text> */}
          <Text style={{ color: project.color, fontSize: 12, fontWeight: '700', flex: 1, minWidth: 0 }} numberOfLines={2}>{eyebrow}</Text>
          <Actions project={project} onEdit={onEdit} onDelete={onDelete} />
        </View>
        <Text style={{ color: P.text, fontSize: 22, fontWeight: '800' }} numberOfLines={2}>{project.name}</Text>
        <Pill color={st.color}>{st.label}</Pill>
      </View>
    )}
    {/* Original: flexWrap: 'wrap' também em column e Ring size={wide ? 170 : 150} */}
    <View style={{ flexDirection: wide ? 'row' : 'column', alignItems: 'center', gap: wide ? 34 : 16, marginTop: wide ? 26 : 18, flexWrap: wide ? 'wrap' : 'nowrap' }}>
      {/* Original: <Ring value={Math.min(pct, 1)} size={wide ? 170 : 140} stroke={14} color={project.isOverBudget ? P.down : project.color} label={`${Math.round(pct * 100)}%`} labelScale={0.19} /> */}
      {!gastos && <Ring value={Math.min(pct, 1)} size={wide ? 170 : 140} stroke={14} color={project.isOverBudget ? P.down : project.color} label={`${Math.round(pct * 100)}%`} labelScale={0.19} />}
      {/* Original: wide ? { flex: 1, minWidth: 220 } : { alignSelf: 'stretch' } */}
      <View style={wide ? { flex: 1, minWidth: 220 } : { alignSelf: 'stretch', minWidth: 0 }}>
        <Text style={{ color: P.muted, fontSize: 13 }}>gasto até agora</Text>
        {/* Original: fontSize: wide ? 40 : 34 sem minimumFontScale */}
        <Text style={{ color: P.text, fontSize: wide ? 40 : 28, fontWeight: '800' }} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>{money(project.totalSpent)}</Text>
        {/* Original: <Text style={{ color: P.muted, fontSize: 13 }}>de {money(project.targetBudget)} de {project.kind === 'limite' ? 'limite' : 'orçamento'}</Text> */}
        {!gastos && <Text style={{ color: P.muted, fontSize: 13 }}>de {money(project.targetBudget)} de {project.kind === 'limite' ? 'limite' : 'orçamento'}</Text>}
        {/* Original: mini-cards com minWidth 120/100 fixos, sem flexGrow/flexShrink/maxWidth e valores sem numberOfLines */}
        <View style={{ flexDirection: 'row', gap: wide ? 12 : 10, marginTop: wide ? 20 : 16, flexWrap: 'wrap' }}>
          {/* Original: mini-card Restante sempre renderizado */}
          {!gastos && <View style={{ backgroundColor: P.bg, borderWidth: 1, borderColor: P.line, borderRadius: 16, padding: 12, minWidth: wide ? 120 : 110, flexGrow: wide ? 0 : 1, flexShrink: 1, maxWidth: '100%' }}>
            <Text style={{ color: P.muted, fontSize: 12 }} numberOfLines={1}>{project.targetBudget - project.totalSpent < 0 ? 'Acima do limite' : 'Restante'}</Text>
            <Text style={{ color: project.targetBudget - project.totalSpent < 0 ? P.down : P.text, fontSize: 17, fontWeight: '800' }} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>{money(Math.abs(project.targetBudget - project.totalSpent))}</Text>
          </View>}
          <View style={{ backgroundColor: P.bg, borderWidth: 1, borderColor: P.line, borderRadius: 16, padding: 12, minWidth: wide ? 100 : 96, flexGrow: wide ? 0 : 1, flexShrink: 1, maxWidth: '100%' }}>
            <Text style={{ color: P.muted, fontSize: 12 }} numberOfLines={1}>Lançamentos</Text>
            <Text style={{ color: P.text, fontSize: 17, fontWeight: '800' }} numberOfLines={1}>{count}</Text>
          </View>
          {gastos && pending > 0 && <View style={{ backgroundColor: P.bg, borderWidth: 1, borderColor: P.line, borderRadius: 16, padding: 12, minWidth: wide ? 120 : 110, flexGrow: wide ? 0 : 1, flexShrink: 1, maxWidth: '100%' }}>
            <Text style={{ color: P.muted, fontSize: 12 }} numberOfLines={1}>Falta pagar</Text>
            <Text style={{ color: P.text, fontSize: 17, fontWeight: '800' }} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>{money(pending)}</Text>
          </View>}
          {/* Original: {project.kind !== 'limite' && <View ... */}
          {!gastos && project.kind !== 'limite' && <View style={{ backgroundColor: P.bg, borderWidth: 1, borderColor: P.line, borderRadius: 16, padding: 12, minWidth: wide ? 100 : 110, flexGrow: wide ? 0 : 1, flexShrink: 1, maxWidth: '100%' }}>
            <Text style={{ color: P.muted, fontSize: 12 }} numberOfLines={1}>Juntei</Text>
            <Text style={{ color: P.up, fontSize: 17, fontWeight: '800' }} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>{money(project.totalIncome)}</Text>
          </View>}
        </View>
      </View>
    </View>
    <View style={{ marginTop: wide ? 26 : 20 }}>
      <Text style={{ color: P.muted, fontSize: 13, marginBottom: 8 }}>Gasto por categoria</Text>
      {/* Original: barra segmentada e legenda inline em Hero (extraídas para CategoryBar) */}
      <CategoryBar categories={categories} emptyText="Nenhum gasto vinculado ainda — vincule lançamentos ao criar um novo lançamento." />
    </View>
  </View>
}

// Original: function SmallCard({ project, cols = 5, onEdit, onDelete }: { project: BentoProject; cols?: number } & Handlers) {
function SmallCard({ project, categories = [], count = 0, cols = 5, onEdit, onDelete }: { project: BentoProject; categories?: [string, number][]; count?: number; cols?: number } & Handlers) {
  const wide = useBentoWide()
  const gastos = project.kind === 'gastos'
  const pending = project.pending || 0
  const pct = project.targetBudget > 0 ? project.totalSpent / project.targetBudget : 0
  const st = statusOf(project)
  // Original: const base = project.active === false ? P.muted : project.isOverBudget ? P.down : project.color
  const base = project.active === false ? P.muted : !gastos && project.isOverBudget ? P.down : project.color
  const limite = project.kind === 'limite'
  const countLabel = count === 0 ? 'Nenhum lançamento' : count === 1 ? '1 lançamento' : `${count} lançamentos`
  const footerText = gastos
    ? (pending > 0 ? `Falta pagar: ${money(pending)}` : project.totalSpent > 0 ? 'Tudo pago' : '')
    : (limite ? (project.isOverBudget ? `Acima do limite: ${money(project.totalSpent - project.targetBudget)}` : `Resta: ${money(project.targetBudget - project.totalSpent)}`) : `Disponível: ${money(project.available)}`)
  // Original: padding: 22 fixo, cabeçalho sem flexWrap/minWidth:0, valor fontSize 28 sem minimumFontScale, rodapé sem gap nem flex:1/flexShrink:1
  return <View style={[{ borderRadius: 24, borderWidth: 1, borderColor: mix(base, P.card, 0.65), padding: wide ? 22 : 16, overflow: 'hidden', minWidth: 0, opacity: project.active === false ? 0.7 : 1 }, span(cols)]}>
    <GradientBg from={mix(P.card, base, 0.2)} to={P.card} />
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: wide ? 10 : 8, flexWrap: wide ? 'nowrap' : 'wrap' }}>
      <Text style={{ color: mix(base, '#FFFFFF', 0.45), fontSize: 15, fontWeight: '700', flex: 1, minWidth: wide ? 0 : 120, flexShrink: 1 }} numberOfLines={wide ? 1 : 2}>{project.name}</Text>
      <Pill color={st.color}>{st.label}</Pill>
    </View>
    <Text style={{ color: P.text, fontSize: wide ? 32 : 24, fontWeight: '800', marginTop: 12 }} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.65}>{money(project.totalSpent)}</Text>
    {/* Original: <Text style={{ color: P.muted, fontSize: 13 }}>{limite ? 'limite de' : 'de'} {money(project.targetBudget)} · {Math.round(pct * 100)}%</Text> */}
    <Text style={{ color: P.muted, fontSize: 13 }}>{gastos ? countLabel : `${limite ? 'limite de' : 'de'} ${money(project.targetBudget)} · ${Math.round(pct * 100)}%`}</Text>
    {/* Original: <View style={{ marginTop: 14 }}><Bar value={Math.min(pct, 1)} color={base} height={10} /></View> */}
    {gastos
      ? (categories.length > 0 && <View style={{ marginTop: 14 }}><CategoryBar categories={categories} max={3} height={10} /></View>)
      : <View style={{ marginTop: 14 }}><Bar value={Math.min(pct, 1)} color={base} height={10} /></View>}
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10, marginTop: 14 }}>
      {/* Original: <Text style={{ color: limite && project.isOverBudget ? P.down : P.muted, fontSize: 12, flex: 1, minWidth: 0, flexShrink: 1 }} numberOfLines={2}>{limite ? (project.isOverBudget ? `Acima do limite: ${money(project.totalSpent - project.targetBudget)}` : `Resta: ${money(project.targetBudget - project.totalSpent)}`) : `Disponível: ${money(project.available)}`}</Text> */}
      <Text style={{ color: limite && project.isOverBudget ? P.down : P.muted, fontSize: 12, flex: 1, minWidth: 0, flexShrink: 1 }} numberOfLines={2}>{footerText}</Text>
      <Actions project={project} onEdit={onEdit} onDelete={onDelete} />
    </View>
  </View>
}

export function ProjetosBento({ projects, transactions, onEdit, onDelete }: { projects: BentoProject[]; transactions: Transaction[] } & Handlers) {
  const wide = useBentoWide()
  const featured = useMemo(() => projects.find(p => p.active !== false) || projects[0], [projects])
  const others = projects.filter(p => p.id !== featured?.id)
  const byProject = useMemo(() => {
    const ids = new Set(projects.map(p => p.id))
    const map = new Map<string, Transaction[]>()
    for (const tx of transactions) {
      if (!tx.projectId || !ids.has(tx.projectId)) continue
      const list = map.get(tx.projectId) || []
      list.push(tx); map.set(tx.projectId, list)
    }
    return map
  }, [projects, transactions])
  // Original: cálculo inline de byTag em useMemo (extraído para categoriesOf)
  const categories = useMemo(() => categoriesOf(featured ? byProject.get(featured.id) || [] : []), [featured, byProject])
  const recent = useMemo(() => {
    const all: Transaction[] = []
    byProject.forEach(l => all.push(...l))
    return all.sort((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id)).slice(0, 6)
  }, [byProject])
  const nameOf = (id?: string) => projects.find(p => p.id === id)?.name || ''
  if (!featured) return null
  return <View style={grid()}>
    <Hero project={featured} categories={categories} count={(byProject.get(featured.id) || []).length} onEdit={onEdit} onDelete={onDelete} />
    {/* Original: {others.slice(0, 2).map(p => <SmallCard key={p.id} project={p} onEdit={onEdit} onDelete={onDelete} />)} */}
    {others.slice(0, 2).map(p => { const list = byProject.get(p.id) || []; return <SmallCard key={p.id} project={p} categories={p.kind === 'gastos' ? categoriesOf(list) : []} count={list.length} onEdit={onEdit} onDelete={onDelete} /> })}
    {/* Original: {others.slice(2).map(p => <SmallCard key={p.id} cols={6} project={p} onEdit={onEdit} onDelete={onDelete} />)} */}
    {others.slice(2).map(p => { const list = byProject.get(p.id) || []; return <SmallCard key={p.id} cols={6} project={p} categories={p.kind === 'gastos' ? categoriesOf(list) : []} count={list.length} onEdit={onEdit} onDelete={onDelete} /> })}
    {/* Original: padding: 22 fixo, ícone sem allowFontScaling={false}/flexShrink:0, coluna central sem minWidth:0, subtítulo sem numberOfLines, valor sem flexShrink:0/numberOfLines */}
    <View style={[{ backgroundColor: P.card, borderWidth: 1, borderColor: P.line, borderRadius: 24, padding: wide ? 22 : 16, minWidth: 0 }, span(12)]}>
      <Text style={{ color: P.text, fontSize: 15, fontWeight: '700' }}>Últimos lançamentos dos projetos</Text>
      {recent.length === 0 ? <Text style={{ color: P.muted, fontSize: 13, marginTop: 10 }}>Nenhum lançamento vinculado a projetos.</Text> :
        <View style={{ marginTop: 8 }}>{recent.map(tx => {
          const inc = tx.type === 'receita'
          const c = inc ? P.up : P.down
          return <View key={tx.id} style={{ flexDirection: 'row', alignItems: 'center', gap: wide ? 14 : 10, paddingVertical: 12, borderTopWidth: 1, borderTopColor: P.line }}>
            <View style={{ width: 38, height: 38, borderRadius: 19, backgroundColor: inc ? P.upBg : P.downBg, alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
              <Text allowFontScaling={false} style={{ color: c, fontWeight: '800', fontSize: 16 }}>{inc ? '↑' : '↓'}</Text>
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={{ color: P.text, fontWeight: '700', fontSize: 14 }} numberOfLines={1}>{tx.description}</Text>
              <Text style={{ color: P.muted, fontSize: 12 }} numberOfLines={1}>{nameOf(tx.projectId)} · {ddmm(tx.date)}</Text>
            </View>
            <Text style={{ color: c, fontWeight: '800', fontSize: 14, flexShrink: 0 }} numberOfLines={1}>{inc ? '+' : '−'} {money(tx.amount)}</Text>
          </View>
        })}</View>}
    </View>
  </View>
}
