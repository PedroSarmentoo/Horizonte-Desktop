// components/CloudSyncPanel.tsx — login e sincronização com a nuvem no celular (aba Menu).
import React, { useCallback, useEffect, useState } from 'react'
import { ActivityIndicator, Alert, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native'
import { useTheme } from '@/hooks/useTheme'
import { cloudBridge } from '@/lib/cloudBridge'
import type { SyncStatus } from '@/lib/cloudSync'

export function statusText(s: SyncStatus): string {
  if (!s.enabled) return 'Não conectado'
  if (s.syncing) return 'Sincronizando…'
  if (s.conflicts.length) return `${s.conflicts.length} item(ns) alterados aqui e no PC`
  if (s.error) return s.error
  if (s.pending) return `${s.pending} alteração(ões) a enviar`
  if (s.lastSync) return `Sincronizado às ${new Date(s.lastSync).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`
  return 'Pronto para sincronizar'
}

export function CloudSyncPanel() {
  const { colors } = useTheme()
  const bridge = cloudBridge
  const [status, setStatus] = useState<SyncStatus | null>(null)
  const [email, setEmail] = useState('')
  const [account, setAccount] = useState<string | null>(null)
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!bridge) return
    const stop = bridge.sync.subscribe(setStatus)
    void bridge.sync.refreshStatus().then(setStatus)
    void bridge.client.email().then(setAccount)
    return stop
  }, [bridge])

  const signIn = useCallback(async () => {
    if (!bridge || busy) return
    setBusy(true); setError(null)
    try {
      await bridge.client.login(email.trim(), password)
      setPassword('')
      setAccount(email.trim())
      await bridge.sync.sync()
    } catch (e: any) { setError(String(e?.message || e)) }
    finally { setBusy(false) }
  }, [bridge, busy, email, password])

  const signOut = useCallback(() => {
    if (!bridge) return
    Alert.alert('Sair da nuvem', 'Os dados continuam neste aparelho, mas deixam de ser sincronizados.', [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Sair', style: 'destructive', onPress: async () => { await bridge.client.logout(); await bridge.sync.reset(); setAccount(null); await bridge.sync.refreshStatus() } },
    ])
  }, [bridge])

  const resolve = useCallback((policy: 'cloud' | 'local') => {
    if (!bridge) return
    const body = policy === 'cloud' ? 'Usar os dados da nuvem? As alterações deste aparelho nesses itens serão descartadas.' : 'Manter os dados deste aparelho? A nuvem será sobrescrita nesses itens.'
    Alert.alert('Resolver conflito', body, [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Confirmar', onPress: () => { void bridge.sync.sync(policy) } },
    ])
  }, [bridge])

  if (!bridge) return null
  const connected = Boolean(account) || Boolean(status?.enabled)
  const input = [styles.input, { color: colors.foreground, backgroundColor: colors.background, borderColor: colors.border }]
  const button = (primary: boolean) => [styles.button, primary ? { backgroundColor: colors.primary } : { borderColor: colors.border, borderWidth: 1 }]

  return (
    <View style={[styles.box, { backgroundColor: colors.card, borderColor: colors.border }]}>
      {connected ? (
        <>
          <Text style={[styles.title, { color: colors.foreground }]}>{account || 'Conta conectada'}</Text>
          <Text accessibilityLiveRegion="polite" style={{ color: status?.error || status?.conflicts.length ? colors.destructive : colors.mutedForeground }}>{status ? statusText(status) : ''}</Text>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Sincronizar agora" disabled={status?.syncing} onPress={() => { void bridge.sync.sync() }} style={button(true)}>
            {status?.syncing ? <ActivityIndicator color="#FFF" /> : <Text style={styles.primaryText}>Sincronizar agora</Text>}
          </TouchableOpacity>
          {!!status?.conflicts.length && (
            <View style={styles.row}>
              <TouchableOpacity accessibilityRole="button" onPress={() => resolve('cloud')} style={[button(false), styles.flex]}><Text style={{ color: colors.foreground }}>Usar a nuvem</Text></TouchableOpacity>
              <TouchableOpacity accessibilityRole="button" onPress={() => resolve('local')} style={[button(false), styles.flex]}><Text style={{ color: colors.foreground }}>Manter este aparelho</Text></TouchableOpacity>
            </View>
          )}
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Sair da nuvem" onPress={signOut} style={button(false)}><Text style={{ color: colors.destructive }}>Sair da nuvem</Text></TouchableOpacity>
        </>
      ) : (
        <>
          <Text style={[styles.title, { color: colors.foreground }]}>Sincronizar com o PC</Text>
          <Text style={{ color: colors.mutedForeground }}>Entre com a mesma conta usada no Horizonte do PC.</Text>
          <TextInput accessibilityLabel="E-mail da nuvem" autoCapitalize="none" autoCorrect={false} keyboardType="email-address" placeholder="E-mail" placeholderTextColor={colors.mutedForeground} value={email} onChangeText={setEmail} style={input} />
          <TextInput accessibilityLabel="Senha da nuvem" secureTextEntry autoCapitalize="none" placeholder="Senha" placeholderTextColor={colors.mutedForeground} value={password} onChangeText={setPassword} onSubmitEditing={signIn} style={input} />
          {!!error && <Text style={{ color: colors.destructive }}>{error}</Text>}
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Entrar na nuvem" disabled={busy || !email || !password} onPress={signIn} style={[button(true), (busy || !email || !password) && { opacity: 0.5 }]}>
            {busy ? <ActivityIndicator color="#FFF" /> : <Text style={styles.primaryText}>Entrar</Text>}
          </TouchableOpacity>
        </>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  box: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 16, padding: 16, gap: 12, marginBottom: 16 },
  title: { fontSize: 16, fontWeight: '700' },
  input: { borderWidth: 1, borderRadius: 12, padding: 12, fontSize: 16 },
  button: { minHeight: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 14 },
  primaryText: { color: '#FFF', fontWeight: '700' },
  row: { flexDirection: 'row', gap: 8 },
  flex: { flex: 1 },
})
