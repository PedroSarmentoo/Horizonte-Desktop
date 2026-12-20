import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Alert,
  ScrollView,
  useWindowDimensions,
  Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '@/hooks/useTheme';
import { useStoreContext } from '@/context/StoreContext';
import { formatCurrency, formatDate } from '@/lib/utils';
import { financialDate } from '@/lib/financialDate';
import { RecurrenceActionModal } from '@/components/RecurrenceActionModal';
import { useLocalSearchParams, useRouter } from 'expo-router';

const RECURRENCE_LABELS: Record<string, string> = {
  'unica': 'Única',
  'diaria': 'Diária',
  'dias_uteis': 'Dias Úteis',
  'semanal': 'Semanal',
  'mensal': 'Mensal',
  'anual': 'Anual',
  'quinto_dia_util': '5º Dia Útil',
};

export default function TransactionDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { colors } = useTheme();
  const { transactions, accounts, projects, goals, deleteTransaction, loading } = useStoreContext();
  const insets = useSafeAreaInsets();
  const { width: winWidth, fontScale } = useWindowDimensions();
  const wide = winWidth / fontScale >= 1100; // PC: herói à esquerda, detalhes à direita
  
  const [recurrenceModalVisible, setRecurrenceModalVisible] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const deletingRef = useRef(false);
  const leavingRef = useRef(false);

  const leaveScreen = () => {
    if (leavingRef.current) return;
    leavingRef.current = true;
    if (router.canGoBack()) router.back(); else router.replace('/');
  };

  const transaction = transactions.find((t) => t.id === id);

  useEffect(() => {
    if (!loading && !transaction && !deletingRef.current) leaveScreen();
  // Navigation is guarded against duplicate redirects after deletion.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, transaction, router]);

  if (!transaction) return <View style={{ flex: 1, backgroundColor: colors.background }} />;

  const account = accounts.find((a) => a.id === transaction.accountId);
  const targetAccount = accounts.find(a => a.id === (transaction.targetAccountId || transaction.toAccountId));
  const project = projects.find((p) => p.id === transaction.projectId);
  const txGoals = goals.filter((g) => transaction.goalIds && transaction.goalIds.includes(g.id));
  const isReceita = transaction.type === 'receita';
  const isTransf = transaction.type === 'transferencia';
  const amountColor = isReceita ? colors.success : isTransf ? colors.primary : colors.destructive;

  const isFamily = !!(transaction.groupId || (/^\d+-\d+$/.test(transaction.id) && ((transaction.totalInstallments || 1) > 1 || transaction.recurrence !== 'unica')));
  const installmentNumber = transaction.installmentNumber ?? (transaction.groupIndex !== undefined ? transaction.groupIndex + 1 : undefined);
  const displayDate = (value?: string) => value && Number.isFinite(financialDate(value).getTime()) ? formatDate(value) : '-';

  const paymentLinked = !!(transaction.cardPaymentId || transaction.settledByPaymentId);
  const showError = (error: unknown) => {
    const message = error instanceof Error ? error.message : 'Não foi possível concluir a operação.';
    if (Platform.OS === 'web') window.alert(message); else Alert.alert('Aviso', message);
  };
  const safeDelete = async (mode: 'single' | 'future' | 'all' = 'single') => {
    if (deletingRef.current) return;
    deletingRef.current = true;
    setDeleting(true);
    try {
      await deleteTransaction(transaction.id, mode);
      setRecurrenceModalVisible(false);
      leaveScreen();
    } catch (error) { showError(error); }
    finally { deletingRef.current = false; setDeleting(false); }
  };
  const handleDelete = async () => {
    if (deletingRef.current) return;
    if (paymentLinked) { showError(new Error('Estorne o registro na tela Cartões antes de excluir.')); return; }
    if (isFamily) {
      setRecurrenceModalVisible(true);
      return;
    }

    if (Platform.OS === 'web') {
      const confirmed = window.confirm(`Deseja excluir "${transaction.description || 'esta transação'}"?`);
      if (confirmed) {
        await safeDelete();
      }
    } else {
      Alert.alert(
        'Excluir lançamento',
        `Deseja excluir "${transaction.description || 'esta transação'}"?`,
        [
          { text: 'Cancelar', style: 'cancel' },
          {
            text: 'Excluir',
            style: 'destructive',
            onPress: async () => {
              await safeDelete();
            },
          },
        ]
      );
    }
  };

  const handleRecurrenceSelect = async (mode: 'single' | 'future' | 'all') => {
    await safeDelete(mode);
  };

  const handleEdit = () => {
    if (deletingRef.current) return;
    if (paymentLinked) { showError(new Error('Estorne o registro na tela Cartões antes de editar.')); return; }
    router.push({
      pathname: '/add-transaction',
      params: { txId: transaction.id }
    });
  };

  return (
    <View style={[styles.container, { backgroundColor: colors.background, paddingTop: insets.top + 16 }]}>
      {/* Header */}
      <View style={[styles.header, { borderBottomColor: colors.border }]}>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Voltar" disabled={deleting} onPress={leaveScreen} style={styles.backBtn}>
          <Ionicons name="arrow-back" size={24} color={colors.foreground} />
        </TouchableOpacity>
        <Text style={[styles.headerTitle, { color: colors.foreground }]} numberOfLines={1} maxFontSizeMultiplier={1.3}>Detalhes do Lançamento</Text>
        <View style={{ width: 44 }} />
      </View>

      <ScrollView contentContainerStyle={[styles.content, wide && styles.contentWide, { paddingBottom: insets.bottom + 24 }]}>
        <View style={wide ? styles.colLeft : undefined}>
        {/* Amount hero */}
        <View style={[
          styles.amountHero,
          {
            backgroundColor: isReceita
              ? colors.successLight
              : isTransf
                ? colors.primary + '15'
                : colors.dangerLight,
          }
        ]}>
          <View style={[styles.typeIcon, { backgroundColor: amountColor }]}>
            <Ionicons
              name={isReceita ? 'arrow-up' : isTransf ? 'swap-horizontal' : 'arrow-down'}
              size={24}
              color="#FFF"
            />
          </View>
          <Text style={[styles.amountValue, { color: amountColor }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} maxFontSizeMultiplier={1.2}>
            {isReceita ? '+' : isTransf ? '' : '-'}{formatCurrency(transaction.amount || 0)}
          </Text>
          <Text style={[styles.amountDesc, { color: colors.foreground }]} numberOfLines={4} maxFontSizeMultiplier={1.5}>
            {transaction.description || 'Sem descrição'}
          </Text>
          <View style={[styles.statusBadge, {
            backgroundColor: transaction.paid ? colors.success + '20' : colors.warning + '20'
          }]}>
            <View style={[styles.statusDot, {
              backgroundColor: transaction.paid ? colors.success : colors.warning
            }]} />
            <Text style={[styles.statusText, {
              color: transaction.paid ? colors.success : colors.warning
            }]}>
              {transaction.paid ? 'Lançado' : 'Previsto'}
            </Text>
          </View>
        </View>
        </View>
        <View style={wide ? styles.colRight : { gap: 16 }}>
        {/* Details */}
        <View style={[styles.detailsCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <DetailRow label="Data" value={displayDate(transaction.date)} colors={colors} />
          <DetailRow label="Tipo" value={
            transaction.type === 'receita' ? 'Receita' :
              transaction.type === 'despesa' ? 'Despesa' : 'Transferência'
          } colors={colors} />
          <DetailRow label="Conta de Origem" value={account?.name || 'Conta não encontrada'} colors={colors} />
          {isTransf && <DetailRow label="Conta de Destino" value={targetAccount?.name || 'Conta não encontrada'} colors={colors} />}
          <DetailRow label="Categoria" value={transaction.tag || 'Sem categoria'} colors={colors} />
          {(transaction.totalInstallments || 1) > 1 && <DetailRow label="Parcelamento" value={installmentNumber ? `${installmentNumber} de ${transaction.totalInstallments}` : `${transaction.totalInstallments} parcelas`} colors={colors} />}
          {project && (
            <DetailRow label="Projeto" value={project.name || 'Projeto'} colors={colors} />
          )}
          {txGoals && txGoals.length > 0 && (
            <DetailRow label={txGoals.length > 1 ? "Metas Relacionadas" : "Meta Relacionada"} value={txGoals.map(g => g.name).join(', ')} colors={colors} />
          )}
          <DetailRow label="Recorrência" value={transaction.recurrence ? (RECURRENCE_LABELS[transaction.recurrence] || '—') : '—'} colors={colors} />
          {transaction.recurrence !== 'unica' && transaction.recurrenceStartDate && <DetailRow label="Início da recorrência" value={displayDate(transaction.recurrenceStartDate)} colors={colors} />}
          {transaction.recurrence !== 'unica' && transaction.recurrenceEndDate && <DetailRow label="Fim da recorrência" value={displayDate(transaction.recurrenceEndDate)} colors={colors} />}
          {transaction.notes ? (
            <DetailRow label="Notas" value={transaction.notes} colors={colors} />
          ) : null}
        </View>

        {/* Action Buttons */}
        {paymentLinked && <Text style={{ color: colors.mutedForeground }}>Este lançamento está vinculado a um pagamento de cartão. Para editar ou excluir, estorne o pagamento na tela Cartões.</Text>}
        <View style={[styles.actionButtonsContainer, !wide && fontScale > 1.3 && { flexDirection: 'column' }]}>
          <TouchableOpacity 
            style={[styles.actionButton, styles.editButton, { minHeight: 52 }, { borderColor: colors.border, backgroundColor: colors.card }]} 
            onPress={handleEdit}
            disabled={deleting}
            activeOpacity={0.7}
          >
            <Ionicons name="pencil-outline" size={20} color={colors.foreground} />
            <Text style={[styles.actionButtonText, { color: colors.foreground }]} numberOfLines={1} maxFontSizeMultiplier={1.3}>Editar</Text>
          </TouchableOpacity>
          
          <TouchableOpacity 
            style={[styles.actionButton, styles.deleteButton, { minHeight: 52 }, { backgroundColor: colors.destructive }]} 
            onPress={handleDelete}
            disabled={deleting}
            activeOpacity={0.7}
          >
            <Ionicons name="trash-outline" size={20} color="#FFF" />
            <Text style={[styles.actionButtonText, { color: '#FFF' }]} numberOfLines={1} maxFontSizeMultiplier={1.3}>{deleting ? 'Excluindo...' : 'Excluir'}</Text>
          </TouchableOpacity>
        </View>
        </View>
      </ScrollView>

      <RecurrenceActionModal
        visible={recurrenceModalVisible}
        actionType="delete"
        busy={deleting}
        onClose={() => setRecurrenceModalVisible(false)}
        onSelect={handleRecurrenceSelect}
      />
    </View>
  );
}

function DetailRow({ label, value, colors }: { label: string; value: string; colors: any }) {
  const { width, fontScale } = useWindowDimensions();
  // Fonte grande/tela estreita: rótulo em cima, valor embaixo (lado a lado cada metade ficava com ~120dp).
  const stack = width / fontScale < 330 || fontScale > 1.3;
  return (
    <View style={[styles.detailRow, { borderTopColor: colors.border }, stack && styles.detailRowStack]}>
      <Text style={[styles.detailLabel, { color: colors.mutedForeground }, stack && { marginRight: 0 }]} maxFontSizeMultiplier={1.6}>{label}</Text>
      <Text style={[styles.detailValue, { color: colors.foreground }, stack && { textAlign: 'left', alignSelf: 'stretch' }]} maxFontSizeMultiplier={1.6}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingBottom: 16,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  backBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', marginLeft: -10 },
  headerTitle: { fontSize: 17, fontWeight: '600', flex: 1, textAlign: 'center', marginHorizontal: 8 },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
  },
  content: { padding: 20, gap: 16 },
  contentWide: { flexDirection: 'row', alignItems: 'flex-start', gap: 32, padding: 28 },
  colLeft: { flex: 2, minWidth: 0 },
  colRight: { flex: 3, minWidth: 0, gap: 16 },
  amountHero: {
    borderRadius: 20,
    padding: 24,
    alignItems: 'center',
    gap: 8,
  },
  typeIcon: {
    width: 52,
    height: 52,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  amountValue: {
    alignSelf: 'stretch',
    textAlign: 'center',
    fontSize: 36,
    fontWeight: '700',
    letterSpacing: -1,
  },
  amountDesc: {
    textAlign: 'center',
    fontSize: 16,
    fontWeight: '500',
  },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 20,
    marginTop: 4,
  },
  statusDot: { width: 6, height: 6, borderRadius: 3 },
  statusText: { fontSize: 13, fontWeight: '500' },
  detailsCard: {
    borderRadius: 16,
    borderWidth: 1,
    overflow: 'hidden',
  },
  detailRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 14,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  detailRowStack: { flexDirection: 'column', alignItems: 'flex-start', gap: 4 },
  detailLabel: { fontSize: 13, flex: 1, marginRight: 12 },
  detailValue: { fontSize: 14, fontWeight: '500', flex: 1, textAlign: 'right' },
  actionButtonsContainer: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 8,
  },
  actionButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 16,
    borderRadius: 16,
    gap: 8,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  editButton: {
    borderWidth: 1,
  },
  deleteButton: {
    borderWidth: 0,
  },
  actionButtonText: {
    fontSize: 16,
    fontWeight: '700',
  },
});
