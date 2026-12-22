// components/addTransactionBento.tsx — layout PC (largo) do "Novo lançamento", igual ao protótipo Bento aprovado.
// Toda a lógica (estado, validação, salvar) continua em app/add-transaction.tsx; aqui só há apresentação.
import React, { useEffect, useMemo, useRef, useState } from 'react'
import { View, Text, TouchableOpacity, TextInput, ScrollView, StyleSheet, ViewStyle, Platform, Pressable, Modal, Keyboard, useWindowDimensions } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Ionicons } from '@expo/vector-icons'
import { Account, Goal, Project, RecurrenceType, Tag, Transaction, TransactionType } from '@/constants/types'
import { dayKey } from '@/lib/financialDate'
import { baseDescription } from '@/lib/descriptionMemory'
import { MAX_RECURRENCES } from '@/lib/transactionInput'
import { formatCurrency } from '@/lib/utils'
import { GradientBg, P, useBentoWide } from './bento'

type TypeTheme = { fg: string; bg: string; ln: string; hg: string; label: string; acc: string; btn: string }
const THEME: Record<TransactionType, TypeTheme> = {
  despesa: { fg: '#F87171', bg: '#3D1A1A', ln: '#6B2A2A', hg: '#2E1212', label: 'VALOR DA DESPESA', acc: 'PAGO COM', btn: 'Salvar despesa' },
  receita: { fg: '#4ADE80', bg: '#12301D', ln: '#1F4A2C', hg: '#0F2A1A', label: 'VALOR DA RECEITA', acc: 'RECEBIDO EM', btn: 'Salvar receita' },
  transferencia: { fg: '#FFFFFF', bg: '#2A2A2E', ln: '#52525B', hg: '#1F1F23', label: 'VALOR DA TRANSFERÊNCIA', acc: 'SAI DA CONTA', btn: 'Salvar transferência' },
}
const TYPE_LABEL: Record<TransactionType, string> = { despesa: 'Despesa', receita: 'Receita', transferencia: 'Transferência' }
const TYPE_ICON: Record<TransactionType, string> = { despesa: 'arrow-down', receita: 'arrow-up', transferencia: 'swap-horizontal' }
const MONTHS = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro']
const WEEKDAYS_LONG = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado']
const GRID_DAYS = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S']

const fmt = (d: Date) => `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`
const parse = (v: string) => { const [d, m, y] = v.split('/').map(Number); return new Date(y, (m || 1) - 1, d || 1) }
const longDate = (v: string) => { const d = parse(v); return `${WEEKDAYS_LONG[d.getDay()]}, ${d.getDate()} de ${MONTHS[d.getMonth()].toLowerCase()} de ${d.getFullYear()}` }

export interface AddTransactionBentoProps {
  isEditing: boolean
  saving: boolean
  loading: boolean
  type: TransactionType
  setType: (t: TransactionType) => void
  isCreditCardSelected: boolean
  amount: string
  onAmountChange: (text: string) => void
  description: string
  onDescriptionChange: (text: string) => void
  onDescriptionFocus: () => void
  onDescriptionBlur: () => void
  suggestions: Transaction[]
  applySuggestion: (tx: Transaction) => void
  accounts: Account[]
  accountId: string
  setAccountId: (id: string) => void
  targetAccountId: string
  setTargetAccountId: (id: string) => void
  tags: Tag[]
  tag: string
  setTag: (label: string) => void
  projects: Project[]
  projectId?: string
  setProjectId: (id?: string) => void
  goals: Goal[]
  goalIds: string[]
  setGoalIds: (ids: string[]) => void
  installments: number
  setInstallments: (n: number) => void
  recurrence: RecurrenceType
  setRecurrence: (r: RecurrenceType) => void
  recurrenceOptions: { value: RecurrenceType; label: string }[]
  recurrenceEnd: string
  setRecurrenceEnd: (v: string) => void
  recurrenceCount: string
  setRecurrenceCount: (v: string) => void
  /** Há outra janela por cima (escolha de recorrências): Enter e Esc são dela. */
  shortcutsBlocked: boolean
  paid: boolean
  setPaid: (v: boolean) => void
  /** Data efetiva (lançamento único/edição = data; repetição = início). */
  dateValue: string
  setDateValue: (v: string) => void
  dateLabel: string
  transactionToEdit?: Transaction
  onSubmit: () => void
  onClose: () => void
}

type Pop = null | 'from' | 'to' | 'card' | 'inst' | 'goal' | 'proj' | 'cal' | 'end'

export function AddTransactionBento(p: AddTransactionBentoProps) {
  const t = THEME[p.type]
  const { height: winH, width: winW, fontScale } = useWindowDimensions()
  // Antes: Math.min(1360, ...). Em monitores acima de ~2200 px a janela acompanha a tela, até 1600.
  const modalMaxW = Math.min(Math.min(1600, Math.max(1360, winW * 0.62)), Math.max(880, winW - 160))
  const big = winW >= 1500 && winH >= 900
  const wide = useBentoWide() // false no celular: formulário em uma coluna, tela cheia
  const insets = useSafeAreaInsets()
  const padX = wide ? 28 : 16
  const large = fontScale > 1.3 // fonte do sistema grande: compacta segmento e rótulos
  // Teclado aberto: a barra de ações já fica colada nele, então não soma a área segura de baixo.
  const [kbOpen, setKbOpen] = useState(false)
  useEffect(() => {
    if (wide || Platform.OS === 'web') return
    const a = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow', () => setKbOpen(true))
    const b = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide', () => setKbOpen(false))
    return () => { a.remove(); b.remove() }
  }, [wide])
  const [pop, setPop] = useState<Pop>(null)
  const closePop = () => setPop(null)
  const togglePop = (k: Exclude<Pop, null>) => setPop(cur => (cur === k ? null : k))

  const numeric = Number(p.amount.replace(/\./g, '').replace(',', '.')) || 0
  const cashAccounts = useMemo(() => p.accounts.filter(a => a.type !== 'cartao_credito'), [p.accounts])
  const cardAccounts = useMemo(() => p.accounts.filter(a => a.type === 'cartao_credito'), [p.accounts])
  const account = p.accounts.find(a => a.id === p.accountId)
  const targetAccount = p.accounts.find(a => a.id === p.targetAccountId)
  const credit = p.isCreditCardSelected
  const canInstall = credit && !p.isEditing

  // Clique fora de um menu aberto fecha o menu (sem camada por cima, para não bloquear os cliques nas opções).
  useEffect(() => {
    if (!pop || typeof document === 'undefined') return
    const onDown = (e: MouseEvent) => {
      const el = e.target as HTMLElement | null
      if (el && el.closest && el.closest('[data-bpop]')) return
      setPop(null)
    }
    document.addEventListener('mousedown', onDown, true)
    return () => document.removeEventListener('mousedown', onDown, true)
  }, [pop])

  // Atalhos: Enter salva, Esc fecha (primeiro fecha o menu aberto).
  // Fase de captura: o TextInput da web para a propagação da tecla, e o atalho não chegava com o cursor num campo.
  const tabNav = useRef(false) // o foco atual veio do Tab (e não do mouse nem de uma janela que fechou)
  useEffect(() => {
    if (typeof window === 'undefined' || !window.addEventListener) return
    const onMouse = () => { tabNav.current = false }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Tab') tabNav.current = true
      if (p.shortcutsBlocked || e.repeat || e.isComposing) return
      if (e.key === 'Escape') {
        e.preventDefault()
        if (pop) setPop(null)
        else if (!p.saving) p.onClose()
      } else if (e.key === 'Enter' && !e.shiftKey && !e.ctrlKey && !e.altKey && !e.metaKey && !pop) {
        const el = e.target as HTMLElement | null
        // Botão focado pelo teclado (Tab) é acionado pelo Enter; botão só clicado com o mouse não é repetido: o Enter salva.
        if (el && (el.tagName === 'BUTTON' || el.getAttribute?.('role') === 'button') && tabNav.current) return
        e.preventDefault()
        e.stopPropagation()
        if (!p.saving && !p.loading) p.onSubmit()
      }
    }
    window.addEventListener('keydown', onKey, true)
    window.addEventListener('mousedown', onMouse, true)
    return () => { window.removeEventListener('keydown', onKey, true); window.removeEventListener('mousedown', onMouse, true) }
  })

  // Saldo de uma conta depois deste lançamento: tira o efeito do original (edição) e soma o novo.
  // Mesma regra de calculateAccountBalances: não pago ou com data futura não mexe no saldo.
  const todayKey = dayKey(new Date())
  const future = dayKey(parse(p.dateValue)) > todayKey
  const orig = p.transactionToEdit
  const balanceWith = (acc: Account) => {
    const effect = (type: TransactionType, amount: number, from?: string, to?: string) =>
      (from === acc.id ? (type === 'receita' ? amount : -amount) : 0) + (type === 'transferencia' && to === acc.id ? amount : 0)
    let bal = acc.balance
    if (orig && orig.paid && dayKey(orig.date) <= todayKey) bal -= effect(orig.type, orig.amount, orig.accountId, orig.targetAccountId)
    if (p.paid && !future) bal += effect(p.type, numeric, p.accountId, p.targetAccountId)
    return bal
  }
  const balanceAfter = !account || credit ? null : balanceWith(account)
  const refund = credit && p.type === 'receita' // estorno já existente no cartão
  const unpaidLabel = p.type === 'receita' ? 'não recebido' : p.type === 'transferencia' ? 'não feita' : 'não pago'
  // Editar nunca cria lançamentos: "Repetir" só aparece para quem já é recorrente (para tirar a marca ou trocar a frequência da série).
  const wasRecurring = !!orig && orig.recurrence !== 'unica'
  const inSeries = wasRecurring && (!!orig?.groupId || /^\d+-\d+$/.test(orig?.id ?? ''))

  const today = fmt(new Date())
  const yesterday = (() => { const d = new Date(); d.setDate(d.getDate() - 1); return fmt(d) })()
  const quick: 'hoje' | 'ontem' | 'outra' = p.dateValue === today ? 'hoje' : p.dateValue === yesterday ? 'ontem' : 'outra'
  const recurring = p.recurrence !== 'unica'

  const chipStyle = (on: boolean): ViewStyle => ({ borderColor: on ? t.ln : P.line, backgroundColor: on ? t.bg : P.bg })
  const chipText = (on: boolean) => ({ color: on ? t.fg : P.text2 })

  const AccountList = ({ list, value, onPick, label }: { list: Account[]; value: string; onPick: (id: string) => void; label: string }) => (
    <PopBox>
      {list.map(a => (
        <Row key={a.id} on={a.id === value} color={t.fg} label={`${label}: ${a.name}`} onPress={() => { onPick(a.id); closePop() }}>
          <View style={[s.dot, { backgroundColor: a.color }]} />
          <Text style={s.rowText} numberOfLines={1}>{a.name}</Text>
          {a.type !== 'cartao_credito' && <Text style={s.rowSub}>{formatCurrency(a.balance)}</Text>}
        </Row>
      ))}
    </PopBox>
  )

  const AccountField = ({ k, caption, acc, list, onPick, label }: { k: 'from' | 'to' | 'card'; caption: string; acc?: Account; list: Account[]; onPick: (id: string) => void; label: string }) => (
    <View {...BP} style={[s.anchor, pop === k && s.anchorOpen]}>
      <Field accessibilityLabel={`${caption}: ${acc?.name || 'selecione'}`} caption={caption} value={acc?.name || 'Selecionar'} muted={!acc} onPress={() => togglePop(k)}
        icon={<View style={[s.ic, { backgroundColor: (acc?.color || P.line) + '33' }]}><Text style={{ color: acc?.color || P.muted, fontWeight: '800' }}>{(acc?.name || '?').charAt(0).toUpperCase()}</Text></View>} />
      {pop === k && <AccountList list={list} value={acc?.id || ''} onPick={onPick} label={label} />}
    </View>
  )

  const sectionLabel = (text: string) => <Text style={s.lbl}>{text}</Text>

  return (
    <View style={s.root} testID="add-transaction-bento">
      <View style={[s.scroll, wide ? { height: winH } : { padding: 0, alignItems: 'stretch', justifyContent: 'flex-start' }]} pointerEvents={p.saving ? 'none' : 'auto'}>
        <View style={[s.modal, wide ? { maxHeight: winH - 48, maxWidth: modalMaxW } : { maxWidth: undefined, maxHeight: undefined, flex: 1, borderRadius: 0, borderWidth: 0 }]}>
          <View style={[s.head, { paddingHorizontal: padX }, !wide && { paddingTop: insets.top + 12 }]}>
            <Text style={[s.title, { flexShrink: 1 }]} numberOfLines={1} maxFontSizeMultiplier={1.3}>{p.isEditing ? 'Editar lançamento' : 'Novo lançamento'}</Text>
            {wide && <View style={s.kbd}><Text style={s.kbdText}>N</Text></View>}
            <TouchableOpacity accessibilityRole="button" accessibilityLabel="Fechar lançamento" disabled={p.saving} accessibilityState={{ disabled: p.saving }} onPress={p.onClose} style={[s.x, !wide && { width: 44, height: 44, borderRadius: 22 }]}>
              <Ionicons name="close" size={18} color={P.muted} />
            </TouchableOpacity>
          </View>

          <View style={[s.seg, { marginHorizontal: padX, opacity: credit ? 0.5 : 1 }]} pointerEvents={credit ? 'none' : 'auto'}>
            {(['despesa', 'receita', 'transferencia'] as TransactionType[]).map(k => {
              const on = p.type === k
              return (
                <TouchableOpacity key={k} accessibilityRole="button" accessibilityLabel={`Tipo: ${k}`} accessibilityState={{ selected: on, disabled: credit }} disabled={credit}
                  style={[s.segBtn, !wide && { paddingHorizontal: 4, minHeight: 44, flexGrow: k === 'transferencia' ? 1.35 : 1 }, on && { backgroundColor: THEME[k].bg, borderColor: THEME[k].ln }]} onPress={() => { p.setType(k); closePop() }}>
                  {!((large || winW < 400) && !wide) && <Ionicons name={TYPE_ICON[k] as any} size={14} color={on ? THEME[k].fg : P.muted} />}
                  <Text style={[s.segText, !wide && { fontSize: 13 }, { color: on ? THEME[k].fg : P.muted }]} numberOfLines={1} maxFontSizeMultiplier={1.25}>{TYPE_LABEL[k]}</Text>
                </TouchableOpacity>
              )
            })}
          </View>
          {credit && <Text style={s.hint}>{refund ? 'Estorno no cartão' : '* Cartões aceitam apenas despesas'}</Text>}

          <ScrollView keyboardShouldPersistTaps="handled" keyboardDismissMode={wide ? 'none' : 'on-drag'} automaticallyAdjustKeyboardInsets={Platform.OS === 'ios'} style={[s.bodyScroll, s.darkScroll]} showsVerticalScrollIndicator>
          <View style={[s.body, !wide && { flexDirection: 'column', paddingHorizontal: padX, gap: 16 }]}>
            {/* ---------- ESQUERDA: hero ---------- */}
            <View style={[s.hero, !wide && { flexGrow: 0, flexShrink: 0, flexBasis: 'auto' }, { borderColor: t.ln }, pop === 'cal' && { zIndex: 70 }]}>
              <GradientBg from={t.hg} to={P.card} stop={0.7} radius={26} />
              <Text style={s.lbl}>{t.label}</Text>
              <View style={s.amtRow}>
                <Text style={[s.amtPrefix, big && { fontSize: 28 }]} maxFontSizeMultiplier={1.2}>R$</Text>
                <TextInput
                  style={[s.amtInput, !wide && { fontSize: 40, letterSpacing: -1 }, big && { fontSize: 72 }, { color: t.fg }, { outlineStyle: 'none' } as any]}
                  accessibilityLabel="Valor do lançamento"
                  value={p.amount}
                  onChangeText={p.onAmountChange}
                  placeholder="0,00"
                  keyboardType="numeric"
                  placeholderTextColor="#52525B"
                  autoFocus={wide}
                  maxFontSizeMultiplier={1.2}
                />
              </View>

              <View>
                <TextInput
                  style={[s.desc, { outlineStyle: 'none' } as any]}
                  maxFontSizeMultiplier={1.4}
                  accessibilityLabel="Descrição do lançamento"
                  value={p.description}
                  onChangeText={p.onDescriptionChange}
                  onFocus={p.onDescriptionFocus}
                  onBlur={p.onDescriptionBlur}
                  placeholder="Descrição (ex.: Mercado, Salário…)"
                  placeholderTextColor="#52525B"
                />
                {/* preventDefault no mouse mantém o foco no campo: sem isso a lista some antes de o clique terminar. */}
                {p.suggestions.length > 0 && (
                  <View style={s.sugBox} {...(Platform.OS === 'web' ? { onMouseDown: (e: any) => e.preventDefault() } : null) as any}>
                    <Text style={s.sugHint}>Usar lançamento anterior</Text>
                    {p.suggestions.map(sg => {
                      const acc = p.accounts.find(a => a.id === sg.accountId)
                      return (
                        <TouchableOpacity key={sg.id} accessibilityRole="button" accessibilityLabel={`Usar lançamento anterior: ${baseDescription(sg.description)}`} style={s.sugRow} onPress={() => p.applySuggestion(sg)}>
                          <Ionicons name="time-outline" size={16} color={P.muted} />
                          <View style={{ flex: 1 }}>
                            <Text style={s.sugTitle} numberOfLines={1}>{baseDescription(sg.description)}</Text>
                            <Text style={s.sugMeta} numberOfLines={1}>{[acc?.name, sg.tag].filter(Boolean).join(' · ')}</Text>
                          </View>
                        </TouchableOpacity>
                      )
                    })}
                  </View>
                )}
              </View>

              <Text style={[s.lbl, { marginTop: 16, marginBottom: 0 }]}>{recurring && !p.isEditing ? 'INICIA EM' : credit ? 'DATA DA COMPRA' : 'DATA'}</Text>
              <View {...BP} style={[s.anchor, pop === 'cal' && s.anchorOpen]}>
                <View style={s.chips}>
                  <Chip label="Hoje" a11y="Data: hoje" on={quick === 'hoje'} t={t} onPress={() => { p.setDateValue(today); closePop() }} />
                  <Chip label="Ontem" a11y="Data: ontem" on={quick === 'ontem'} t={t} onPress={() => { p.setDateValue(yesterday); closePop() }} />
                  <Chip label={quick === 'outra' ? p.dateValue : 'Outra data…'} a11y="Data do lançamento" on={quick === 'outra' || pop === 'cal'} t={t} icon="calendar-outline" onPress={() => togglePop('cal')} />
                </View>
                {pop === 'cal' && (
                  <CalendarPop
                    wide={wide}
                    onClose={closePop}
                    value={p.dateValue}
                    today={today}
                    color={t.fg}
                    onConfirm={v => { p.setDateValue(v); closePop() }}
                  />
                )}
              </View>

              <View style={s.chips}>
                {(p.isEditing ? wasRecurring : !(credit && p.installments > 1)) && (
                  <Chip label="Repetir" a11y={recurring ? 'Repetição ativada' : 'Ativar repetição'} on={recurring} t={t} icon="repeat" onPress={() => { if (recurring) p.setRecurrence('unica'); else if (p.isEditing) p.setRecurrence(orig!.recurrence); else { p.setRecurrence('mensal'); p.setInstallments(1) } }} />
                )}
                {!credit && <Chip label={`Ainda ${unpaidLabel}`} a11y={`Lançamento ainda ${unpaidLabel}`} on={!p.paid} t={t} icon="time-outline" onPress={() => p.setPaid(!p.paid)} />}
              </View>

              {recurring && p.isEditing && inSeries && (
                <View style={s.recBox}>
                  <View style={s.chips}>
                    {p.recurrenceOptions.filter(o => o.value !== 'unica').map(o => (
                      <Chip key={o.value} label={o.label} a11y={`Repetição: ${o.label}`} on={p.recurrence === o.value} t={t} onPress={() => p.setRecurrence(o.value)} />
                    ))}
                  </View>
                  <Text style={[s.sub, { marginTop: 8 }]}>Trocar a frequência só muda as datas da série. Editar não cria nem apaga lançamentos.</Text>
                </View>
              )}
              {recurring && !p.isEditing && (
                <View style={s.recBox}>
                  <View style={s.chips}>
                    {p.recurrenceOptions.filter(o => o.value !== 'unica').map(o => (
                      <Chip key={o.value} label={o.label} a11y={`Repetição: ${o.label}`} on={p.recurrence === o.value} t={t} onPress={() => p.setRecurrence(o.value)} />
                    ))}
                  </View>
                  <View style={[s.chips, { alignItems: 'center' }]}>
                    <TouchableOpacity accessibilityRole="button" accessibilityLabel="Fim da repetição" style={[s.chip, { maxWidth: '100%', minHeight: wide ? 40 : 44 }, chipStyle(!!p.recurrenceEnd)]} onPress={() => togglePop('end')}>
                      <Ionicons name="calendar-outline" size={13} color={p.recurrenceEnd ? t.fg : P.muted} />
                      <Text style={[s.chipText, chipText(!!p.recurrenceEnd), { flexShrink: 1 }]} numberOfLines={1} maxFontSizeMultiplier={1.3}>{p.recurrenceEnd ? `Termina em ${p.recurrenceEnd}` : 'Termina em (opcional)'}</Text>
                    </TouchableOpacity>
                    {!!p.recurrenceEnd && (
                      <TouchableOpacity accessibilityRole="button" accessibilityLabel="Remover data final" onPress={() => p.setRecurrenceEnd('')}>
                        <Text style={{ color: t.fg, fontSize: 12, fontWeight: '700', paddingVertical: 8 }}>Remover data final</Text>
                      </TouchableOpacity>
                    )}
                  </View>
                  {pop === 'end' && (
                    <CalendarPop
                      wide={wide}
                      onClose={closePop}
                      value={p.recurrenceEnd || p.dateValue}
                      today={today}
                      color={t.fg}
                      onConfirm={v => { p.setRecurrenceEnd(v); closePop() }}
                    />
                  )}
                  {!p.recurrenceEnd && (
                    <View style={{ gap: 6 }}>
                      <View style={s.countRow}>
                        <Text style={s.sub}>Quantidade de repetições</Text>
                        <TextInput accessibilityLabel="Quantidade de repetições" value={p.recurrenceCount} onChangeText={p.setRecurrenceCount} keyboardType="number-pad" maxLength={4} style={[s.countInput, { outlineStyle: 'none' } as any]} />
                      </View>
                      <Text style={s.sub}>Inclui a primeira ocorrência. Serão criados {p.recurrenceCount || '0'} lançamentos. Máximo: {MAX_RECURRENCES}. Para repetir até uma data, defina o término acima.</Text>
                    </View>
                  )}
                </View>
              )}

              <View style={s.sum}>
                <View style={s.sumBox}>
                  {credit ? (
                    <>
                      <Text style={s.sumLbl}>{refund ? 'Valor do estorno' : p.installments > 1 ? (p.isEditing ? `Valor desta parcela (compra em ${p.installments}x)` : `${p.installments}x no cartão`) : 'À vista no cartão'}</Text>
                      <Text style={s.sumVal}>{/* Na edição o valor já é o da parcela. */}{formatCurrency(p.isEditing ? numeric : numeric / Math.max(1, p.installments))}</Text>
                    </>
                  ) : (
                    <>
                      <Text style={s.sumLbl}>{!p.paid ? `Saldo da conta (${unpaidLabel}, sem efeito ainda)` : future ? 'Saldo da conta (só muda na data)' : 'Saldo da conta depois'}</Text>
                      <Text style={[s.sumVal, balanceAfter !== null && balanceAfter < 0 && { color: P.down }]}>{balanceAfter === null ? '—' : formatCurrency(balanceAfter)}</Text>
                    </>
                  )}
                </View>
                {p.type === 'transferencia' && targetAccount && p.paid && !future && (
                  <View style={[s.sumBox, { marginTop: 8 }]}>
                    <Text style={s.sumLbl}>Saldo de {targetAccount.name} depois</Text>
                    <Text style={s.sumVal}>{formatCurrency(balanceWith(targetAccount))}</Text>
                  </View>
                )}
              </View>
            </View>

            {/* ---------- DIREITA: formulário ---------- */}
            <View style={[s.form, !wide && { flexGrow: 0, flexShrink: 0, flexBasis: 'auto' }]}>
              {!credit && <AccountField k="from" caption={t.acc} acc={account} list={cashAccounts} onPick={p.setAccountId} label="Conta de origem" />}
              {p.type === 'transferencia' && (
                <AccountField k="to" caption="PARA A CONTA" acc={targetAccount} list={cashAccounts.filter(a => a.id !== p.accountId)} onPick={p.setTargetAccountId} label="Conta de destino" />
              )}

              {p.type !== 'transferencia' && (
                <View>
                  {sectionLabel('CATEGORIA')}
                  <View style={s.cats}>
                    {p.tags.map(tg => {
                      const on = p.tag === tg.label
                      return (
                        <TouchableOpacity key={tg.id} accessibilityRole="button" accessibilityLabel={`Categoria: ${tg.label}`} accessibilityState={{ selected: on }}
                          style={[s.cat, wide && s.catWide, on && { backgroundColor: t.bg, borderColor: t.ln }]} onPress={() => p.setTag(tg.label)}>
                          <Ionicons name={(tg.icon || 'pricetag-outline') as any} size={19} color={on ? t.fg : tg.color} />
                          <Text style={[s.catText, { color: on ? t.fg : P.text2 }]} numberOfLines={1} maxFontSizeMultiplier={1.25}>{tg.label}</Text>
                        </TouchableOpacity>
                      )
                    })}
                  </View>
                </View>
              )}

              {p.type === 'despesa' && cardAccounts.length > 0 && (
                <View>
                  {sectionLabel('FORMA DE PAGAMENTO')}
                  <View style={s.pm}>
                    {([['debito', 'Débito / conta', 'wallet-outline'], ['credito', 'Crédito', 'card-outline']] as const).map(([k, label, icon]) => {
                      const on = (k === 'credito') === credit
                      return (
                        <TouchableOpacity key={k} accessibilityRole="button" accessibilityLabel={`Forma de pagamento: ${label}`} accessibilityState={{ selected: on }}
                          style={[s.cat, { flex: 1 }, on && { backgroundColor: t.bg, borderColor: t.ln }]}
                          onPress={() => { if (on) return; closePop(); p.setAccountId(k === 'credito' ? cardAccounts[0].id : cashAccounts[0]?.id ?? p.accountId) }}>
                          <Ionicons name={icon as any} size={19} color={on ? t.fg : P.muted} />
                          <Text style={[s.catText, { color: on ? t.fg : P.text2 }]} numberOfLines={2} maxFontSizeMultiplier={1.3}>{label}</Text>
                        </TouchableOpacity>
                      )
                    })}
                  </View>
                </View>
              )}

              {credit && (
                <View style={[s.two, !wide && { flexDirection: 'column' }]}>
                  <View style={wide ? { flex: 1 } : undefined}><AccountField k="card" caption="CARTÃO" acc={account} list={cardAccounts} onPick={p.setAccountId} label="Conta de origem" /></View>
                  {canInstall && (
                    <View {...BP} style={[s.anchor, wide && { flex: 1 }, pop === 'inst' && s.anchorOpen]}>
                      <Field accessibilityLabel={`Parcelamento: ${p.installments === 1 ? 'à vista' : p.installments + ' parcelas'}`} caption="PARCELAS" value={p.installments === 1 ? `1x de ${formatCurrency(numeric)}` : `${p.installments}x de ${formatCurrency(numeric / p.installments)}`} onPress={() => togglePop('inst')}
                        icon={<View style={[s.ic, { backgroundColor: t.bg }]}><Ionicons name="close" size={15} color={t.fg} /></View>} />
                      {pop === 'inst' && (
                        <PopBox maxHeight={300}>
                          <ScrollView nestedScrollEnabled showsVerticalScrollIndicator={false}>
                            {Array.from({ length: 24 }, (_, i) => i + 1).map(n => (
                              <Row key={n} on={p.installments === n} color={t.fg} label={`${n} parcela${n > 1 ? 's' : ''}`} onPress={() => { p.setInstallments(n); if (n > 1) p.setRecurrence('unica'); closePop() }}>
                                <Text style={[s.rowText, { flex: 0, fontWeight: '800', minWidth: 34 }]}>{n}x</Text>
                                <Text style={[s.rowSub, { flex: 1, textAlign: 'left' }]}>de {formatCurrency(numeric / n)}</Text>
                                <Text style={s.rowSub}>{n === 1 ? 'à vista' : 'sem juros'}</Text>
                              </Row>
                            ))}
                          </ScrollView>
                        </PopBox>
                      )}
                    </View>
                  )}
                </View>
              )}

              {(p.goals.length > 0 || p.projects.length > 0) && (
                <View style={[s.two, !wide && { flexDirection: 'column' }]}>
                  {p.goals.length > 0 && (
                    <View {...BP} style={[s.anchor, wide && { flex: 1 }, pop === 'goal' && s.anchorOpen]}>
                      <Field accessibilityLabel="Metas relacionadas" caption="META" muted={p.goalIds.length === 0}
                        value={p.goalIds.length === 0 ? 'Nenhuma' : p.goalIds.length === 1 ? (p.goals.find(g => g.id === p.goalIds[0])?.name || '1 meta') : `${p.goalIds.length} metas`}
                        onPress={() => togglePop('goal')}
                        icon={<View style={[s.ic, { backgroundColor: P.upBg }]}><Ionicons name="flag-outline" size={15} color={P.upSoft} /></View>} />
                      {pop === 'goal' && (
                        <PopBox up>
                          <Row on={p.goalIds.length === 0} color={t.fg} label="Meta: nenhuma" onPress={() => { p.setGoalIds([]); closePop() }}><Text style={s.rowText}>Nenhuma</Text></Row>
                          {p.goals.map((g: any) => {
                            const on = p.goalIds.includes(g.id)
                            return (
                              <Row key={g.id} on={on} color={t.fg} label={`Meta: ${g.name}`} onPress={() => p.setGoalIds(on ? p.goalIds.filter(id => id !== g.id) : [...p.goalIds, g.id])}>
                                <View style={[s.dot, { backgroundColor: g.color }]} /><Text style={s.rowText} numberOfLines={1}>{g.name}</Text>
                              </Row>
                            )
                          })}
                          {p.goalIds.length > 1 && <Text style={s.popNote}>O valor é dividido igualmente entre as metas.</Text>}
                        </PopBox>
                      )}
                    </View>
                  )}
                  {p.projects.length > 0 && (
                    <View {...BP} style={[s.anchor, wide && { flex: 1 }, pop === 'proj' && s.anchorOpen]}>
                      <Field accessibilityLabel="Projeto (centro de custo)" caption="PROJETO" muted={!p.projectId}
                        value={p.projects.find(x => x.id === p.projectId)?.name || 'Nenhum'}
                        onPress={() => togglePop('proj')}
                        icon={<View style={[s.ic, { backgroundColor: '#13264A' }]}><Ionicons name="briefcase-outline" size={15} color="#93C5FD" /></View>} />
                      {pop === 'proj' && (
                        <PopBox up>
                          <Row on={!p.projectId} color={t.fg} label="Projeto: nenhum" onPress={() => { p.setProjectId(undefined); closePop() }}><Text style={s.rowText}>Nenhum</Text></Row>
                          {p.projects.map(pr => (
                            <Row key={pr.id} on={p.projectId === pr.id} color={t.fg} label={`Projeto: ${pr.name}`} onPress={() => { p.setProjectId(pr.id); closePop() }}>
                              <View style={[s.dot, { backgroundColor: pr.color }]} /><Text style={s.rowText} numberOfLines={1}>{pr.name}</Text>
                            </Row>
                          ))}
                        </PopBox>
                      )}
                    </View>
                  )}
                </View>
              )}
            </View>
          </View>

          </ScrollView>
          <View style={[s.foot, { paddingHorizontal: padX }, !wide && { paddingBottom: (kbOpen ? 0 : insets.bottom) + 12, paddingTop: 12 }]}>
            {wide ? <Text style={s.footHint}>Enter salva · Esc fecha</Text> : <View style={{ flex: 0 }} />}
            <TouchableOpacity accessibilityRole="button" accessibilityLabel="Cancelar" disabled={p.saving} onPress={p.onClose} style={[s.btnGhost, !wide && { paddingHorizontal: 16, minHeight: 48, justifyContent: 'center' }]}>
              <Text style={s.btnGhostText} numberOfLines={1} maxFontSizeMultiplier={1.25}>Cancelar</Text>
            </TouchableOpacity>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel="Salvar lançamento" accessibilityState={{ disabled: p.saving || p.loading, busy: p.saving }} disabled={p.saving || p.loading} onPress={p.onSubmit}
              style={[s.btnPrimary, !wide && { flex: 1, alignItems: 'center', justifyContent: 'center', minHeight: 48 }, { backgroundColor: t.fg, opacity: p.saving ? 0.5 : 1 }]}>
              <Text style={[s.btnPrimaryText, { textAlign: 'center' }]} numberOfLines={2} maxFontSizeMultiplier={1.25}>{p.saving ? 'Salvando...' : p.isEditing ? 'Salvar alterações' : t.btn}</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </View>
  )
}

/* ---------- peças ---------- */

function Chip({ label, a11y, on, t, onPress, icon }: { label: string; a11y: string; on: boolean; t: TypeTheme; onPress: () => void; icon?: string }) {
  const wide = useBentoWide()
  return (
    <TouchableOpacity accessibilityRole="button" accessibilityLabel={a11y} accessibilityState={{ selected: on }} onPress={onPress}
      style={[s.chip, { maxWidth: '100%', minHeight: wide ? 40 : 44, borderColor: on ? t.ln : P.line, backgroundColor: on ? t.bg : P.bg }]}>
      {icon ? <Ionicons name={icon as any} size={13} color={on ? t.fg : P.muted} /> : null}
      <Text style={[s.chipText, { color: on ? t.fg : P.text2, flexShrink: 1 }]} numberOfLines={1} maxFontSizeMultiplier={1.3}>{label}</Text>
    </TouchableOpacity>
  )
}

function Field({ icon, caption, value, onPress, muted, accessibilityLabel }: { icon: React.ReactNode; caption: string; value: string; onPress: () => void; muted?: boolean; accessibilityLabel: string }) {
  return (
    <TouchableOpacity accessibilityRole="button" accessibilityLabel={accessibilityLabel} onPress={onPress} style={s.fld} activeOpacity={0.8}>
      {icon}
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={s.fldCap} numberOfLines={1} maxFontSizeMultiplier={1.3}>{caption}</Text>
        <Text style={[s.fldVal, muted && { color: P.muted }]} numberOfLines={1} maxFontSizeMultiplier={1.3}>{value}</Text>
      </View>
      <Ionicons name="chevron-down" size={16} color={P.muted} />
    </TouchableOpacity>
  )
}

function PopBox({ children, up, maxHeight }: { children: React.ReactNode; up?: boolean; maxHeight?: number }) {
  const wide = useBentoWide()
  const { width: winW, height: winH } = useWindowDimensions()
  const ref = useRef<View>(null)
  const [at, setAt] = useState<{ x: number; y: number; w: number; h: number } | null>(null)
  useEffect(() => {
    if (wide) ref.current?.measureInWindow((x, y, w, h) => setAt({ x, y, w, h }))
  }, [wide, winW, winH])
  // PC: lista flutuante sobre o formulário. Celular: a lista entra no fluxo (empurra o conteúdo), pois
  // filhos absolutos fora da área do ScrollView ficam cortados e sem toque no Android.
  if (!wide) return <View style={[s.pop, s.popFlow, maxHeight ? { maxHeight } : null]}>{children}</View>
  // A lista abre num Modal, por cima da janela toda: dentro do ScrollView ela era cortada e ficava atrás da linha de baixo.
  // Abre no lado pedido se couber; senão, no lado com mais espaço. Lista maior que o espaço rola por dentro.
  const gap = 6, edge = 12, want = maxHeight ?? 380
  const above = at ? at.y - gap - edge : 0
  const below = at ? winH - (at.y + at.h) - gap - edge : 0
  // Largura mínima para o valor da parcela não quebrar em duas linhas em janelas estreitas.
  const w = Math.max(at?.w ?? 0, 320)
  const x = at ? Math.max(edge, Math.min(at.x, at.x + at.w - (at.x > winW / 2 ? w : at.w))) : 0
  const openUp = up ? above >= want || above >= below : below < want && above > below
  return (
    <>
      <View ref={ref} style={StyleSheet.absoluteFill} pointerEvents="none" />
      {at && (
        <Modal transparent visible animationType="none">
          <View {...BP} style={[s.pop, { left: x, right: undefined, width: w, padding: 0, overflow: 'hidden', maxHeight: Math.min(want, openUp ? above : below) }, openUp ? { bottom: winH - at.y + gap } : { top: at.y + at.h + gap }]}>
            <ScrollView style={s.darkScroll} contentContainerStyle={{ padding: 6 }}>{children}</ScrollView>
          </View>
        </Modal>
      )}
    </>
  )
}

function Row({ children, on, color, label, onPress }: { children: React.ReactNode; on: boolean; color: string; label: string; onPress: () => void }) {
  return (
    <TouchableOpacity accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected: on }} onPress={onPress} style={[s.row, on && { backgroundColor: color + '1A' }]}>
      {children}
      {on ? <Ionicons name="checkmark" size={16} color={color} /> : <View style={{ width: 16 }} />}
    </TouchableOpacity>
  )
}

function CalendarPop({ value, today, color, onConfirm, wide, onClose }: { value: string; today: string; color: string; onConfirm: (v: string) => void; wide: boolean; onClose: () => void }) {
  const { width: winW } = useWindowDimensions()
  const [draft, setDraft] = useState(value)
  const [view, setView] = useState(() => { const d = parse(value); return new Date(d.getFullYear(), d.getMonth(), 1) })
  const [fast, setFast] = useState(false) // título tocado: escolher mês e ano
  const month = view.getMonth()
  const go = (n: number) => setView(new Date(view.getFullYear() + (fast ? n : 0), month + (fast ? 0 : n), 1))
  const first = new Date(view.getFullYear(), month, 1)
  const cells = Array.from({ length: 42 }, (_, i) => new Date(view.getFullYear(), month, 1 - first.getDay() + i))
  const box = (
    <View style={[s.calBox, { width: Math.min(340, winW - 32) }]}>
      <View style={s.calHead}>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel={fast ? 'Ano anterior do calendário' : 'Mês anterior do calendário'} style={[s.calNav, !wide && s.calNavTouch]} onPress={() => go(-1)}>
          <Ionicons name="chevron-back" size={18} color={P.text2} />
        </TouchableOpacity>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Escolher mês e ano" style={{ minHeight: wide ? 32 : 44, flexDirection: 'row', alignItems: 'center', gap: 5 }} onPress={() => setFast(v => !v)}>
          <Text style={s.calTitle}>{fast ? '' : `${MONTHS[month]} `}{view.getFullYear()}</Text>
          <Ionicons name={fast ? 'caret-up' : 'caret-down'} size={10} color={P.muted} />
        </TouchableOpacity>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel={fast ? 'Próximo ano do calendário' : 'Próximo mês do calendário'} style={[s.calNav, !wide && s.calNavTouch]} onPress={() => go(1)}>
          <Ionicons name="chevron-forward" size={18} color={P.text2} />
        </TouchableOpacity>
      </View>
      {fast ? (
        <View style={[s.calGrid, { height: 36 * 7, alignContent: 'space-around' }]}>
          {MONTHS.map((m, i) => (
            <TouchableOpacity key={m} accessibilityRole="button" accessibilityLabel={`Mês: ${m}`} accessibilityState={{ selected: i === month }} style={[s.calMonth, i === month && { borderColor: color }]} onPress={() => { setView(new Date(view.getFullYear(), i, 1)); setFast(false) }}>
              <Text style={[s.calDayText, i === month && { color }]}>{m.slice(0, 3)}</Text>
            </TouchableOpacity>
          ))}
        </View>
      ) : (
      <View style={s.calGrid}>
        {GRID_DAYS.map((d, i) => <View key={`h${i}`} style={s.calCell}><Text style={s.calWd}>{d}</Text></View>)}
        {cells.map(d => {
          const str = fmt(d)
          const other = d.getMonth() !== month
          const sel = str === draft
          const isToday = str === today
          return (
            <TouchableOpacity key={str} accessibilityRole="button" accessibilityLabel={`${d.getDate()}/${d.getMonth() + 1}/${d.getFullYear()}`} accessibilityState={{ selected: sel }} style={s.calCell} onPress={() => setDraft(str)}>
              <View style={[s.calDay, sel && { backgroundColor: color }, isToday && !sel && { borderWidth: 1, borderColor: color }]}>
                <Text style={[s.calDayText, other && { color: '#52525B' }, sel && { color: '#140A03', fontWeight: '800' }]}>{d.getDate()}</Text>
                {isToday && <View style={[s.calDot, { backgroundColor: sel ? '#140A03' : color }]} />}
              </View>
            </TouchableOpacity>
          )
        })}
      </View>
      )}
      <View style={[s.calFoot, !wide && { flexWrap: 'wrap' }]}>
        <Text style={[s.calLong, !wide && { flexBasis: '100%' }]} numberOfLines={2} maxFontSizeMultiplier={1.3}>{longDate(draft)}</Text>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Hoje" style={[s.calBtnG, !wide && s.calBtnTouch]} onPress={() => { setDraft(today); const d = parse(today); setView(new Date(d.getFullYear(), d.getMonth(), 1)) }}>
          <Text style={s.calBtnGText}>Hoje</Text>
        </TouchableOpacity>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Confirmar data" style={[s.calBtnP, !wide && s.calBtnTouch, { backgroundColor: color }]} onPress={() => onConfirm(draft)}>
          <Text style={s.calBtnPText} maxFontSizeMultiplier={1.3}>Confirmar</Text>
        </TouchableOpacity>
      </View>
    </View>
  )
  // O calendário abre numa janela própria, centralizada, por cima de tudo (e do teclado).
  // Antes, no PC: if (wide) return box (ficava cortado em janelas baixas).
  return (
    <Modal transparent visible animationType="fade" statusBarTranslucent onRequestClose={onClose}>
      <Pressable accessibilityLabel="Fechar calendário" style={s.calOverlay} onPress={onClose}>
        <Pressable {...BP} onPress={() => {}}>{box}</Pressable>
      </Pressable>
    </Modal>
  )
}

const BP = { dataSet: { bpop: '1' } } as any

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#08080A' },
  backdrop: { position: (Platform.OS === 'web' ? 'fixed' : 'absolute') as any, top: 0, left: 0, right: 0, bottom: 0, zIndex: 40 },
  scroll: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, minHeight: 0 },
  // Barra de rolagem escura (só existe na web/PC).
  darkScroll: { ...(Platform.OS === 'web' ? { scrollbarColor: '#3F3F46 transparent', scrollbarWidth: 'thin' } : null) } as any,
  bodyScroll: { flexShrink: 1, minHeight: 0 },
  modal: { width: '100%', maxWidth: 880, maxHeight: '100%', flexShrink: 1, overflow: 'hidden', backgroundColor: P.card, borderWidth: 1, borderColor: P.line, borderRadius: 32, ...({ boxShadow: '0 30px 80px rgba(0,0,0,.6)' } as any) },
  head: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingTop: 22, paddingHorizontal: 28 },
  title: { color: P.text, fontSize: 20, fontWeight: '800', letterSpacing: -0.3 },
  kbd: { borderWidth: 1, borderColor: P.line, borderRadius: 8, paddingHorizontal: 7, paddingVertical: 3 },
  kbdText: { color: P.muted, fontSize: 11 },
  x: { marginLeft: 'auto', width: 36, height: 36, borderRadius: 18, borderWidth: 1, borderColor: P.line, alignItems: 'center', justifyContent: 'center' },
  seg: { flexDirection: 'row', marginTop: 18, marginHorizontal: 28, backgroundColor: P.bg, borderWidth: 1, borderColor: P.line, borderRadius: 999, padding: 5, gap: 4 },
  segBtn: { flex: 1, flexDirection: 'row', gap: 6, alignItems: 'center', justifyContent: 'center', paddingVertical: 11, borderRadius: 999, borderWidth: 1, borderColor: 'transparent' },
  segText: { fontSize: 14, fontWeight: '700' },
  hint: { color: P.muted, fontSize: 11, textAlign: 'center', marginTop: 6 },
  body: { flexDirection: 'row', gap: 20, paddingHorizontal: 28, paddingTop: 20, paddingBottom: 24, alignItems: 'stretch' },
  hero: { flex: 1.05, minWidth: 0, borderRadius: 26, borderWidth: 1, paddingVertical: 22, paddingHorizontal: 24, backgroundColor: P.card },
  lbl: { color: P.muted, fontSize: 12, fontWeight: '600', letterSpacing: 0.3, marginBottom: 6 },
  amtRow: { flexDirection: 'row', alignItems: 'baseline', gap: 8 },
  amtPrefix: { color: P.text2, fontSize: 22, fontWeight: '600' },
  amtInput: { flex: 1, minWidth: 0, fontSize: 56, fontWeight: '800', letterSpacing: -2, padding: 0 },
  desc: { marginTop: 14, backgroundColor: P.bg, borderWidth: 1, borderColor: P.line, borderRadius: 16, paddingVertical: 12, paddingHorizontal: 14, color: P.text, fontSize: 15, fontWeight: '500' },
  sugBox: { marginTop: 6, borderWidth: 1, borderColor: P.line, borderRadius: 14, backgroundColor: P.bg, overflow: 'hidden' },
  sugHint: { color: P.muted, fontSize: 11, fontWeight: '600', paddingHorizontal: 12, paddingTop: 8, paddingBottom: 4 },
  sugRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12, paddingVertical: 10, borderTopWidth: 1, borderTopColor: P.line },
  sugTitle: { color: P.text, fontSize: 14, fontWeight: '600' },
  sugMeta: { color: P.muted, fontSize: 12, marginTop: 2 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1, borderRadius: 999, paddingVertical: 7, paddingHorizontal: 13 },
  chipText: { fontSize: 13, fontWeight: '600' },
  recBox: { marginTop: 12, gap: 2, backgroundColor: '#0E0E1066', borderWidth: 1, borderColor: P.line, borderRadius: 18, padding: 12 },
  sub: { color: P.muted, fontSize: 12, lineHeight: 17, flexShrink: 1 },
  countRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginTop: 8 },
  countInput: { width: 72, backgroundColor: P.bg, borderWidth: 1, borderColor: P.line, borderRadius: 12, paddingVertical: 6, paddingHorizontal: 10, color: P.text, fontSize: 14, textAlign: 'center' },
  sum: { marginTop: 'auto', paddingTop: 18 },
  sumBox: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12, backgroundColor: P.bg, borderWidth: 1, borderColor: P.line, borderRadius: 18, paddingVertical: 13, paddingHorizontal: 15 },
  sumLbl: { color: P.muted, fontSize: 13, flexShrink: 1 },
  sumVal: { color: P.text, fontSize: 13, fontWeight: '700' },
  form: { flex: 1, minWidth: 0, gap: 14 },
  anchor: { position: 'relative' },
  anchorOpen: { zIndex: 50 },
  fld: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: P.bg, borderWidth: 1, borderColor: P.line, borderRadius: 18, paddingVertical: 12, paddingHorizontal: 16 },
  ic: { width: 34, height: 34, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  fldCap: { color: P.muted, fontSize: 11, fontWeight: '600' },
  fldVal: { color: P.text, fontSize: 14, fontWeight: '700' },
  two: { flexDirection: 'row', gap: 12 },
  cats: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  cat: { width: '23.5%', flexGrow: 1, minWidth: 74, alignItems: 'center', gap: 3, borderWidth: 1, borderColor: P.line, backgroundColor: P.bg, borderRadius: 16, paddingVertical: 11, paddingHorizontal: 6 },
  catWide: { width: 'calc((100% - 24px) / 4)' as any, flexGrow: 0 }, // PC: 4 colunas iguais, a última não estica
  catText: { fontSize: 12, fontWeight: '600' },
  pm: { flexDirection: 'row', gap: 8 },
  pop: { position: 'absolute', left: 0, right: 0, zIndex: 60, backgroundColor: '#1D1D21', borderWidth: 1, borderColor: '#33333A', borderRadius: 18, padding: 6, ...({ boxShadow: '0 18px 40px rgba(0,0,0,.55)' } as any) },
  popFlow: { position: 'relative', left: undefined, right: undefined, zIndex: 0 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, paddingHorizontal: 12, borderRadius: 12 },
  rowText: { flex: 1, color: P.text, fontSize: 14, fontWeight: '600' },
  rowSub: { color: P.muted, fontSize: 12, textAlign: 'right' },
  popNote: { color: P.muted, fontSize: 11, paddingHorizontal: 12, paddingVertical: 6 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  calOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', alignItems: 'center', justifyContent: 'center', padding: 16 },
  calBox: { backgroundColor: '#1D1D21', borderWidth: 1, borderColor: '#33333A', borderRadius: 20, padding: 14 },
  calNavTouch: { width: 44, height: 44, borderRadius: 22 },
  calBtnTouch: { minHeight: 44, justifyContent: 'center' },
  calHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 },
  calNav: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  calTitle: { color: P.text, fontSize: 14, fontWeight: '800' },
  calGrid: { flexDirection: 'row', flexWrap: 'wrap' },
  calMonth: { width: '33.33%', height: 48, alignItems: 'center', justifyContent: 'center', borderRadius: 14, borderWidth: 1, borderColor: 'transparent' },
  calCell: { width: '14.2857%', height: 36, alignItems: 'center', justifyContent: 'center' },
  calWd: { color: P.muted, fontSize: 11, fontWeight: '700' },
  calDay: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  calDayText: { color: P.text, fontSize: 13, fontWeight: '600' },
  calDot: { position: 'absolute', bottom: 3, width: 4, height: 4, borderRadius: 2 },
  calFoot: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 10, paddingTop: 12, borderTopWidth: 1, borderTopColor: P.line },
  calLong: { flex: 1, color: P.text2, fontSize: 12, fontWeight: '600' },
  calBtnG: { borderWidth: 1, borderColor: P.line, borderRadius: 999, paddingVertical: 7, paddingHorizontal: 12 },
  calBtnGText: { color: P.text2, fontSize: 12, fontWeight: '700' },
  calBtnP: { borderRadius: 999, paddingVertical: 8, paddingHorizontal: 14 },
  calBtnPText: { color: '#140A03', fontSize: 12, fontWeight: '800' },
  foot: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingTop: 16, paddingBottom: 22, paddingHorizontal: 28, borderTopWidth: 1, borderTopColor: P.line },
  footHint: { color: P.muted, fontSize: 12, marginRight: 'auto' },
  btnGhost: { borderWidth: 1, borderColor: P.line, borderRadius: 999, paddingVertical: 13, paddingHorizontal: 26 },
  btnGhostText: { color: P.text2, fontSize: 15, fontWeight: '800' },
  btnPrimary: { borderRadius: 999, paddingVertical: 13, paddingHorizontal: 26 },
  btnPrimaryText: { color: '#140A03', fontSize: 15, fontWeight: '800' },
})
