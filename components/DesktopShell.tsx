// components/DesktopShell.tsx — navegação lateral e área de conteúdo para uso no PC
import React, { useEffect } from 'react'
import { View, Text, TouchableOpacity, StyleSheet, ScrollView, Platform, useWindowDimensions } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { TabType } from '@/constants/types'
import { useTheme } from '@/hooks/useTheme'
import { SyncButton } from './SyncButton'

export const SIDEBAR_ITEMS: { id: TabType; label: string; icon: string }[] = [
  { id: 'saldos', label: 'Saldos', icon: 'wallet-outline' },
  { id: 'receber', label: 'A receber', icon: 'people-outline' },
  { id: 'cartao', label: 'Cartões', icon: 'card-outline' },
  { id: 'totais', label: 'Totais', icon: 'bar-chart-outline' },
  { id: 'horizonte', label: 'Horizonte', icon: 'calendar-outline' },
  { id: 'contas', label: 'Contas', icon: 'business-outline' },
  { id: 'projetos', label: 'Projetos', icon: 'folder-outline' },
  { id: 'metas', label: 'Metas', icon: 'flag-outline' },
  { id: 'menu', label: 'Menu', icon: 'menu-outline' },
]

/** Telas que pertencem a um item do menu mas não aparecem nele. */
const PARENT: Partial<Record<TabType, TabType>> = { home_layout: 'menu', totais_layout: 'menu' }
/** Abas da barra inferior no celular; as demais telas ficam dentro do Menu. */
const COMPACT_TABS: TabType[] = ['saldos', 'cartao', 'totais', 'horizonte', 'menu']
const COMPACT_PARENT: Partial<Record<TabType, TabType>> = { receber: 'menu', contas: 'menu', projetos: 'menu', metas: 'menu' }

export const CONTENT_MAX_WIDTH = 2000
/** Abaixo desta largura (celular) o menu lateral vira uma barra de abas na parte de baixo. */
export const COMPACT_WIDTH = 700

/**
 * Em telas largas o conteúdo fica limitado a CONTENT_MAX_WIDTH e centralizado, mas a barra de rolagem
 * deve ficar na borda da janela. Por isso a área rolável ocupa toda a largura e só o conteúdo interno
 * (primeiro filho de cada rolagem vertical) é limitado e centralizado.
 */
function fitScrollContent(root: HTMLElement) {
  const seen = new WeakSet<Element>()
  const apply = () => {
    root.querySelectorAll('div').forEach(el => {
      if (seen.has(el)) return
      seen.add(el)
      const cs = getComputedStyle(el)
      const vertical = (cs.overflowY === 'auto' || cs.overflowY === 'scroll') && cs.overflowX !== 'auto' && cs.overflowX !== 'scroll'
      const inner = el.firstElementChild as HTMLElement | null
      if (!vertical || !inner) return
      inner.style.width = '100%'
      inner.style.maxWidth = `${CONTENT_MAX_WIDTH}px`
      inner.style.marginLeft = 'auto'
      inner.style.marginRight = 'auto'
      inner.style.boxSizing = 'border-box'
    })
  }
  let frame = 0
  const schedule = () => { if (!frame) frame = requestAnimationFrame(() => { frame = 0; apply() }) }
  const observer = new MutationObserver(schedule)
  observer.observe(root, { childList: true, subtree: true })
  apply()
  return () => { observer.disconnect(); if (frame) cancelAnimationFrame(frame) }
}

interface Props {
  activeTab: TabType
  onTabChange: (tab: TabType) => void
  onAddClick: () => void
  children: React.ReactNode
}

function isTyping(target: EventTarget | null) {
  const el = target as HTMLElement | null
  return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable)
}

export function DesktopShell({ activeTab, onTabChange, onAddClick, children }: Props) {
  const { colors } = useTheme()
  const { width, fontScale } = useWindowDimensions()
  const compact = width / fontScale < COMPACT_WIDTH
  const selected = PARENT[activeTab] || (compact ? COMPACT_PARENT[activeTab] : undefined) || activeTab

  useEffect(() => {
    if (typeof document === 'undefined') return
    const root = document.getElementById('shell-page')
    return root ? fitScrollContent(root) : undefined
  }, [])

  // Atalho: "N" abre um novo lançamento (ignorado enquanto digita em um campo).
  useEffect(() => {
    if (typeof window === 'undefined' || !window.addEventListener) return
    const onKey = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey || isTyping(event.target)) return
      if (event.key === 'n' || event.key === 'N') { event.preventDefault(); onAddClick() }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onAddClick])

  if (compact) {
    return (
      <View style={[styles.compactRoot, { backgroundColor: colors.background }]}>
        <View style={styles.page}>{children}</View>
        <TouchableOpacity
          style={[styles.fab, { backgroundColor: colors.primary }]}
          onPress={onAddClick}
          accessibilityRole="button"
          accessibilityLabel="Novo lançamento"
          activeOpacity={0.85}
        >
          <Ionicons name="add" size={28} color="#FFF" />
        </TouchableOpacity>
        <View style={[styles.tabBar, { backgroundColor: colors.card, borderTopColor: colors.border }]} accessibilityRole="tablist">
          <View style={styles.tabBarContent}>
            {SIDEBAR_ITEMS.filter(item => COMPACT_TABS.includes(item.id)).map(item => {
              const active = selected === item.id
              return (
                <TouchableOpacity
                  key={item.id}
                  style={styles.tab}
                  onPress={() => onTabChange(item.id)}
                  accessibilityRole="tab"
                  accessibilityLabel={item.label}
                  accessibilityState={{ selected: active }}
                  activeOpacity={0.7}
                >
                  <Ionicons name={item.icon as any} size={22} color={active ? colors.primary : colors.mutedForeground} />
                  <Text style={[styles.tabLabel, { color: active ? colors.primary : colors.mutedForeground, fontWeight: active ? '700' : '500' }]}>{item.label}</Text>
                </TouchableOpacity>
              )
            })}
          </View>
        </View>
      </View>
    )
  }

  return (
    <View style={[styles.root, { backgroundColor: colors.background }]}>
      <View style={[styles.sidebar, { backgroundColor: colors.card, borderRightColor: colors.border }]} accessibilityRole="tablist">
        <View style={styles.brand}>
          <View style={[styles.logo, { backgroundColor: colors.primary }]}><Text style={styles.logoText}>H</Text></View>
          <Text style={[styles.brandName, { color: colors.foreground }]}>Horizonte</Text>
        </View>
        <TouchableOpacity
          style={[styles.addButton, { backgroundColor: colors.primary }]}
          onPress={onAddClick}
          accessibilityRole="button"
          accessibilityLabel="Novo lançamento"
          activeOpacity={0.85}
        >
          <Ionicons name="add" size={20} color="#FFF" />
          <Text style={styles.addText}>Novo lançamento</Text>
          <Text style={styles.addHint}>N</Text>
        </TouchableOpacity>
        <ScrollView style={styles.items}>
          {SIDEBAR_ITEMS.map(item => {
            const active = selected === item.id
            return (
              <TouchableOpacity
                key={item.id}
                style={[styles.item, active && { backgroundColor: colors.primary + '22' }]}
                onPress={() => onTabChange(item.id)}
                accessibilityRole="tab"
                accessibilityLabel={item.label}
                accessibilityState={{ selected: active }}
                activeOpacity={0.7}
              >
                <Ionicons name={item.icon as any} size={20} color={active ? colors.primary : colors.mutedForeground} />
                <Text style={[styles.itemLabel, { color: active ? colors.primary : colors.foreground, fontWeight: active ? '700' : '500' }]}>{item.label}</Text>
              </TouchableOpacity>
            )
          })}
        </ScrollView>
        {Platform.OS === 'web' && <SyncButton />}
      </View>
      <View style={styles.main}>
        <View nativeID="shell-page" style={styles.page}>{children}</View>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1, flexDirection: 'row' },
  compactRoot: { flex: 1 },
  fab: { position: 'absolute', right: 16, bottom: 78, width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center', elevation: 6, shadowColor: '#000', shadowOpacity: 0.25, shadowRadius: 6, shadowOffset: { width: 0, height: 3 } },
  tabBar: { borderTopWidth: StyleSheet.hairlineWidth },
  tabBarContent: { flexDirection: 'row' },
  tab: { flex: 1, alignItems: 'center', justifyContent: 'center', minHeight: 56, paddingVertical: 6, paddingHorizontal: 2, gap: 2 },
  tabLabel: { fontSize: 11 },
  sidebar: { width: 232, borderRightWidth: StyleSheet.hairlineWidth, paddingVertical: 20, paddingHorizontal: 14 },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 6, marginBottom: 20 },
  logo: { width: 34, height: 34, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  logoText: { color: '#FFF', fontWeight: '700', fontSize: 16 },
  brandName: { fontSize: 18, fontWeight: '700' },
  addButton: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 11, paddingHorizontal: 12, borderRadius: 12, marginBottom: 16 },
  addText: { color: '#FFF', fontWeight: '700', fontSize: 14, flex: 1 },
  addHint: { color: '#FFF', opacity: 0.8, fontSize: 12, fontWeight: '700', borderWidth: 1, borderColor: '#FFFFFF88', borderRadius: 5, paddingHorizontal: 6, paddingVertical: 1 },
  items: { flex: 1 },
  item: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 11, paddingHorizontal: 12, borderRadius: 10, marginBottom: 2 },
  itemLabel: { fontSize: 14 },
  main: { flex: 1, alignItems: 'center' },
  page: { flex: 1, width: '100%' },
})
