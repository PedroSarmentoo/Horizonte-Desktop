// app/index.tsx
import React, { useState, useCallback, useRef } from 'react'
import {
  View,
  Text,
  StyleSheet,
  ActivityIndicator,
} from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { useTheme } from '@/hooks/useTheme'
import { useStoreContext } from '@/context/StoreContext'
import { TabType, Account } from '@/constants/types'
import { DesktopShell } from '@/components/DesktopShell'
import { SaldosScreen, SaldosViewState } from '@/components/screens/SaldosScreen'
import { TotaisScreen } from '@/components/screens/TotaisScreen'
import { HorizonteScreen } from '@/components/screens/HorizonteScreen'
import { ContasScreen } from '@/components/screens/ContasScreen'
import { MenuScreen } from '@/components/screens/MenuScreen'
import { CartaoScreen, CardViewState } from '@/components/screens/CartaoScreen'
import { ProjetosScreen } from '@/components/screens/ProjetosScreen'
import { MetasScreen } from '@/components/screens/MetasScreen'
import { ReceberScreen } from '@/components/screens/ReceberScreen'
import { HomeLayoutScreen } from '@/components/screens/HomeLayoutScreen'
import { TotaisLayoutScreen } from '@/components/screens/TotaisLayoutScreen'
import { useRouter } from 'expo-router'
import OnboardingScreen from './onboarding'

export default function IndexPage() {
  const { colors } = useTheme()
  const store = useStoreContext()

  if (store.loading) {
    return (
      <View style={[styles.loading, { backgroundColor: colors.background }]}>
        <ActivityIndicator color={colors.primary} size="large" />
      </View>
    )
  }
  // Boas-vindas aqui dentro, sem trocar de rota: "Começar" não depende da navegação nativa do Android.
  // antes: return <Redirect href="/onboarding" />
  if (!store.hasSeenOnboarding) return <OnboardingScreen />
  return <HomePage />
}

function HomePage() {
  const router = useRouter();
  const { colors } = useTheme()
  const [activeTab, setActiveTab] = useState<TabType>('saldos')
  const cardViewRef = useRef<CardViewState | null>(null)
  const saldosViewRef = useRef<SaldosViewState | null>(null)
  const [initialCardId, setInitialCardId] = useState<string | undefined>()
  const navigateFromSaldos = useCallback((tab: TabType, accountId?: string) => {
    if (tab === 'cartao') { setInitialCardId(accountId); cardViewRef.current = null; }
    setActiveTab(tab)
  }, [])

  // 👉 Estado para armazenar valores padrão dinâmicos para o modal
  const [defaultValues, setDefaultValues] = useState<{
    accountId?: string;
    type?: 'despesa' | 'receita' | 'transferencia';
  }>({});

  const handleSelectCard = useCallback((card: Account | null) => {
    const newAccountId = card?.id;
    const newType = card ? 'despesa' as const : undefined;

    if (defaultValues.accountId !== newAccountId || defaultValues.type !== newType) {
      if (card) {
        setDefaultValues({ accountId: newAccountId, type: newType });
      } else {
        setDefaultValues({});
      }
    }
  }, [defaultValues.accountId, defaultValues.type]);

  const renderScreen = () => {
    switch (activeTab) {
      case 'saldos': return <SaldosScreen viewStateRef={saldosViewRef} onNavigate={navigateFromSaldos} />
      case 'receber': return <ReceberScreen />
      case 'totais': return <TotaisScreen />
      case 'horizonte': return <HorizonteScreen />
      case 'contas': return <ContasScreen />
      case 'projetos': return <ProjetosScreen />
      case 'metas': return <MetasScreen />
      case 'home_layout': return <HomeLayoutScreen />
      case 'totais_layout': return <TotaisLayoutScreen />
      case 'cartao': 
        return (
          <CartaoScreen 
            initialCardId={initialCardId}
            viewStateRef={cardViewRef}
            onManageAccounts={() => setActiveTab('contas')}
            onSelectCard={handleSelectCard} 
          />
        )
      case 'menu': 
        return (
          <MenuScreen
            onNavigateToAccounts={() => setActiveTab('contas')} 
            onNavigateToProjects={() => setActiveTab('projetos')}
            onNavigateToMetas={() => setActiveTab('metas')}
            onNavigateToReceber={() => setActiveTab('receber')}
            onNavigateToHomeLayout={() => setActiveTab('home_layout')}
            onNavigateToTotaisLayout={() => setActiveTab('totais_layout')}
          />
        )
      default: return <SaldosScreen viewStateRef={saldosViewRef} onNavigate={navigateFromSaldos} />
    }
  }

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={['top', 'left', 'right', 'bottom']}>
      <DesktopShell
        activeTab={activeTab}
        onTabChange={(tab) => {
          if (tab !== 'cartao') setDefaultValues({});
          setActiveTab(tab);
        }}
        onAddClick={() => router.push({ pathname: '/add-transaction', params: defaultValues })}
      >
        {renderScreen()}
      </DesktopShell>
    </SafeAreaView>
  )
}

const styles = StyleSheet.create({
  loading: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  container: { flex: 1 },
})
