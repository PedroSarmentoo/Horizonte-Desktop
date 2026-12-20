// context/ThemeContext.tsx
import React, { createContext, useContext, useEffect, useState, useCallback } from 'react'
import { Appearance, Platform, useColorScheme } from 'react-native'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { getThemeColors, ThemeColors, PRIMARY_COLORS } from '@/constants/theme'
import { recoverPendingRestore } from '@/lib/backup'
import { applyPrimary } from '@/constants/palette'

type ThemeMode = 'light' | 'dark' | 'system'

interface ThemeContextType {
  colors: ThemeColors
  isDark: boolean
  scheme: 'light' | 'dark'
  themeMode: ThemeMode
  setThemeMode: (mode: ThemeMode) => void
  primaryColor: string
  setPrimaryColor: (color: string) => void
  reloadTheme: () => Promise<void>
}

const ThemeContext = createContext<ThemeContextType | null>(null)

const THEME_MODE_KEY = '@horizonte:theme_mode'
const PRIMARY_COLOR_KEY = '@horizonte:primary_color'

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const systemScheme = useColorScheme() ?? 'light'
  
  const [themeMode, setThemeModeState] = useState<ThemeMode>('system')
  const [primaryColor, setPrimaryColorState] = useState<string>(PRIMARY_COLORS[0].value)
  const [loading, setLoading] = useState(true)

  const reloadTheme = useCallback(async () => {
      try {
        await recoverPendingRestore()
        const savedMode = await AsyncStorage.getItem(THEME_MODE_KEY)
        if (savedMode) setThemeModeState(savedMode as ThemeMode)
        
        const savedColor = await AsyncStorage.getItem(PRIMARY_COLOR_KEY)
        if (savedColor) setPrimaryColorState(savedColor)
      } catch (e) {
        console.error('Failed to load theme settings', e)
      } finally {
        setLoading(false)
      }
  }, [])

  useEffect(() => {
    reloadTheme()
  }, [reloadTheme])

  const setThemeMode = async (mode: ThemeMode) => {
    setThemeModeState(mode)
    await AsyncStorage.setItem(THEME_MODE_KEY, mode)
  }

  const setPrimaryColor = async (color: string) => {
    setPrimaryColorState(color)
    await AsyncStorage.setItem(PRIMARY_COLOR_KEY, color)
  }

  // O visual "Bento" (PC e celular) só existe em versão escura: enquanto não houver paleta clara, o app fica sempre escuro.
  // Para voltar a respeitar a escolha do Menu → Tema, troque `FORCE_DARK` por false.
  const FORCE_DARK = true
  const activeScheme: 'light' | 'dark' = FORCE_DARK ? 'dark' : themeMode === 'system' ? systemScheme : themeMode
  const colors = getThemeColors(activeScheme, primaryColor)
  // Paleta Bento (P) segue a cor principal; roda antes de os filhos renderizarem.
  applyPrimary(primaryColor)
  const isDark = activeScheme === 'dark'
  // Diálogos, teclado e Switch nativos seguem o esquema do sistema; com o tema forçado escuro, força o esquema do app também.
  useEffect(() => {
    if (Platform.OS === 'web') return
    try { Appearance.setColorScheme(FORCE_DARK ? 'dark' : themeMode === 'system' ? null : themeMode) } catch { /* ignora */ }
  }, [themeMode])

  if (loading) {
    return null; // Prevents FOUC
  }

  return (
    <ThemeContext.Provider
      value={{
        colors,
        isDark,
        scheme: activeScheme,
        themeMode,
        setThemeMode,
        primaryColor,
        setPrimaryColor,
        reloadTheme,
      }}
    >
      {children}
    </ThemeContext.Provider>
  )
}

export function useThemeContext() {
  const ctx = useContext(ThemeContext)
  if (!ctx) throw new Error('useThemeContext must be used inside ThemeProvider')
  return ctx
}
