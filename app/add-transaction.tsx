import { financialDate } from '@/lib/financialDate';
import { MAX_RECURRENCES, parseTransactionDate } from '@/lib/transactionInput';
import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  Switch,
  TextInput,
  Modal,
  Alert,
  BackHandler,
  Keyboard,
  useWindowDimensions,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '@/hooks/useTheme';
import { useStoreContext } from '@/context/StoreContext';
import { baseDescription, suggestTransactions } from '@/lib/descriptionMemory';
import type { Transaction } from '@/constants/types';
import {
  TransactionType,
  RecurrenceType,
} from '@/constants/types';
import { RecurrenceActionModal } from '@/components/RecurrenceActionModal';
import { AddTransactionBento } from '@/components/addTransactionBento';
import { useLocalSearchParams, useRouter } from 'expo-router';

const WEEK_DAYS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
const MONTHS = [
  'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro',
];

const RECURRENCE_OPTIONS: { value: RecurrenceType; label: string }[] = [
  { value: 'unica', label: 'Única' },
  { value: 'diaria', label: 'Diária' },
  { value: 'dias_uteis', label: 'Dias Úteis' },
  { value: 'semanal', label: 'Semanal' },
  { value: 'mensal', label: 'Mensal' },
  { value: 'quinto_dia_util', label: '5º Dia Útil' },
  { value: 'anual', label: 'Anual' },
];

export default function AddTransactionScreen() {
  const router = useRouter();
  const { accountId: initialAccountId, type: initialTypeStr, txId, initialDescription, initialAmount } = useLocalSearchParams<{ accountId?: string; type?: string; txId?: string; initialDescription?: string; initialAmount?: string }>();
  const initialType = (['receita', 'despesa', 'transferencia'].includes(initialTypeStr ?? '') ? initialTypeStr : 'despesa') as TransactionType;

  const { colors } = useTheme();
  const { tags, projects, goals, accounts, transactions, addTransaction, updateTransaction, loading } = useStoreContext();
  const savingRef = useRef(false);
  const [saving, setSaving] = useState(false);
  const initializedEdit = useRef<string>();
  const insets = useSafeAreaInsets();
  const { height: screenHeight, width: screenWidth, fontScale } = useWindowDimensions();
  const wide = screenWidth / fontScale >= 1100; // PC: formulário em 2 colunas
  const bento = true; // Bento escuro: janela centralizada no PC, tela cheia no celular
  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => savingRef.current);
    return () => subscription.remove();
  }, []);
  
  const transactionToEdit = useMemo(() => transactions.find(t => t.id === txId), [transactions, txId]);
  const isEditing = !!transactionToEdit;
  const hasAccounts = accounts.length > 0;

  const getFormattedDate = (offsetDays = 0) => {
    const d = new Date();
    d.setDate(d.getDate() + offsetDays);
    return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
  };

  const formatCurrencyMask = (value: string) => {
    const cleanValue = value.replace(/\D/g, '');
    const amountNumber = Number(cleanValue) / 100;
    return amountNumber.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  };

  const [type, setType] = useState<TransactionType>(initialType ?? 'despesa');
  const [description, setDescription] = useState(initialDescription || '');
  const [amount, setAmount] = useState(initialAmount ? formatCurrencyMask(String(Math.round(parseFloat(initialAmount) * 100))) : '');
  const [tag, setTag] = useState<string>('Outros');
  const [projectId, setProjectId] = useState<string | undefined>(undefined);
  const [goalIds, setGoalIds] = useState<string[]>([]);

  // Campo apagado (ou só zeros) volta a ficar vazio; antes virava "0,00" e contava como preenchido.
  const handleAmountChange = (text: string) => setAmount(Number(text.replace(/\D/g, '')) ? formatCurrencyMask(text) : '');
  const [descriptionFocused, setDescriptionFocused] = useState(false);
  // "Memória": sugestões a partir de lançamentos anteriores (só ao criar, não ao editar)
  const suggestions = useMemo(
    () => (descriptionFocused && !txId ? suggestTransactions(transactions, description) : []),
    [descriptionFocused, txId, transactions, description],
  );
  const applySuggestion = (source: Transaction) => {
    setDescription(baseDescription(source.description));
    if (source.type !== 'transferencia') setType(source.type);
    if (accounts.some((a) => a.id === source.accountId)) {
      setAccountId(source.accountId);
      const acc = accounts.find((a) => a.id === source.accountId);
      setPaid(acc?.type === 'cartao_credito' ? false : true);
    }
    if (source.tag && tags.some((t) => t.label === source.tag)) setTag(source.tag);
    setProjectId(source.projectId && projects.some((p) => p.id === source.projectId) ? source.projectId : undefined);
    setGoalIds((source.goalIds || []).filter((id) => goals.some((g) => g.id === id)));
    // O valor só é repetido para compras à vista e se o campo ainda estiver vazio
    if (!amount && !(source.totalInstallments && source.totalInstallments > 1)) {
      setAmount(formatCurrencyMask(String(Math.round(source.amount * 100))));
    }
    setDescriptionFocused(false);
  };

  const firstCashAccountId = accounts.find(account => account.type !== 'cartao_credito')?.id ?? accounts[0]?.id ?? '';
  const [accountId, setAccountId] = useState(initialAccountId ?? firstCashAccountId);
  const [recurrence, setRecurrence] = useState<RecurrenceType>('unica');
  const [paid, setPaid] = useState(true);
  const [targetAccountId, setTargetAccountId] = useState('');
  const [recurrenceActionVisible, setRecurrenceActionVisible] = useState(false);
  const [pendingTxData, setPendingTxData] = useState<any>(null);

  const [installments, setInstallments] = useState(1);

  const [date, setDate] = useState(getFormattedDate(0));
  const [recurrenceStart, setRecurrenceStart] = useState(getFormattedDate(0));
  const [recurrenceEnd, setRecurrenceEnd] = useState('');
  const [recurrenceCount, setRecurrenceCount] = useState('24');

  const [calendarTarget, setCalendarTarget] = useState<'main' | 'start' | 'end' | null>(null);
  const [calendarMonth, setCalendarMonth] = useState(new Date());
  const [isFastNavOpen, setIsFastNavOpen] = useState(false);

  const isCreditCardSelected = useMemo(() => {
    const acc = accounts.find((a) => a.id === accountId);
    return acc?.type === 'cartao_credito';
  }, [accountId, accounts]);

  // Estorno: receita que já estava num cartão (planilha/backup). Editar não pode transformá-la em despesa.
  const isCardRefund = isCreditCardSelected && type === 'receita' && transactionToEdit?.type === 'receita'
    && accounts.some(a => a.id === transactionToEdit.accountId && a.type === 'cartao_credito');

  useEffect(() => {
    // Antes: if (isCreditCardSelected && type !== 'despesa')
    if (isCreditCardSelected && type !== 'despesa' && !isCardRefund) {
      setType('despesa');
      if (!isEditing) {
        setPaid(false);
      }
    }
  }, [isCreditCardSelected, type, isEditing, isCardRefund]);

  // Novo lançamento: trocar entre cartão e conta corrente refaz o padrão de "pago"
  // (cartão fica em aberto; conta corrente já nasce paga), sem herdar o estado da conta anterior.
  useEffect(() => {
    if (!isEditing) setPaid(!isCreditCardSelected);
  }, [isCreditCardSelected, isEditing]);

  useEffect(() => {
    if (loading || isEditing) return;
    if (!accounts.some(a => a.id === accountId)) setAccountId(firstCashAccountId);
  }, [loading, accounts, accountId, firstCashAccountId, isEditing]);

  useEffect(() => {
    if (targetAccountId === accountId || !accounts.some(a => a.id === targetAccountId && a.type !== 'cartao_credito')) setTargetAccountId('');
  }, [accountId, targetAccountId, accounts]);

  useEffect(() => {
    if (!calendarTarget) return;
    Keyboard.dismiss();
    const value = calendarTarget === 'main' ? date : calendarTarget === 'start' ? recurrenceStart : recurrenceEnd || recurrenceStart;
    const [day, month, year] = value.split('/').map(Number);
    setCalendarMonth(new Date(year, month - 1, day));
    setIsFastNavOpen(false);
  // Only reset navigation when opening a date field.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [calendarTarget]);

  useEffect(() => {
    if (transactionToEdit) {
      if (initializedEdit.current === transactionToEdit.id) return;
      initializedEdit.current = transactionToEdit.id;
      setType(transactionToEdit.type);
      setDescription(transactionToEdit.description);
      setAmount(formatCurrencyMask(String(Math.round(transactionToEdit.amount * 100))));
      setAccountId(transactionToEdit.accountId);
      setTargetAccountId(transactionToEdit.targetAccountId || '');
      setRecurrence(transactionToEdit.recurrence);
      setPaid(transactionToEdit.paid);
      setTag((transactionToEdit as any).tag || 'Outros');
      setProjectId(transactionToEdit.projectId);
      setGoalIds(transactionToEdit.goalIds || []);
      setInstallments(transactionToEdit.totalInstallments || 1);
      const d = financialDate(transactionToEdit.date);
      setDate(`${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`);
      // Inicializar campos de recorrência para edição
      if (transactionToEdit.recurrenceStartDate) {
        const rs = financialDate(transactionToEdit.recurrenceStartDate);
        setRecurrenceStart(`${String(rs.getDate()).padStart(2, '0')}/${String(rs.getMonth() + 1).padStart(2, '0')}/${rs.getFullYear()}`);
      } else {
        setRecurrenceStart(`${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`);
      }
      if (transactionToEdit.recurrenceEndDate) {
        const re = financialDate(transactionToEdit.recurrenceEndDate);
        setRecurrenceEnd(`${String(re.getDate()).padStart(2, '0')}/${String(re.getMonth() + 1).padStart(2, '0')}/${re.getFullYear()}`);
      }
    } else {
      setType(initialType ?? 'despesa');
      const fallbackAccountId = accounts?.find(account => account.type !== 'cartao_credito')?.id ?? accounts?.[0]?.id ?? '';
      setAccountId(initialAccountId ?? fallbackAccountId);
      const acc = accounts?.find(a => a.id === (initialAccountId || fallbackAccountId));
      // Aberto já com um cartão: sem isto, o setType acima desfazia a regra de que cartão só aceita despesa.
      if (acc?.type === 'cartao_credito') setType('despesa');
      setPaid(acc?.type === 'cartao_credito' ? false : true);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [transactionToEdit, initialAccountId, initialType]);

  const renderCalendar = () => {
    if (!calendarTarget) return null;

    const year = calendarMonth.getFullYear();
    const month = calendarMonth.getMonth();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const firstDayOfWeek = new Date(year, month, 1).getDay();

    const days = [];
    for (let i = 0; i < firstDayOfWeek; i++) days.push(null);
    for (let i = 1; i <= daysInMonth; i++) days.push(i);

    const today = new Date();
    let currentVal = date;
    if (calendarTarget === 'start') currentVal = recurrenceStart;
    if (calendarTarget === 'end') currentVal = recurrenceEnd || date;

    const parts = currentVal.split('/');
    const parsedCurrentDate = parts.length === 3 ? new Date(Number(parts[2]), Number(parts[1]) - 1, Number(parts[0])) : new Date();

    const handleToday = () => {
      const todayStr = getFormattedDate(0);
      if (calendarTarget === 'main') setDate(todayStr);
      if (calendarTarget === 'start') setRecurrenceStart(todayStr);
      if (calendarTarget === 'end') setRecurrenceEnd(todayStr);
      setCalendarMonth(new Date());
      setCalendarTarget(null);
    };

    const fastYears = [];
    const currentYear = new Date().getFullYear();
    for (let y = currentYear - 5; y <= currentYear + 10; y++) fastYears.push(y);

    return (
      <Modal transparent={true} visible={!!calendarTarget} animationType='fade' onRequestClose={() => setCalendarTarget(null)}>
        <View style={styles.calendarOverlay}>
          <View style={[styles.calendarBox, { maxHeight: Math.max(160, screenHeight - insets.top - insets.bottom - 32), backgroundColor: colors.card, borderColor: colors.border }]}>
            <ScrollView keyboardShouldPersistTaps="handled" nestedScrollEnabled>
            {isFastNavOpen ? (
              <View style={{ height: Math.min(320, Math.max(140, screenHeight - insets.top - insets.bottom - 120)) }}>
                <Text style={[styles.calendarMonthText, { color: colors.foreground, textAlign: 'center', marginBottom: 16 }]}>Navegação Rápida</Text>
                <View style={{ flex: 1, flexDirection: 'row', gap: 12 }}>
                  <ScrollView nestedScrollEnabled showsVerticalScrollIndicator={false} style={{ flex: 1 }}>
                    {MONTHS.map((m, i) => (
                      <TouchableOpacity accessibilityRole="button" key={m} style={[styles.fastNavItem, month === i && { backgroundColor: colors.primary + '20' }]} onPress={() => { setCalendarMonth(new Date(year, i, 1)); setIsFastNavOpen(false); }}>
                        <Text style={[styles.fastNavText, { color: month === i ? colors.primary : colors.foreground }]}>{m}</Text>
                      </TouchableOpacity>
                    ))}
                  </ScrollView>
                  <ScrollView nestedScrollEnabled showsVerticalScrollIndicator={false} style={{ flex: 1 }}>
                    {fastYears.map(y => (
                      <TouchableOpacity accessibilityRole="button" key={y} style={[styles.fastNavItem, year === y && { backgroundColor: colors.primary + '20' }]} onPress={() => { setCalendarMonth(new Date(y, month, 1)); setIsFastNavOpen(false); }}>
                        <Text style={[styles.fastNavText, { color: year === y ? colors.primary : colors.foreground }]}>{y}</Text>
                      </TouchableOpacity>
                    ))}
                  </ScrollView>
                </View>
                <TouchableOpacity accessibilityRole="button" style={[styles.calendarCloseBtn, { marginTop: 10 }]} onPress={() => setIsFastNavOpen(false)}>
                  <Text style={{ color: colors.primary, fontWeight: '600' }}>Voltar</Text>
                </TouchableOpacity>
              </View>
            ) : (
              <>
                <View style={styles.calendarHeader}>
                  <TouchableOpacity accessibilityRole="button" accessibilityLabel="Mês anterior do calendário" style={styles.calendarNavBtn} onPress={() => setCalendarMonth(new Date(year, month - 1, 1))}>
                    <Ionicons name='chevron-back' size={20} color={colors.foreground} />
                  </TouchableOpacity>
                  <TouchableOpacity accessibilityRole="button" accessibilityLabel="Escolher mês e ano" onPress={() => setIsFastNavOpen(true)} style={{ flexDirection: 'row', flexShrink: 1, minHeight: 44, alignItems: 'center', gap: 4 }}>
                    <Text style={[styles.calendarMonthText, { color: colors.foreground }]}>{MONTHS[month]} {year}</Text>
                    <Ionicons name="caret-down" size={12} color={colors.mutedForeground} />
                  </TouchableOpacity>
                  <TouchableOpacity accessibilityRole="button" accessibilityLabel="Próximo mês do calendário" style={styles.calendarNavBtn} onPress={() => setCalendarMonth(new Date(year, month + 1, 1))}>
                    <Ionicons name='chevron-forward' size={20} color={colors.foreground} />
                  </TouchableOpacity>
                </View>
                <View style={styles.calendarGrid}>
                  {WEEK_DAYS.map((wd, i) => (
                    <View key={`wd-${i}`} style={styles.calendarDayCell}><Text style={{ fontSize: 10, color: colors.mutedForeground }}>{wd[0]}</Text></View>
                  ))}
                  {days.map((d, i) => {
                    if (!d) return <View key={`empty-${i}`} style={styles.calendarDayCell} />;
                    const isSelected = parsedCurrentDate.getDate() === d && parsedCurrentDate.getMonth() === month && parsedCurrentDate.getFullYear() === year;
                    const isToday = today.getDate() === d && today.getMonth() === month && today.getFullYear() === year;
                    return (
                      <TouchableOpacity accessibilityRole="button" key={`day-${d}`} accessibilityLabel={`${d}/${month + 1}/${year}`} accessibilityState={{ selected: isSelected }} style={styles.calendarDayCell} onPress={() => {
                        const newDate = `${String(d).padStart(2, '0')}/${String(month + 1).padStart(2, '0')}/${year}`;
                        if (calendarTarget === 'main') setDate(newDate);
                        if (calendarTarget === 'start') setRecurrenceStart(newDate);
                        if (calendarTarget === 'end') setRecurrenceEnd(newDate);
                        setCalendarTarget(null);
                      }}>
                        <View style={[styles.dayInner, isSelected && { backgroundColor: colors.primary }, isToday && !isSelected && { borderWidth: 1, borderColor: colors.primary }]}>
                          <Text style={{ color: isSelected ? '#FFF' : colors.foreground, fontSize: 13 }}>{d}</Text>
                        </View>
                      </TouchableOpacity>
                    );
                  })}
                </View>
                <View style={styles.calendarFooter}>
                  <TouchableOpacity accessibilityRole="button" style={styles.todayBtn} onPress={handleToday}>
                    <Ionicons name="today-outline" size={16} color={colors.primary} />
                    <Text style={{ color: colors.primary, fontWeight: '600', fontSize: 13 }}>Hoje</Text>
                  </TouchableOpacity>
                  <TouchableOpacity accessibilityRole="button" style={styles.calendarCancelBtn} onPress={() => setCalendarTarget(null)}>
                    <Text style={{ color: colors.mutedForeground, fontWeight: '500' }}>Fechar</Text>
                  </TouchableOpacity>
                </View>
              </>
            )}
            </ScrollView>
          </View>
        </View>
      </Modal>
    );
  };

  const showError = (message: string) => Platform.OS === 'web' ? alert(message) : Alert.alert('Não foi possível salvar', message);
  const persist = async (data: any, mode: 'single' | 'future' | 'all' = 'single') => {
    if (savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    try {
      if (isEditing) await updateTransaction(data, mode);
      else await addTransaction(data);
      router.back();
    } catch (error) {
      showError(error instanceof Error ? error.message : 'Tente novamente.');
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const handleSubmit = () => {
    if (savingRef.current || loading) return;
    if (txId && !transactionToEdit) { showError('Lançamento não encontrado.'); return; }
    if (!accounts.some(a => a.id === accountId)) { showError('Selecione uma conta válida.'); return; }
    const numericAmount = Number(amount.replace(/\./g, '').replace(',', '.'));
    if (!Number.isFinite(numericAmount) || numericAmount <= 0 || !Number.isSafeInteger(Math.round(numericAmount * 100))) {
      showError('Informe um valor válido maior que zero.'); return;
    }
    if (type === 'transferencia' && (targetAccountId === accountId || !accounts.some(a => a.id === targetAccountId && a.type !== 'cartao_credito'))) {
      showError('Selecione uma conta de destino diferente da origem.');
      return;
    }

    const parseToISO = (value: string) => {
      const day = parseTransactionDate(value);
      return financialDate(day).toISOString();
    };
    try {

      const isInstallment = isCreditCardSelected && installments > 1;
      if (!isEditing && isInstallment && Math.round(numericAmount * 100) < installments) {
        showError('O valor deve permitir pelo menos um centavo por parcela.'); return;
      }
      const finalRecurrence = isInstallment ? 'unica' : recurrence;
      let calculatedMaxRecurrences = Number(recurrenceCount);

      if (finalRecurrence !== 'unica' && recurrenceEnd) {
        const startD = new Date(parseToISO(recurrenceStart));
        const endD = new Date(parseToISO(recurrenceEnd));
        if (endD < startD) {
          showError('A data de fim não pode ser antes da data de início.');
          return;
        }
        if (finalRecurrence === 'mensal' || finalRecurrence === 'quinto_dia_util') {
          calculatedMaxRecurrences = (endD.getFullYear() - startD.getFullYear()) * 12 + (endD.getMonth() - startD.getMonth()) + 1;
        } else if (finalRecurrence === 'anual') {
          calculatedMaxRecurrences = (endD.getFullYear() - startD.getFullYear()) + 1;
        } else if (finalRecurrence === 'semanal') {
          calculatedMaxRecurrences = Math.floor(Math.abs(endD.getTime() - startD.getTime()) / (1000 * 60 * 60 * 24 * 7)) + 1;
        } else if (finalRecurrence === 'diaria') {
          calculatedMaxRecurrences = Math.ceil(Math.abs(endD.getTime() - startD.getTime()) / (1000 * 60 * 60 * 24)) + 1;
        } else if (finalRecurrence === 'dias_uteis') {
          let count = 0;
          let cur = new Date(startD);
          while (cur <= endD) {
            const day = cur.getDay();
            if (day !== 0 && day !== 6) count++;
            cur.setDate(cur.getDate() + 1);
          }
          calculatedMaxRecurrences = count > 0 ? count : 1;
        }
      }

      if (finalRecurrence !== 'unica' && (!Number.isInteger(calculatedMaxRecurrences) || calculatedMaxRecurrences < 1 || calculatedMaxRecurrences > MAX_RECURRENCES)) {
        showError(`Escolha entre 1 e ${MAX_RECURRENCES} repetições ou reduza o período.`);
        return;
      }

      const txData = {
        description: description.trim(),
        amount: numericAmount,
        type,
        date: (isEditing || recurrence === 'unica' || isInstallment) ? parseToISO(date) : parseToISO(recurrenceStart),
        accountId,
        tag,
        projectId: projectId || undefined,
        goalIds,
        recurrence: finalRecurrence,
        paid: isCreditCardSelected ? (transactionToEdit?.paid ?? false) : paid,
        recurrenceStartDate: (!isInstallment && finalRecurrence !== 'unica') ? parseToISO(recurrenceStart) : undefined,
        recurrenceEndDate: (!isInstallment && finalRecurrence !== 'unica' && recurrenceEnd) ? parseToISO(recurrenceEnd) : undefined,
        totalInstallments: isCreditCardSelected ? installments : 1,
        paymentMethod: isCreditCardSelected ? 'credito' : 'debito' as 'credito' | 'debito',
        targetAccountId: type === 'transferencia' ? targetAccountId : undefined,
        calculatedRecurrenceCount: calculatedMaxRecurrences,
      };

      if (isEditing) {
        const isFamily = transactionToEdit.groupId || (/^\d+-\d+$/.test(transactionToEdit.id) && (transactionToEdit.totalInstallments! > 1 || transactionToEdit.recurrence !== 'unica'));
        if (isFamily) {
          setPendingTxData({ ...txData, id: transactionToEdit.id });
          setRecurrenceActionVisible(true);
        } else {
          void persist({ ...txData, id: transactionToEdit.id });
        }
      } else {
        void persist(txData);
      }
    } catch (error) {
      showError(error instanceof Error ? error.message : 'Confira as datas do lançamento.');
    }
  };

  if (bento && hasAccounts) {
    const recurringStart = !isEditing && recurrence !== 'unica';
    return (
      <KeyboardAvoidingView style={{ flex: 1, backgroundColor: '#08080A' }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <AddTransactionBento
          isEditing={isEditing}
          saving={saving}
          loading={loading}
          type={type}
          setType={setType}
          isCreditCardSelected={isCreditCardSelected}
          amount={amount}
          onAmountChange={handleAmountChange}
          description={description}
          onDescriptionChange={(text) => { setDescription(text); setDescriptionFocused(true); }}
          onDescriptionFocus={() => setDescriptionFocused(true)}
          onDescriptionBlur={() => setTimeout(() => setDescriptionFocused(false), 150)}
          suggestions={suggestions}
          applySuggestion={applySuggestion}
          accounts={accounts}
          accountId={accountId}
          setAccountId={setAccountId}
          targetAccountId={targetAccountId}
          setTargetAccountId={setTargetAccountId}
          tags={tags}
          tag={tag}
          setTag={setTag}
          projects={projects}
          projectId={projectId}
          setProjectId={setProjectId}
          goals={goals ?? []}
          goalIds={goalIds}
          setGoalIds={setGoalIds}
          installments={installments}
          setInstallments={setInstallments}
          recurrence={recurrence}
          setRecurrence={setRecurrence}
          recurrenceOptions={RECURRENCE_OPTIONS}
          recurrenceEnd={recurrenceEnd}
          setRecurrenceEnd={setRecurrenceEnd}
          recurrenceCount={recurrenceCount}
          setRecurrenceCount={setRecurrenceCount}
          shortcutsBlocked={recurrenceActionVisible}
          paid={paid}
          setPaid={setPaid}
          dateValue={recurringStart ? recurrenceStart : date}
          setDateValue={recurringStart ? setRecurrenceStart : setDate}
          dateLabel={isCreditCardSelected ? 'Data da Compra' : 'Data do Lançamento'}
          transactionToEdit={transactionToEdit}
          onSubmit={handleSubmit}
          onClose={() => { if (!savingRef.current) router.back(); }}
        />
        <RecurrenceActionModal
          visible={recurrenceActionVisible}
          actionType='edit'
          onClose={() => setRecurrenceActionVisible(false)}
          onSelect={(mode) => {
            setRecurrenceActionVisible(false);
            if (pendingTxData) {
              void persist(pendingTxData, mode);
            }
          }}
        />
      </KeyboardAvoidingView>
    );
  }

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: colors.background }}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
      <View style={[styles.header, { borderBottomColor: colors.border, paddingTop: insets.top + 16 }]}>
        <TouchableOpacity accessibilityRole="button" style={{ minWidth: 48, minHeight: 48, alignItems: 'center', justifyContent: 'center' }} accessibilityLabel="Fechar lançamento" disabled={saving} accessibilityState={{ disabled: saving }} onPress={() => { if (!savingRef.current) router.back(); }}>
          <Ionicons name='close' size={24} color={colors.foreground} />
        </TouchableOpacity>
        <Text style={[styles.headerTitle, { color: colors.foreground }]}>
          {isEditing ? 'Editar' : 'Novo Lançamento'}
        </Text>
        {hasAccounts ? (
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Salvar lançamento" accessibilityState={{ disabled: saving || loading, busy: saving }} disabled={saving || loading} onPress={handleSubmit} style={[styles.saveBtn, { backgroundColor: colors.primary, opacity: saving ? 0.5 : 1 }]}>
            <Text style={styles.saveBtnText}>{saving ? 'Salvando...' : 'Salvar'}</Text>
          </TouchableOpacity>
        ) : <View style={{ width: 60 }} />}
      </View>

      {hasAccounts ? (
        <ScrollView pointerEvents={saving ? 'none' : 'auto'} keyboardShouldPersistTaps="handled" contentContainerStyle={[styles.content, wide && styles.contentWide, { paddingBottom: insets.bottom + 24 }]} showsVerticalScrollIndicator={false}>
          <View style={wide ? styles.formCol : styles.formStack}>
          <View style={styles.field}>
            <Text style={[styles.label, { color: colors.mutedForeground }]}>Conta de Origem</Text>
            {accounts.filter(a => a.type !== 'cartao_credito').length > 0 && (
              <View style={{ marginTop: 4 }}>
                <Text style={{ fontSize: 12, fontWeight: '600', color: colors.foreground, marginBottom: 8 }}>Contas Bancárias</Text>
                <View style={styles.chipRow}>
                  {accounts.filter(a => a.type !== 'cartao_credito').map((acc) => (
                    <TouchableOpacity accessibilityRole="button"
                      key={acc.id}
                      accessibilityLabel={`Conta de origem: ${acc.name}`}
                      accessibilityState={{ selected: accountId === acc.id }}
                      style={[styles.chip, { borderColor: acc.color, backgroundColor: accountId === acc.id ? acc.color : 'transparent' }]}
                      onPress={() => setAccountId(acc.id)}
                    >
                      <Text style={[styles.chipText, { color: accountId === acc.id ? '#FFF' : acc.color }]}>{acc.name}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </View>
            )}
            {accounts.filter(a => a.type === 'cartao_credito').length > 0 && (
              <View style={{ marginTop: 12 }}>
                <Text style={{ fontSize: 12, fontWeight: '600', color: colors.foreground, marginBottom: 8 }}>Cartões de Crédito</Text>
                <View style={styles.chipRow}>
                  {accounts.filter(a => a.type === 'cartao_credito').map((acc) => (
                    <TouchableOpacity accessibilityRole="button"
                      key={acc.id}
                      accessibilityLabel={`Conta de origem: ${acc.name}`}
                      accessibilityState={{ selected: accountId === acc.id }}
                      style={[styles.chip, { borderColor: acc.color, backgroundColor: accountId === acc.id ? acc.color : 'transparent' }]}
                      onPress={() => setAccountId(acc.id)}
                    >
                      <Text style={[styles.chipText, { color: accountId === acc.id ? '#FFF' : acc.color }]}>{acc.name}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </View>
            )}
          </View>

          <View style={[styles.typeSelector, { backgroundColor: colors.secondary, opacity: isCreditCardSelected ? 0.5 : 1 }]} pointerEvents={isCreditCardSelected ? 'none' : 'auto'}>
            {(['receita', 'despesa', 'transferencia'] as TransactionType[]).map((t) => (
              <TouchableOpacity accessibilityRole="button"
                key={t}
                accessibilityLabel={`Tipo: ${t}`}
                accessibilityState={{ selected: type === t, disabled: isCreditCardSelected }}
                disabled={isCreditCardSelected}
                style={[styles.typeBtn, type === t && { backgroundColor: t === 'receita' ? colors.success : t === 'despesa' ? colors.destructive : colors.primary }]}
                onPress={() => setType(t)}
              >
                <Text style={{ fontSize: 12, fontWeight: '600', color: type === t ? '#FFF' : colors.mutedForeground }}>{t.toUpperCase()}</Text>
              </TouchableOpacity>
            ))}
          </View>
          
          {isCreditCardSelected && (
            <Text style={{ fontSize: 10, color: colors.mutedForeground, textAlign: 'center', marginTop: -15 }}>* Cartões aceitam apenas despesas</Text>
          )}

          {type === 'transferencia' && (
            <View style={styles.field}>
              <Text style={[styles.label, { color: colors.mutedForeground }]}>Conta de Destino</Text>
              <View style={styles.chipRow}>
                {accounts.filter((acc) => acc.id !== accountId && acc.type !== 'cartao_credito').map((acc) => (
                  <TouchableOpacity accessibilityRole="button"
                    key={acc.id}
                    accessibilityLabel={`Conta de destino: ${acc.name}`}
                    accessibilityState={{ selected: targetAccountId === acc.id }}
                    style={[styles.chip, { borderColor: acc.color, backgroundColor: targetAccountId === acc.id ? acc.color : 'transparent' }]}
                    onPress={() => setTargetAccountId(acc.id)}
                  >
                    <Text style={[styles.chipText, { color: targetAccountId === acc.id ? '#FFF' : acc.color }]}>{acc.name}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>
          )}

          <View style={styles.field}>
            <Text style={[styles.label, { color: colors.mutedForeground }]}>Valor</Text>
            <TextInput
              style={[styles.amountInput, { color: colors.foreground, borderBottomColor: colors.border }]}
              accessibilityLabel="Valor do lançamento"
              value={amount}
              onChangeText={handleAmountChange}
              placeholder='0,00'
              keyboardType='numeric'
              placeholderTextColor={colors.mutedForeground}
            />
          </View>

          <View style={styles.field}>
            <Text style={[styles.label, { color: colors.mutedForeground }]}>Descrição</Text>
            <TextInput
              style={[styles.input, { color: colors.foreground, borderColor: colors.border, backgroundColor: colors.card }]}
              accessibilityLabel="Descrição do lançamento"
              value={description}
              onChangeText={(text) => { setDescription(text); setDescriptionFocused(true); }}
              onFocus={() => setDescriptionFocused(true)}
              onBlur={() => setTimeout(() => setDescriptionFocused(false), 150)}
              placeholder='Ex: Almoço, Uber... (Opcional)'
              placeholderTextColor={colors.mutedForeground}
            />
            {suggestions.length > 0 && (
              <View style={[styles.suggestions, { backgroundColor: colors.card, borderColor: colors.border }]}>
                <Text style={[styles.suggestionsHint, { color: colors.mutedForeground }]}>Usar lançamento anterior</Text>
                {suggestions.map((s) => {
                  const account = accounts.find((a) => a.id === s.accountId);
                  return (
                    <TouchableOpacity
                      key={s.id}
                      accessibilityRole="button"
                      accessibilityLabel={`Usar lançamento anterior: ${baseDescription(s.description)}`}
                      style={[styles.suggestionRow, { borderTopColor: colors.border }]}
                      onPress={() => applySuggestion(s)}
                    >
                      <Ionicons name="time-outline" size={16} color={colors.mutedForeground} />
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.suggestionTitle, { color: colors.foreground }]} numberOfLines={1}>{baseDescription(s.description)}</Text>
                        <Text style={[styles.suggestionMeta, { color: colors.mutedForeground }]} numberOfLines={1}>
                          {[account?.name, s.tag].filter(Boolean).join(' · ')}
                        </Text>
                      </View>
                    </TouchableOpacity>
                  );
                })}
              </View>
            )}
          </View>

          <View style={styles.field}>
            <Text style={[styles.label, { color: colors.mutedForeground }]}>Categoria (Tag)</Text>
            <View style={styles.chipRow}>
              {tags.map((t) => (
                <TouchableOpacity accessibilityRole="button"
                  key={t.id}
                  accessibilityLabel={`Categoria: ${t.label}`}
                  accessibilityState={{ selected: tag === t.label }}
                  style={[styles.tagChip, { borderColor: colors.border, backgroundColor: tag === t.label ? t.color + '20' : 'transparent' }, tag === t.label && { borderColor: t.color }]}
                  onPress={() => setTag(t.label)}
                >
                  <Ionicons name={t.icon as any} size={14} color={tag === t.label ? t.color : colors.mutedForeground} />
                  <Text style={[styles.tagChipText, { color: tag === t.label ? t.color : colors.foreground }]}>{t.label}</Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>
          </View>

          <View style={wide ? styles.formCol : styles.formStack}>
          {projects.length > 0 && (
            <View style={styles.field}>
              <Text style={[styles.label, { color: colors.mutedForeground }]}>Projeto (Centro de Custo)</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexDirection: 'row' }}>
                <TouchableOpacity accessibilityRole="button"
                  style={[styles.tagChip, { borderColor: colors.border, backgroundColor: !projectId ? colors.border + '50' : 'transparent', marginRight: 8 }, !projectId && { borderColor: colors.mutedForeground }]}
                  onPress={() => setProjectId(undefined)}
                >
                  <Text style={[styles.tagChipText, { color: !projectId ? colors.foreground : colors.mutedForeground }]}>Nenhum</Text>
                </TouchableOpacity>
                {projects.map((p) => (
                  <TouchableOpacity accessibilityRole="button"
                    key={p.id}
                    accessibilityLabel={`Projeto: ${p.name}`}
                    accessibilityState={{ selected: projectId === p.id }}
                    style={[styles.tagChip, { borderColor: colors.border, backgroundColor: projectId === p.id ? p.color + '20' : 'transparent', marginRight: 8 }, projectId === p.id && { borderColor: p.color }]}
                    onPress={() => setProjectId(p.id)}
                  >
                    <Ionicons name="briefcase-outline" size={14} color={projectId === p.id ? p.color : colors.mutedForeground} />
                    <Text style={[styles.tagChipText, { color: projectId === p.id ? p.color : colors.foreground }]}>{p.name}</Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
            </View>
          )}

          {goals && goals.length > 0 && (
            <View style={styles.field}>
              <Text style={[styles.label, { color: colors.mutedForeground }]}>Metas Relacionadas</Text>
              <Text style={{ color: colors.mutedForeground, fontSize: 12, marginBottom: 8 }}>
                O valor será contado como aporte após a confirmação e na data do lançamento. Ao selecionar várias metas, ele será dividido igualmente entre elas.
              </Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexDirection: 'row' }}>
                <TouchableOpacity accessibilityRole="button"
                  style={[styles.tagChip, { borderColor: colors.border, backgroundColor: goalIds.length === 0 ? colors.border + '50' : 'transparent', marginRight: 8 }, goalIds.length === 0 && { borderColor: colors.mutedForeground }]}
                  onPress={() => setGoalIds([])}
                >
                  <Text style={[styles.tagChipText, { color: goalIds.length === 0 ? colors.foreground : colors.mutedForeground }]}>Nenhuma</Text>
                </TouchableOpacity>
                {goals.map((g: any) => {
                  const isSelected = goalIds.includes(g.id);
                  return (
                    <TouchableOpacity accessibilityRole="button"
                      key={g.id}
                      accessibilityLabel={`Meta: ${g.name}`}
                      accessibilityState={{ selected: isSelected }}
                      style={[styles.tagChip, { borderColor: colors.border, backgroundColor: isSelected ? g.color + '20' : 'transparent', marginRight: 8 }, isSelected && { borderColor: g.color }]}
                      onPress={() => {
                        if (isSelected) {
                          setGoalIds(goalIds.filter(id => id !== g.id));
                        } else {
                          setGoalIds([...goalIds, g.id]);
                        }
                      }}
                    >
                      <Ionicons name="flag-outline" size={14} color={isSelected ? g.color : colors.mutedForeground} />
                      <Text style={[styles.tagChipText, { color: isSelected ? g.color : colors.foreground }]}>{g.name}</Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            </View>
          )}

          {isCreditCardSelected && !isEditing && (
            <View style={styles.field}>
              <Text style={[styles.label, { color: colors.mutedForeground }]}>Parcelamento</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexDirection: 'row', marginTop: 4 }}>
                {Array.from({ length: 24 }, (_, index) => index + 1).map((n) => (
                  <TouchableOpacity accessibilityRole="button"
                    key={n}
                    accessibilityLabel={`${n} parcela${n > 1 ? 's' : ''}`}
                    accessibilityState={{ selected: installments === n }}
                    style={[styles.instBtn, { borderColor: colors.border }, installments === n && { backgroundColor: colors.primary, borderColor: colors.primary }]}
                    onPress={() => { setInstallments(n); if (n > 1) setRecurrence('unica'); }}
                  >
                    <Text style={{ color: installments === n ? '#FFF' : colors.foreground, fontWeight: '500' }}>
                      {n === 1 ? 'À Vista' : `${n}x`}
                    </Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
            </View>
          )}

          {(!isCreditCardSelected || installments === 1) && (
            <View style={styles.field}>
              <Text style={[styles.label, { color: colors.mutedForeground }]}>Recorrência / Repetição</Text>
              <View style={styles.chipRow}>
                {RECURRENCE_OPTIONS.map((opt) => (
                  <TouchableOpacity accessibilityRole="button"
                    key={opt.value}
                    accessibilityLabel={`Repetição: ${opt.label}`}
                    accessibilityState={{ selected: recurrence === opt.value }}
                    style={[styles.chip, { borderColor: recurrence === opt.value ? colors.primary : colors.border, backgroundColor: recurrence === opt.value ? colors.primary : 'transparent' }]}
                    onPress={() => { setRecurrence(opt.value); if (opt.value !== 'unica') setInstallments(1); }}
                  >
                    <Text style={[styles.chipText, { color: recurrence === opt.value ? '#FFF' : colors.foreground }]}>{opt.label}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>
          )}

          {recurrence === 'unica' || isEditing ? (
            <View style={styles.field}>
              <Text style={[styles.label, { color: colors.mutedForeground }]}>{isCreditCardSelected ? 'Data da Compra' : 'Data do Lançamento'}</Text>
              <TouchableOpacity accessibilityRole="button" style={[styles.dateButton, { borderColor: colors.border, backgroundColor: colors.card }]} accessibilityLabel="Data do lançamento" onPress={() => setCalendarTarget(calendarTarget === 'main' ? null : 'main')}>
                <Text style={{ color: colors.foreground }}>{date}</Text>
                <Ionicons name='calendar-outline' size={20} color={colors.primary} />
              </TouchableOpacity>
            </View>
          ) : (
            <View style={{ gap: 12 }}>
              <View style={styles.field}>
                <Text style={[styles.label, { color: colors.mutedForeground }]}>Inicia em</Text>
                <TouchableOpacity accessibilityRole="button" style={[styles.dateButton, { borderColor: colors.border, backgroundColor: colors.card }]} accessibilityLabel="Início da repetição" onPress={() => setCalendarTarget(calendarTarget === 'start' ? null : 'start')}>
                  <Text style={{ color: colors.foreground }}>{recurrenceStart}</Text>
                  <Ionicons name='calendar-outline' size={20} color={colors.primary} />
                </TouchableOpacity>
              </View>
              <View style={styles.field}>
                <Text style={[styles.label, { color: colors.mutedForeground }]}>Termina em (Opcional)</Text>
                <TouchableOpacity accessibilityRole="button" style={[styles.dateButton, { borderColor: colors.border, backgroundColor: colors.card }]} accessibilityLabel="Fim da repetição" onPress={() => setCalendarTarget(calendarTarget === 'end' ? null : 'end')}>
                  <Text style={{ color: colors.foreground }}>{recurrenceEnd || 'Não definido'}</Text>
                  <Ionicons name='calendar-outline' size={20} color={colors.primary} />
                </TouchableOpacity>
                {!!recurrenceEnd && <TouchableOpacity accessibilityRole="button" onPress={() => setRecurrenceEnd('')}><Text style={{ color: colors.primary }}>Remover data final</Text></TouchableOpacity>}
                {!recurrenceEnd && <View style={styles.field}>
                  <Text style={[styles.label, { color: colors.mutedForeground }]}>Quantidade de repetições</Text>
                  <TextInput accessibilityLabel="Quantidade de repetições" value={recurrenceCount} onChangeText={setRecurrenceCount} keyboardType="number-pad" maxLength={4} style={[styles.input, { color: colors.foreground, borderColor: colors.border, backgroundColor: colors.card }]} />
                  <Text style={{ color: colors.mutedForeground, fontSize: 13 }}>Inclui a primeira ocorrência. Serão criados {recurrenceCount || '0'} lançamentos. Máximo: {MAX_RECURRENCES}. Para repetir até uma data, defina o término acima.</Text>
                </View>}

              </View>
            </View>
          )}

          {!isCreditCardSelected && (
            <View style={styles.switchRow}>
              <Text style={{ color: colors.foreground, fontWeight: '500' }}>Pago / Recebido</Text>
              <Switch accessibilityLabel="Lançamento pago ou recebido" value={paid} onValueChange={setPaid} trackColor={{ false: colors.border, true: colors.primary }} />
            </View>
          )}
          </View>
        </ScrollView>
      ) : (
        <View style={styles.emptyStateContainer}>
          <Ionicons name='wallet-outline' size={64} color={colors.mutedForeground} style={{ marginBottom: 16 }} />
          <Text style={[styles.emptyStateTitle, { color: colors.foreground }]}>Nenhuma conta cadastrada</Text>
          <Text style={[styles.emptyStateText, { color: colors.mutedForeground }]}>Você precisa adicionar pelo menos uma conta bancária ou cartão antes de registrar suas transações.</Text>
        </View>
      )}
      
      {renderCalendar()}
      
      <RecurrenceActionModal
        visible={recurrenceActionVisible}
        actionType='edit'
        onClose={() => setRecurrenceActionVisible(false)}
        onSelect={(mode) => {
          setRecurrenceActionVisible(false);
          if (pendingTxData) {
            void persist(pendingTxData, mode);
          }
        }}
      />
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingBottom: 16, borderBottomWidth: StyleSheet.hairlineWidth },
  headerTitle: { fontSize: 17, fontWeight: '600', flexShrink: 1 },
  saveBtn: { minHeight: 48, justifyContent: 'center', paddingHorizontal: 16, paddingVertical: 8, borderRadius: 20 },
  saveBtnText: { color: '#FFF', fontWeight: '600', fontSize: 14 },
  content: { padding: 20, gap: 20 },
  contentWide: { flexDirection: 'row', alignItems: 'flex-start', gap: 40, padding: 28 },
  formCol: { flex: 1, minWidth: 0, gap: 20 },
  formStack: { gap: 20 },
  typeSelector: { flexDirection: 'row', borderRadius: 12, padding: 4, gap: 4 },
  typeBtn: { flex: 1, minHeight: 48, justifyContent: 'center', paddingVertical: 8, borderRadius: 8, alignItems: 'center' },
  field: { gap: 6 },
  label: { fontSize: 11, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.5 },
  amountInput: { fontSize: 32, fontWeight: '700', borderBottomWidth: 1, paddingBottom: 4 },
  input: { borderWidth: 1, borderRadius: 10, padding: 12, fontSize: 15 },
  suggestions: { borderWidth: 1, borderRadius: 10, marginTop: 6, overflow: 'hidden' },
  suggestionsHint: { fontSize: 11, fontWeight: '600', paddingHorizontal: 12, paddingTop: 8, paddingBottom: 4 },
  suggestionRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12, paddingVertical: 10, borderTopWidth: StyleSheet.hairlineWidth },
  suggestionTitle: { fontSize: 14, fontWeight: '600' },
  suggestionMeta: { fontSize: 12, marginTop: 2 },
  dateButton: { minHeight: 48, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', borderWidth: 1, borderRadius: 10, padding: 12 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { minHeight: 48, justifyContent: 'center', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 20, borderWidth: 1 },
  chipText: { fontSize: 13, fontWeight: '500' },
  switchRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 10, paddingVertical: 10 },
  instBtn: { minHeight: 48, justifyContent: 'center', paddingHorizontal: 16, paddingVertical: 8, borderRadius: 10, borderWidth: 1, marginRight: 8 },
  calendarNavBtn: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  calendarHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 },
  calendarMonthText: { fontWeight: '700', fontSize: 14 },
  calendarGrid: { flexDirection: 'row', flexWrap: 'wrap' },
  calendarDayCell: { minHeight: 44, width: '14.28%', alignItems: 'center', justifyContent: 'center', paddingVertical: 8 },
  dayInner: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  emptyStateContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 32, paddingBottom: 64 },
  emptyStateTitle: { fontSize: 18, fontWeight: '700', marginBottom: 8, textAlign: 'center' },
  emptyStateText: { fontSize: 14, textAlign: 'center', lineHeight: 20 },
  calendarOverlay: { flex: 1, backgroundColor: 'rgba(0, 0, 0, 0.7)', justifyContent: 'center', alignItems: 'center' },
  calendarBox: { width: '90%', maxWidth: 480, flexShrink: 1, borderRadius: 20, padding: 20, borderWidth: 1, shadowColor: '#000', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.3, shadowRadius: 10, elevation: 10 },
  calendarCloseBtn: { marginTop: 20, alignItems: 'center', paddingVertical: 12 },
  calendarFooter: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 16, paddingTop: 16, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: 'rgba(0,0,0,0.1)' },
  todayBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 8, paddingHorizontal: 12, borderRadius: 8, backgroundColor: 'rgba(0,0,0,0.05)' },
  calendarCancelBtn: { paddingVertical: 8, paddingHorizontal: 12 },
  fastNavItem: { paddingVertical: 12, paddingHorizontal: 16, borderRadius: 8, marginBottom: 4 },
  fastNavText: { fontSize: 14, fontWeight: '500' },
  tagChip: { minHeight: 48, flexShrink: 1, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 16, borderWidth: 1 },
  tagChipText: { flexShrink: 1, fontSize: 13, fontWeight: '600' },
});
