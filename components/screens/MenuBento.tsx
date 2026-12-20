// components/screens/MenuBento.tsx — tela Menu no PC em blocos (protótipo aprovado em 20/12/2026).
import React from 'react'
import { View, Text } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { useTheme } from '@/hooks/useTheme'
import { GradientBg, P, Tile, grid, span, useBentoWide } from '../bento'


function Card({ title, sub, cols, children, danger }: { title: string; sub?: string; cols: number; children: React.ReactNode; danger?: boolean }) {
  const { colors } = useTheme()
  return <Tile style={span(cols)}>
    <Text style={{ color: danger ? colors.destructive : colors.foreground, fontSize: 15, fontWeight: '700' }}>{title}</Text>
    {sub ? <Text style={{ color: colors.mutedForeground, fontSize: 12.5, marginBottom: 6 }}>{sub}</Text> : null}
    {children}
  </Tile>
}

function Mini({ value, label }: { value: number; label: string }) {
  const { colors } = useTheme()
  return <View style={{ flex: 1, backgroundColor: colors.background, borderWidth: 1, borderColor: colors.border, borderRadius: 18, paddingVertical: 14, paddingHorizontal: 16 }}>
    <Text style={{ color: colors.mutedForeground, fontSize: 12 }}>{label}</Text>
    <Text style={{ color: colors.foreground, fontSize: 24, fontWeight: '800' }}>{value}</Text>
  </View>
}

export interface MenuBentoProps {
  accounts: number
  transactions: number
  cloud: React.ReactNode
  management: React.ReactNode
  home: React.ReactNode
  backup: React.ReactNode
  appearance: React.ReactNode
  danger: React.ReactNode
  version: string
}

export function MenuBento({ accounts, transactions, cloud, management, home, backup, appearance, danger, version }: MenuBentoProps) {
  const { colors } = useTheme()
  const wide = useBentoWide()
  return <View style={{ padding: wide ? 24 : 16, gap: 16 }}>
    <View>
      <Text accessibilityRole="header" style={{ color: colors.foreground, fontSize: wide ? 26 : 24, fontWeight: '800' }}>Menu</Text>
      <Text style={{ color: colors.mutedForeground, fontSize: 13.5 }}>Nuvem, aparência e organização da tela inicial</Text>
    </View>
    <View style={grid()}>
      <Tile tint={P.accent} style={span(5)}>
        <GradientBg from={P.heroA} to={P.card} />
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, marginBottom: 6 }}>
          <View style={{ width: 52, height: 52, borderRadius: 26, backgroundColor: P.line, alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name="cloud-outline" size={24} color={P.accent} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={{ color: colors.foreground, fontSize: 18, fontWeight: '800' }}>Conta na nuvem</Text>
            <Text style={{ color: colors.mutedForeground, fontSize: 12.5 }}>Sincronização entre seus aparelhos</Text>
          </View>
        </View>
        {cloud}
        <View style={{ flexDirection: 'row', gap: 12 }}>
          <Mini label="Contas" value={accounts} />
          <Mini label="Lançamentos" value={transactions} />
        </View>
      </Tile>
      <Card title="Gerenciamento" sub="Cadastros e correções do dia a dia" cols={7}>{management}</Card>
      <Card title="Tela inicial" sub="Escolha o que aparece e em qual ordem" cols={4}>{home}</Card>
      <Card title="Backup" sub={wide ? 'Seus dados ficam no computador e na nuvem' : 'Seus dados ficam no aparelho e na nuvem'} cols={4}>{backup}</Card>
      <Card title="Aparência" sub="Tema e cor do aplicativo" cols={4}>{appearance}</Card>
      <Card title="Correções e zona de risco" sub="Use com cuidado: algumas ações não podem ser desfeitas" cols={8} danger>{danger}</Card>
      <Card title="Sobre" sub={wide ? 'Horizonte Desktop' : 'Horizonte'} cols={4}>
        <Text style={{ color: colors.foreground, fontSize: 14 }}>Versão <Text style={{ fontWeight: '800' }}>{version}</Text></Text>
        <Text style={{ color: colors.mutedForeground, fontSize: 12.5 }}>Gestão financeira pessoal</Text>
      </Card>
    </View>
  </View>
}
