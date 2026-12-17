// components/SyncButton.tsx — botão "Atualizar dados" do PC: sincroniza com a nuvem e recarrega o app.
import React, { useCallback, useEffect, useState } from 'react'
import { Text, TouchableOpacity, StyleSheet, View } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { useTheme } from '@/hooks/useTheme'

type CloudStatus = { enabled: boolean; online: boolean | null; pending: number; conflicts: string[]; lastSync: string | null; error: string | null }

export function describeStatus(s: CloudStatus | null): string {
  if (!s) return ''
  if (!s.enabled) return 'Nuvem não configurada'
  if (s.conflicts.length) return `${s.conflicts.length} conflito(s) a resolver`
  if (s.error) return s.online === false ? 'Sem conexão com a nuvem' : s.error
  if (s.pending) return `${s.pending} alteração(ões) a enviar`
  if (s.lastSync) return `Atualizado às ${new Date(s.lastSync).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`
  return ''
}

async function call(route: string, body?: object): Promise<CloudStatus> {
  const res = await fetch(route, body ? { method: 'POST', body: JSON.stringify(body) } : undefined)
  if (!res.ok) throw new Error(`O servidor respondeu ${res.status}.`)
  return res.json()
}

export function SyncButton() {
  const { colors } = useTheme()
  const [status, setStatus] = useState<CloudStatus | null>(null)
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)

  useEffect(() => { call('/api/cloud/status').then(setStatus, () => undefined) }, [])

  const run = useCallback(async () => {
    if (busy) return
    setBusy(true); setFailure(null)
    try {
      let result = await call('/api/cloud/sync', {})
      if (result.conflicts.length) {
        const keys = result.conflicts.length
        if (window.confirm(`${keys} item(ns) foram alterados neste PC e na nuvem.\n\nOK: usar os dados da nuvem (descarta a alteração deste PC).\nCancelar: decidir de outra forma.`)) {
          result = await call('/api/cloud/sync', { resolve: 'cloud' })
        } else if (window.confirm('Manter os dados deste PC e sobrescrever a nuvem?')) {
          result = await call('/api/cloud/sync', { resolve: 'local' })
        }
      }
      setStatus(result)
      if (result.enabled && !result.error && !result.conflicts.length) window.location.reload()
    } catch (e: any) {
      setFailure(String(e?.message || e))
    } finally {
      setBusy(false)
    }
  }, [busy])

  const text = failure || describeStatus(status)
  return (
    <View style={styles.wrap}>
      <TouchableOpacity
        accessibilityRole="button"
        accessibilityLabel="Atualizar dados"
        accessibilityState={{ busy }}
        onPress={run}
        activeOpacity={0.7}
        style={[styles.button, { borderColor: colors.border }]}
      >
        <Ionicons name="sync-outline" size={18} color={colors.primary} />
        <Text style={[styles.label, { color: colors.foreground }]}>{busy ? 'Atualizando…' : 'Atualizar dados'}</Text>
      </TouchableOpacity>
      {!!text && <Text accessibilityLiveRegion="polite" style={[styles.caption, { color: failure ? colors.destructive : colors.mutedForeground }]}>{text}</Text>}
    </View>
  )
}

const styles = StyleSheet.create({
  wrap: { paddingTop: 12, gap: 6 },
  button: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, paddingHorizontal: 12, borderRadius: 10, borderWidth: 1 },
  label: { fontSize: 14, fontWeight: '600' },
  caption: { fontSize: 12, paddingHorizontal: 4 },
})
