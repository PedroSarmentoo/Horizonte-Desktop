// app/_layout.tsx
import { Stack } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import { useEffect, useState } from 'react'
import { GestureHandlerRootView } from 'react-native-gesture-handler'
import { SafeAreaProvider } from 'react-native-safe-area-context'
import { ThemeProvider as NavThemeProvider, DefaultTheme, DarkTheme } from '@react-navigation/native'
import * as SystemUI from 'expo-system-ui'
import { StoreProvider } from '@/context/StoreContext'
import { ThemeProvider, useThemeContext } from '@/context/ThemeContext'

// Suprime warning falso-positivo do Reanimated 3.16 com Switch nativo (bug conhecido)
import { LogBox as RNLogBox, Platform, Text, TextInput, View, useWindowDimensions } from 'react-native'
import { loadServerStorage, refreshServerStorage } from '@/lib/serverStorage'
import { cloudBridge } from '@/lib/cloudBridge'
import { installWebFont } from '@/lib/webFont'
import { useStoreContext } from '@/context/StoreContext'
import { P } from '@/constants/palette'
// Celular: limita a escala de fonte do sistema (usuário com fonte "enorme" quebrava blocos, abas e botões).
// 1.5 mantém o texto bem maior que o padrão sem estourar as telas; ver FONT_CAP em components/bento.tsx.
for (const C of [Text, TextInput] as any[]) C.defaultProps = { ...C.defaultProps, maxFontSizeMultiplier: 1.5 }
RNLogBox.ignoreLogs([
  "It looks like you might be using shared value's .value inside reanimated inline style",
])


installWebFont()

function AppContent() {
  const { isDark, colors } = useThemeContext()
  const { width: winWidth, fontScale } = useWindowDimensions()
  const formMaxWidth = winWidth / fontScale >= 1100 ? 1180 : 760 // PC: formulário em 2 colunas

  // Celular: quando a nuvem traz dados novos, a loja recarrega do armazenamento.
  const { reloadData } = useStoreContext()
  useEffect(() => cloudBridge?.sync.onRemoteChange(() => { void reloadData() }), [reloadData])
  // Com o app aberto, o que vem da nuvem entra pela fila de gravações da loja, que recarrega em seguida.
  useEffect(() => cloudBridge?.sync.setGate(job => reloadData(job)), [reloadData])

  // PC: o servidor local sincroniza com a nuvem a cada minuto; quando chegam dados novos, o app recarrega sozinho.
  useEffect(() => {
    if (Platform.OS !== 'web' || cloudBridge) return
    let revision: number | null = null
    const check = async () => {
      try {
        const status = await (await fetch('/api/cloud/status')).json()
        if (typeof status.revision !== 'number') return
        if (revision !== null && status.revision !== revision) await reloadData(refreshServerStorage) // antes: { await refreshServerStorage(); await reloadData() }
        revision = status.revision
      } catch { /* servidor ou nuvem indisponível: tenta de novo no próximo ciclo */ }
    }
    void check()
    const timer = setInterval(check, 15000)
    return () => clearInterval(timer)
  }, [reloadData])

  useEffect(() => {
    // Set the root view background color natively to prevent white flashes
    SystemUI.setBackgroundColorAsync(colors.background);
  }, [colors.background]);

  const navTheme = isDark ? DarkTheme : DefaultTheme;
  const customNavTheme = {
    ...navTheme,
    colors: {
      ...navTheme.colors,
      background: colors.background,
    },
  };



  return (
    <NavThemeProvider value={customNavTheme}>
      <StatusBar style={isDark ? 'light' : 'dark'} backgroundColor={colors.background} />
      <Stack screenOptions={{ 
        headerShown: false,
        contentStyle: { backgroundColor: colors.background },
      }}>
        <Stack.Screen name="index" options={{ animation: 'fade' }} />
        <Stack.Screen 
          name="add-transaction" 
          options={{ 
            presentation: 'modal', 
            animation: 'fade',
            // PC largo: sem limite aqui (antes: maxWidth: formMaxWidth); a própria janela se centraliza e define a largura.
            contentStyle: { backgroundColor: colors.background, width: '100%', maxWidth: formMaxWidth > 760 ? '100%' : formMaxWidth, alignSelf: 'center' },
            gestureEnabled: true,
            animationDuration: 250,
          }} 
        />
        <Stack.Screen 
          name="transaction/[id]" 
          options={{ 
            presentation: 'modal', 
            animation: 'fade',
            contentStyle: { backgroundColor: colors.background, width: '100%', maxWidth: formMaxWidth, alignSelf: 'center' },
            gestureEnabled: true,
            animationDuration: 250,
          }} 
        />
      </Stack>
    </NavThemeProvider>
  )
}

// Só renderiza o app depois de carregar os dados do servidor local; se falhar, nunca mostra um estado vazio.
function StorageGate({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<'loading' | 'ready' | string>('loading')
  useEffect(() => {
    // PC: dados vêm do servidor local. Celular: armazenamento nativo, com sincronização ao abrir.
    const load = Platform.OS === 'web' ? loadServerStorage() : (cloudBridge ? cloudBridge.start() : Promise.resolve())
    load.then(() => setState('ready'), (e) => setState(String(e?.message || e)))
  }, [])
  if (state === 'ready') return <>{children}</>
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: P.bg, padding: 24 }}>
      <Text style={{ color: '#fff', fontSize: 16, textAlign: 'center' }}>
        {state === 'loading' ? 'Carregando dados…' : `Não foi possível carregar os dados: ${state}. Verifique se o servidor está em execução e recarregue a página.`}
      </Text>
    </View>
  )
}

export default function RootLayout() {
  return (
    <StorageGate>
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <ThemeProvider>
          <StoreProvider>
            <AppContent />
          </StoreProvider>
        </ThemeProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
    </StorageGate>
  )
}
