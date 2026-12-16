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
import { LogBox as RNLogBox, Text, View, useWindowDimensions } from 'react-native'
import { loadServerStorage } from '@/lib/serverStorage'
RNLogBox.ignoreLogs([
  "It looks like you might be using shared value's .value inside reanimated inline style",
])


function AppContent() {
  const { isDark, colors } = useThemeContext()
  const { width: winWidth, fontScale } = useWindowDimensions()
  const formMaxWidth = winWidth / fontScale >= 1100 ? 1180 : 760 // PC: formulário em 2 colunas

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
      <StatusBar style={isDark ? 'light' : 'dark'} />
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
            contentStyle: { backgroundColor: colors.background, width: '100%', maxWidth: formMaxWidth, alignSelf: 'center' },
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
    loadServerStorage().then(() => setState('ready'), (e) => setState(String(e?.message || e)))
  }, [])
  if (state === 'ready') return <>{children}</>
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#121212', padding: 24 }}>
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
