// components/DesktopShell.tsx — navegação lateral e área de conteúdo para uso no PC
import React, { useEffect, useRef, useState } from 'react'
import { View, Text, TouchableOpacity, StyleSheet, ScrollView, Platform, Animated, Easing, useWindowDimensions } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { TabType } from '@/constants/types'
import { useTheme } from '@/hooks/useTheme'
import { SyncButton } from './SyncButton'
import { P } from '@/constants/palette'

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
const SIDEBAR_COLLAPSED = 84
const SIDEBAR_EXPANDED = 232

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
  const activeBox = { backgroundColor: P.navActive, borderWidth: 1, borderColor: P.navActiveLine }
  const { width, fontScale } = useWindowDimensions()
  const compact = width / fontScale < COMPACT_WIDTH
  const [expanded, setExpanded] = useState(false)
  const [tabBarHeight, setTabBarHeight] = useState(62)
  const progress = useRef(new Animated.Value(0)).current
  const firstRun = useRef(true)
  useEffect(() => {
    if (firstRun.current) { firstRun.current = false; return }
    Animated.timing(progress, { toValue: expanded ? 1 : 0, duration: 200, easing: Easing.out(Easing.cubic), useNativeDriver: false }).start()
  }, [expanded, progress])
  const panelWidth = progress.interpolate({ inputRange: [0, 1], outputRange: [SIDEBAR_COLLAPSED, SIDEBAR_EXPANDED] })
  const labelStyle = { opacity: progress, marginLeft: 14 }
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
          style={[styles.fab, { backgroundColor: P.brand, shadowColor: P.brand, bottom: tabBarHeight + 16 }]}
          onPress={onAddClick}
          accessibilityRole="button"
          accessibilityLabel="Novo lançamento"
          activeOpacity={0.85}
        >
          <Ionicons name="add" size={28} color="#FFF" />
        </TouchableOpacity>
        <View style={styles.tabBar} accessibilityRole="tablist" onLayout={e => setTabBarHeight(Math.round(e.nativeEvent.layout.height))}>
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
                  <View style={[styles.tabIcon, active && activeBox]}>
                    <Ionicons name={item.icon as any} size={21} color={active ? P.accent : '#A1A1AA'} />
                  </View>
                  <Text numberOfLines={1} maxFontSizeMultiplier={1.15} style={[styles.tabLabel, { color: active ? P.accent : '#A1A1AA', fontWeight: active ? '700' : '500' }]}>{item.label}</Text>
                </TouchableOpacity>
              )
            })}
          </View>
        </View>
      </View>
    )
  }

  const navItem = (item: { id: TabType; label: string; icon: string }, extra?: object) => {
    const active = selected === item.id
    return (
      <TouchableOpacity
        key={item.id}
        style={[styles.item, extra, active && activeBox]}
        onPress={() => onTabChange(item.id)}
        accessibilityRole="tab"
        accessibilityLabel={item.label}
        accessibilityState={{ selected: active }}
        activeOpacity={0.7}
        {...(Platform.OS === 'web' ? ({ title: item.label } as any) : {})}
      >
        <Ionicons name={item.icon as any} size={22} color={active ? P.accent : '#A1A1AA'} />
        <Animated.Text numberOfLines={1} style={[styles.itemLabel, labelStyle, { color: active ? P.accent : '#E4E4E7', fontWeight: active ? '700' : '500' }]}>{item.label}</Animated.Text>
      </TouchableOpacity>
    )
  }

  return (
    <View style={[styles.root, { backgroundColor: colors.background }]}>
      {/* Reserva 84 px; o painel expande por cima do conteúdo ao passar o mouse, sem empurrar a tela. */}
      <View style={styles.sidebarSlot}>
        <Animated.View
          style={[styles.sidebar, { width: panelWidth }]}
          accessibilityRole="tablist"
          {...(Platform.OS === 'web' ? ({ onMouseEnter: () => setExpanded(true), onMouseLeave: () => setExpanded(false) } as any) : {})}
        >
          <View style={[styles.logo, { backgroundColor: P.brand }]}><Text style={styles.logoText}>H</Text></View>
          <TouchableOpacity
            style={styles.addButton}
            onPress={onAddClick}
            accessibilityRole="button"
            accessibilityLabel="Novo lançamento"
            accessibilityHint="Atalho: N"
            activeOpacity={0.85}
          >
            <Ionicons name="add" size={22} color={P.accent} />
            <Animated.Text numberOfLines={1} style={[styles.itemLabel, labelStyle, { color: P.accent, fontWeight: '700' }]}>Novo lançamento</Animated.Text>
          </TouchableOpacity>
          <ScrollView style={styles.items} contentContainerStyle={{ gap: 10 }} showsVerticalScrollIndicator={false}>
            {SIDEBAR_ITEMS.filter(item => item.id !== 'menu').map(item => navItem(item))}
          </ScrollView>
          {Platform.OS === 'web' && <View style={{ width: SIDEBAR_COLLAPSED, alignSelf: 'flex-start' }}><SyncButton /></View>}
          {navItem(SIDEBAR_ITEMS.find(i => i.id === 'menu')!, { marginTop: 10 })}
        </Animated.View>
      </View>
      <View style={styles.main}>
        <View nativeID="shell-page" style={styles.page}>{children}</View>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  sidebarSlot: { width: SIDEBAR_COLLAPSED, zIndex: 20 },
  sidebar: { position: 'absolute', top: 0, bottom: 0, left: 0, overflow: 'hidden', backgroundColor: '#0A0A0B', borderRightWidth: 1, borderRightColor: '#1F1F23', paddingVertical: 24 },
  logo: { width: 44, height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center', marginBottom: 10, marginLeft: 20 },
  logoText: { color: '#FFF', fontWeight: '800', fontSize: 20 },
  addButton: { height: 48, borderRadius: 16, borderWidth: 1, borderStyle: 'dashed', borderColor: '#3A3A40', flexDirection: 'row', alignItems: 'center', paddingLeft: 12, marginHorizontal: 18, marginBottom: 12, overflow: 'hidden' },
  items: { flex: 1, alignSelf: 'stretch' },
  item: { height: 48, borderRadius: 16, flexDirection: 'row', alignItems: 'center', paddingLeft: 13, marginHorizontal: 18, overflow: 'hidden', borderWidth: 1, borderColor: 'transparent' },
  itemLabel: { fontSize: 14, flexShrink: 0 },
  root: { flex: 1, flexDirection: 'row' },
  compactRoot: { flex: 1 },
  fab: { position: 'absolute', right: 16, bottom: 86, width: 56, height: 56, borderRadius: 20, alignItems: 'center', justifyContent: 'center', elevation: 8, shadowOpacity: 0.35, shadowRadius: 12, shadowOffset: { width: 0, height: 4 } },
  tabBar: { backgroundColor: '#0A0A0B', borderTopWidth: 1, borderTopColor: '#1F1F23' },
  tabBarContent: { flexDirection: 'row' },
  tab: { flex: 1, minWidth: 0, alignItems: 'center', justifyContent: 'center', minHeight: 60, paddingTop: 6, paddingBottom: 4, paddingHorizontal: 2, gap: 2 },
  tabIcon: { width: 44, height: 30, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  tabLabel: { fontSize: 11 },
  brandName: { fontSize: 18, fontWeight: '700' },
  addText: { color: '#FFF', fontWeight: '700', fontSize: 14, flex: 1 },
  addHint: { color: '#FFF', opacity: 0.8, fontSize: 12, fontWeight: '700', borderWidth: 1, borderColor: '#FFFFFF88', borderRadius: 5, paddingHorizontal: 6, paddingVertical: 1 },
  main: { flex: 1, alignItems: 'center' },
  page: { flex: 1, width: '100%' },
})
