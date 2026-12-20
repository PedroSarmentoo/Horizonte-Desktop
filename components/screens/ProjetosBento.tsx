// components/screens/ProjetosBento.tsx — tela Projetos no PC, seguindo o protótipo Bento aprovado.
import React, { useMemo } from 'react'
import { View, Text, TouchableOpacity } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { Transaction } from '@/constants/types'
import { formatCurrency } from '@/lib/utils'
import { Bar, GradientBg, P, Pill, Ring, grid, mix, span, useBentoWide } from '../bento'

export interface BentoProject {
  id: string; name: string; color: string; targetBudget: number; active?: boolean; kind?: 'projeto' | 'limite'
  totalIncome: number; totalSpent: number; available: number; isOverBudget: boolean
}

const money = (v: number) => formatCurrency(v)
const ddmm = (key: string) => key.slice(8, 10) + '/' + key.slice(5, 7)

type Handlers = { onEdit: (p: any) => void; onDelete: (id: string) => void }

function Actions({ project, onEdit, onDelete }: { project: BentoProject } & Handlers) {
  return <View style={{ flexDirection: 'row', gap: 14, alignItems: 'center' }}>
    <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Editar ${project.name}`} onPress={() => onEdit(project)} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
      <Ionicons name="pencil-outline" size={19} color={P.muted} />
    </TouchableOpacity>
    <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Excluir ${project.name}`} onPress={() => onDelete(project.id)} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
      <Ionicons name="trash-outline" size={19} color={P.down} />
    </TouchableOpacity>
  </View>
}

const statusOf = (p: BentoProject) => {
  if (p.active === false) return { label: 'inativo', color: P.muted }
  if (p.isOverBudget) return { label: p.kind === 'limite' ? 'limite estourado' : 'estourou', color: P.down }
  if (p.kind === 'limite') {
    const pct = p.targetBudget > 0 ? p.totalSpent / p.targetBudget : 0
    return pct >= 0.8 ? { label: 'perto do limite', color: P.accent } : { label: 'dentro do limite', color: P.up }
  }
  return { label: 'dentro do orçamento', color: P.up }
}

function Hero({ project, categories, count, onEdit, onDelete }: { project: BentoProject; categories: [string, number][]; count: number } & Handlers) {
  const wide = useBentoWide()
  const pct = project.targetBudget > 0 ? project.totalSpent / project.targetBudget : 0
  const st = statusOf(project)
  const total = categories.reduce((t, [, v]) => t + v, 0)
  return <View style={[{ borderRadius: 24, borderWidth: 1, borderColor: mix(project.color, P.card, 0.7), padding: wide ? 24 : 18, overflow: 'hidden', minWidth: 0 }, span(7, 2)]} testID="projetos-hero">
    <GradientBg from={mix(P.card, project.color, 0.22)} to={P.card} />
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
      <View style={{ flex: 1 }}>
        <Text style={{ color: project.color, fontSize: 12, fontWeight: '700' }}>{project.kind === 'limite' ? 'Orçamento limite em destaque' : 'Projeto em destaque'}</Text>
        <Text style={{ color: P.text, fontSize: wide ? 30 : 24, fontWeight: '800', marginTop: 6 }} numberOfLines={1}>{project.name}</Text>
      </View>
      <View style={{ alignItems: 'flex-end', gap: 10 }}><Pill color={st.color}>{st.label}</Pill><Actions project={project} onEdit={onEdit} onDelete={onDelete} /></View>
    </View>
    <View style={{ flexDirection: wide ? 'row' : 'column', alignItems: 'center', gap: wide ? 34 : 18, marginTop: wide ? 26 : 20, flexWrap: 'wrap' }}>
      <Ring value={Math.min(pct, 1)} size={wide ? 170 : 150} stroke={14} color={project.isOverBudget ? P.down : project.color} label={`${Math.round(pct * 100)}%`} labelScale={0.19} />
      <View style={wide ? { flex: 1, minWidth: 220 } : { alignSelf: 'stretch' }}>
        <Text style={{ color: P.muted, fontSize: 13 }}>gasto até agora</Text>
        <Text style={{ color: P.text, fontSize: wide ? 40 : 34, fontWeight: '800' }} numberOfLines={1} adjustsFontSizeToFit>{money(project.totalSpent)}</Text>
        <Text style={{ color: P.muted, fontSize: 13 }}>de {money(project.targetBudget)} de {project.kind === 'limite' ? 'limite' : 'orçamento'}</Text>
        <View style={{ flexDirection: 'row', gap: 12, marginTop: 20, flexWrap: 'wrap' }}>
          <View style={{ backgroundColor: P.bg, borderWidth: 1, borderColor: P.line, borderRadius: 16, padding: 12, minWidth: 120 }}>
            <Text style={{ color: P.muted, fontSize: 12 }}>{project.targetBudget - project.totalSpent < 0 ? 'Acima do limite' : 'Restante'}</Text>
            <Text style={{ color: project.targetBudget - project.totalSpent < 0 ? P.down : P.text, fontSize: 17, fontWeight: '800' }}>{money(Math.abs(project.targetBudget - project.totalSpent))}</Text>
          </View>
          <View style={{ backgroundColor: P.bg, borderWidth: 1, borderColor: P.line, borderRadius: 16, padding: 12, minWidth: 100 }}>
            <Text style={{ color: P.muted, fontSize: 12 }}>Lançamentos</Text>
            <Text style={{ color: P.text, fontSize: 17, fontWeight: '800' }}>{count}</Text>
          </View>
          {project.kind !== 'limite' && <View style={{ backgroundColor: P.bg, borderWidth: 1, borderColor: P.line, borderRadius: 16, padding: 12, minWidth: 100 }}>
            <Text style={{ color: P.muted, fontSize: 12 }}>Juntei</Text>
            <Text style={{ color: P.up, fontSize: 17, fontWeight: '800' }}>{money(project.totalIncome)}</Text>
          </View>}
        </View>
      </View>
    </View>
    <View style={{ marginTop: 26 }}>
      <Text style={{ color: P.muted, fontSize: 13, marginBottom: 8 }}>Gasto por categoria</Text>
      <View style={{ flexDirection: 'row', height: 12, borderRadius: 99, backgroundColor: P.line, overflow: 'hidden', gap: 2 }}>
        {categories.slice(0, 5).map(([label, v], i) => <View key={label} style={{ flex: v, backgroundColor: P.cat[i % P.cat.length] }} />)}
      </View>
      {categories.length === 0
        ? <Text style={{ color: P.muted, fontSize: 13, marginTop: 8 }}>Nenhum gasto vinculado ainda — vincule lançamentos ao criar um novo lançamento.</Text>
        : <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 16, marginTop: 10 }}>
          {categories.slice(0, 5).map(([label, v], i) => <View key={label} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: P.cat[i % P.cat.length] }} />
            <Text style={{ color: P.text2, fontSize: 12 }}>{label} · {Math.round((v / (total || 1)) * 100)}%</Text>
          </View>)}
        </View>}
    </View>
  </View>
}

function SmallCard({ project, cols = 5, onEdit, onDelete }: { project: BentoProject; cols?: number } & Handlers) {
  const wide = useBentoWide()
  const pct = project.targetBudget > 0 ? project.totalSpent / project.targetBudget : 0
  const st = statusOf(project)
  const base = project.active === false ? P.muted : project.isOverBudget ? P.down : project.color
  const limite = project.kind === 'limite'
  return <View style={[{ borderRadius: 24, borderWidth: 1, borderColor: mix(base, P.card, 0.65), padding: 22, overflow: 'hidden', minWidth: 0, opacity: project.active === false ? 0.7 : 1 }, span(cols)]}>
    <GradientBg from={mix(P.card, base, 0.2)} to={P.card} />
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
      <Text style={{ color: mix(base, '#FFFFFF', 0.45), fontSize: 15, fontWeight: '700', flex: 1 }} numberOfLines={1}>{project.name}</Text>
      <Pill color={st.color}>{st.label}</Pill>
    </View>
    <Text style={{ color: P.text, fontSize: wide ? 32 : 28, fontWeight: '800', marginTop: 12 }} numberOfLines={1} adjustsFontSizeToFit>{money(project.totalSpent)}</Text>
    <Text style={{ color: P.muted, fontSize: 13 }}>{limite ? 'limite de' : 'de'} {money(project.targetBudget)} · {Math.round(pct * 100)}%</Text>
    <View style={{ marginTop: 14 }}><Bar value={Math.min(pct, 1)} color={base} height={10} /></View>
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 14 }}>
      <Text style={{ color: limite && project.isOverBudget ? P.down : P.muted, fontSize: 12 }}>{limite ? (project.isOverBudget ? `Acima do limite: ${money(project.totalSpent - project.targetBudget)}` : `Resta: ${money(project.targetBudget - project.totalSpent)}`) : `Disponível: ${money(project.available)}`}</Text>
      <Actions project={project} onEdit={onEdit} onDelete={onDelete} />
    </View>
  </View>
}

export function ProjetosBento({ projects, transactions, onEdit, onDelete }: { projects: BentoProject[]; transactions: Transaction[] } & Handlers) {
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
  const categories = useMemo(() => {
    const byTag = new Map<string, number>()
    for (const tx of featured ? byProject.get(featured.id) || [] : []) {
      if (tx.type !== 'despesa') continue
      const k = tx.tag || 'Sem categoria'
      byTag.set(k, (byTag.get(k) || 0) + tx.amount)
    }
    return [...byTag].sort((a, b) => b[1] - a[1])
  }, [featured, byProject])
  const recent = useMemo(() => {
    const all: Transaction[] = []
    byProject.forEach(l => all.push(...l))
    return all.sort((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id)).slice(0, 6)
  }, [byProject])
  const nameOf = (id?: string) => projects.find(p => p.id === id)?.name || ''
  if (!featured) return null
  return <View style={grid()}>
    <Hero project={featured} categories={categories} count={(byProject.get(featured.id) || []).length} onEdit={onEdit} onDelete={onDelete} />
    {others.slice(0, 2).map(p => <SmallCard key={p.id} project={p} onEdit={onEdit} onDelete={onDelete} />)}
    {others.slice(2).map(p => <SmallCard key={p.id} cols={6} project={p} onEdit={onEdit} onDelete={onDelete} />)}
    <View style={[{ backgroundColor: P.card, borderWidth: 1, borderColor: P.line, borderRadius: 24, padding: 22, minWidth: 0 }, span(12)]}>
      <Text style={{ color: P.text, fontSize: 15, fontWeight: '700' }}>Últimos lançamentos dos projetos</Text>
      {recent.length === 0 ? <Text style={{ color: P.muted, fontSize: 13, marginTop: 10 }}>Nenhum lançamento vinculado a projetos.</Text> :
        <View style={{ marginTop: 8 }}>{recent.map(tx => {
          const inc = tx.type === 'receita'
          const c = inc ? P.up : P.down
          return <View key={tx.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 12, borderTopWidth: 1, borderTopColor: P.line }}>
            <View style={{ width: 38, height: 38, borderRadius: 19, backgroundColor: inc ? P.upBg : P.downBg, alignItems: 'center', justifyContent: 'center' }}>
              <Text style={{ color: c, fontWeight: '800', fontSize: 16 }}>{inc ? '↑' : '↓'}</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ color: P.text, fontWeight: '700', fontSize: 14 }} numberOfLines={1}>{tx.description}</Text>
              <Text style={{ color: P.muted, fontSize: 12 }}>{nameOf(tx.projectId)} · {ddmm(tx.date)}</Text>
            </View>
            <Text style={{ color: c, fontWeight: '800', fontSize: 14 }}>{inc ? '+' : '−'} {money(tx.amount)}</Text>
          </View>
        })}</View>}
    </View>
  </View>
}
