// components/CloudWebPanel.tsx — login e status da nuvem no PC (aba Menu). Fala com o servidor local (/api/cloud/*).
import React, { useCallback, useEffect, useState } from 'react'
import { ActivityIndicator, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native'
import { useTheme } from '@/hooks/useTheme'

export type CloudStatus = { enabled: boolean; email?: string | null; online: boolean | null; pending: number; conflicts: string[]; lastSync: string | null; error: string | null }

export function describeCloud(s: CloudStatus | null): string {
  if (!s) return 'Verificando…'
  if (!s.enabled) return 'Não conectado'
  if (s.conflicts.length) return `${s.conflicts.length} item(ns) alterados neste PC e na nuvem`
  if (s.error) return s.online === false ? 'Sem conexão com a nuvem' : s.error
  if (s.pending) return `${s.pending} alteração(ões) a enviar`
  if (s.lastSync) return `Sincronizado às ${new Date(s.lastSync).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`
  return 'Pronto para sincronizar'
}

async function call(route: string, body?: object): Promise<CloudStatus> {
  const res = await fetch(route, body ? { method: 'POST', body: JSON.stringify(body) } : undefined)
  let json: any = {}
  try { json = await res.json() } catch { /* corpo vazio */ }
  if (!res.ok) throw new Error(json.error || `O servidor respondeu ${res.status}.`)
  return json
}

export function CloudWebPanel({ embedded = false }: { embedded?: boolean } = {}) {
  const { colors } = useTheme()
  const [status, setStatus] = useState<CloudStatus | null>(null)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const refresh = useCallback(() => call('/api/cloud/status').then(setStatus, () => undefined), [])
  useEffect(() => {
    void refresh()
    const timer = setInterval(refresh, 15000)
    return () => clearInterval(timer)
  }, [refresh])

  // Dados novos vindos da nuvem só aparecem depois de recarregar a página.
  const finish = (result: CloudStatus) => {
    setStatus(result)
    if (result.enabled && !result.error && !result.conflicts.length) window.location.reload()
  }

  const run = useCallback(async (job: () => Promise<CloudStatus>, after: (r: CloudStatus) => void = setStatus) => {
    if (busy) return
    setBusy(true); setError(null)
    try { after(await job()) } catch (e: any) { setError(String(e?.message || e)) } finally { setBusy(false) }
  }, [busy])

  const signIn = () => run(() => call('/api/cloud/login', { email: email.trim(), password }), r => { setPassword(''); finish(r) })
  const sync = () => run(() => call('/api/cloud/sync', {}), finish)
  const resolve = (policy: 'cloud' | 'local') => {
    const text = policy === 'cloud'
      ? 'Usar os dados da nuvem? As alterações deste PC nesses itens serão descartadas.'
      : 'Manter os dados deste PC? A nuvem será sobrescrita nesses itens.'
    if (window.confirm(text)) void run(() => call('/api/cloud/sync', { resolve: policy }), finish)
  }
  const signOut = () => {
    if (window.confirm('Sair da nuvem? Os dados continuam neste PC, mas deixam de ser sincronizados.')) void run(() => call('/api/cloud/logout', {}))
  }

  const connected = Boolean(status?.enabled)
  const problem = Boolean(error || status?.error || status?.conflicts.length)
  const input = [styles.input, { color: colors.foreground, backgroundColor: colors.background, borderColor: colors.border }]
  const button = (primary: boolean) => [styles.button, primary ? { backgroundColor: colors.primary } : { borderColor: colors.border, borderWidth: 1 }]
  const loginDisabled = busy || !email.trim() || !password

  return (
    <View style={embedded ? styles.embedded : [styles.box, { backgroundColor: colors.card, borderColor: colors.border }]}>
      {connected ? (
        <>
          <Text style={[styles.title, { color: colors.foreground }]}>{status?.email || 'Conta conectada'}</Text>
          <Text accessibilityLiveRegion="polite" style={{ color: problem ? colors.destructive : colors.mutedForeground }}>{error || describeCloud(status)}</Text>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Sincronizar agora" disabled={busy} onPress={sync} style={button(true)}>
            {busy ? <ActivityIndicator color="#FFF" /> : <Text style={styles.primaryText}>Sincronizar agora</Text>}
          </TouchableOpacity>
          {!!status?.conflicts.length && (
            <View style={styles.row}>
              <TouchableOpacity accessibilityRole="button" onPress={() => resolve('cloud')} style={[button(false), styles.flex]}><Text style={{ color: colors.foreground }}>Usar a nuvem</Text></TouchableOpacity>
              <TouchableOpacity accessibilityRole="button" onPress={() => resolve('local')} style={[button(false), styles.flex]}><Text style={{ color: colors.foreground }}>Manter este PC</Text></TouchableOpacity>
            </View>
          )}
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Sair da nuvem" disabled={busy} onPress={signOut} style={button(false)}><Text style={{ color: colors.destructive }}>Sair da nuvem</Text></TouchableOpacity>
        </>
      ) : (
        <>
          <Text style={[styles.title, { color: colors.foreground }]}>Nuvem</Text>
          <Text style={{ color: colors.mutedForeground }}>Entre com a mesma conta do Horizonte em outros aparelhos para trazer e manter seus dados sincronizados.</Text>
          <TextInput accessibilityLabel="E-mail da nuvem" autoCapitalize="none" autoCorrect={false} keyboardType="email-address" placeholder="E-mail" placeholderTextColor={colors.mutedForeground} value={email} onChangeText={setEmail} style={input} />
          <TextInput accessibilityLabel="Senha da nuvem" secureTextEntry autoCapitalize="none" placeholder="Senha" placeholderTextColor={colors.mutedForeground} value={password} onChangeText={setPassword} onSubmitEditing={() => { if (!loginDisabled) void signIn() }} style={input} />
          {!!error && <Text style={{ color: colors.destructive }}>{error}</Text>}
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Entrar na nuvem" disabled={loginDisabled} onPress={signIn} style={[button(true), loginDisabled && { opacity: 0.5 }]}>
            {busy ? <ActivityIndicator color="#FFF" /> : <Text style={styles.primaryText}>Entrar</Text>}
          </TouchableOpacity>
        </>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  box: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 16, padding: 16, gap: 12, marginBottom: 16 },
  embedded: { gap: 12, marginBottom: 12 },
  title: { fontSize: 16, fontWeight: '700' },
  input: { borderWidth: 1, borderRadius: 12, padding: 12, fontSize: 16 },
  button: { minHeight: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 14 },
  primaryText: { color: '#FFF', fontWeight: '700' },
  row: { flexDirection: 'row', gap: 8 },
  flex: { flex: 1 },
})
