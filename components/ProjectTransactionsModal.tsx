import React, { useMemo, useCallback } from 'react';
import { View, Text, StyleSheet, Modal, TouchableOpacity, FlatList } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@/hooks/useTheme';
import { Project, Transaction } from '@/constants/types';
import { useStoreContext } from '@/context/StoreContext';
import { formatCurrency } from '@/lib/utils';
import { TransactionItem } from './TransactionItem';
import { financialDate } from '@/lib/financialDate';
import { EMPTY_PROJECT } from '@/lib/financialIndex';

interface Props {
  project: Project | null;
  onClose: () => void;
}

export function ProjectTransactionsModal({ project, onClose }: Props) {
  const { colors } = useTheme();
  const { transactions, getProjectSpent, financialIndex } = useStoreContext();
  const money = (value: number) => formatCurrency(value);

  const projectTransactions = useMemo(() => {
    if (!project) return [];
    return transactions
      .filter((tx) => tx.projectId === project.id)
      .sort((a, b) => financialDate(b.date).getTime() - financialDate(a.date).getTime());
  }, [project, transactions]);

  const isGastos = project?.kind === 'gastos';

  const totalSpent = useMemo(() => {
    if (!project) return 0;
    return getProjectSpent(project.id);
  }, [project, getProjectSpent]);

  const pending = useMemo(() => {
    if (!project) return 0;
    const stats = financialIndex?.projects?.get(project.id) || EMPTY_PROJECT;
    return Math.max(0, Math.round((stats.spent - stats.realisedSpent) * 100) / 100);
  }, [project, financialIndex]);

  const progress = useMemo(() => {
    if (!project) return 0;
    return project.targetBudget > 0 ? Math.min(totalSpent / project.targetBudget, 1) : 0;
  }, [project, totalSpent]);

  const isOverBudget = useMemo(() => {
    if (!project) return false;
    // Original: return totalSpent > project.targetBudget;
    return project.kind !== 'gastos' && totalSpent > project.targetBudget;
  }, [project, totalSpent]);

  const renderItem = useCallback(({ item: tx }: { item: Transaction }) => {
    return (
      <TransactionItem
        transaction={tx}
        colors={colors}
        showAccount={false}
        status={financialIndex.metadata.get(tx.id)?.status}
      />
    );
  }, [colors, financialIndex]);

  const keyExtractor = useCallback((item: Transaction) => item.id, []);

  if (!project) return null;

  return (
    <Modal
      visible={!!project}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <View style={styles.modalOverlayBottom}>
        <View style={[styles.modalContent, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <View style={styles.header}>
            <Text style={[styles.modalTitle, { color: colors.foreground }]}>{project.name}</Text>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel="Fechar projeto" onPress={onClose} style={[styles.closeBtn, { backgroundColor: colors.background }]}>
              <Ionicons name="close" size={20} color={colors.foreground} />
            </TouchableOpacity>
          </View>

          <View style={styles.summaryContainer}>
            {!isGastos && (
              <View style={[styles.progressBarBg, { backgroundColor: colors.border }]}>
                <View
                  style={[
                    styles.progressBarFill,
                    {
                      backgroundColor: isOverBudget ? colors.destructive : project.color,
                      width: `${progress * 100}%`
                    }
                  ]}
                />
              </View>
            )}
            <View style={styles.summaryTextRow}>
              {isGastos ? (
                <>
                  <Text style={[styles.summarySpent, { color: colors.foreground }]}>
                    Total gasto: {money(totalSpent)}
                  </Text>
                  {pending > 0 && (
                    <Text style={[styles.summaryBudget, { color: colors.mutedForeground }]}>
                      Falta pagar: <Text style={{ color: colors.foreground, fontWeight: '600' }}>{money(pending)}</Text>
                    </Text>
                  )}
                </>
              ) : (
                <>
                  {/* Original: sempre exibia Comprometido e Orçamento sem ramificar por isGastos */}
                  <Text style={[styles.summarySpent, { color: isOverBudget ? colors.destructive : colors.foreground }]}>
                    Comprometido: {money(totalSpent)}
                  </Text>
                  <Text style={[styles.summaryBudget, { color: colors.mutedForeground }]}>
                    Orçamento: <Text style={{ color: colors.foreground, fontWeight: '600' }}>{money(project.targetBudget)}</Text>
                  </Text>
                </>
              )}
            </View>
          </View>

          <Text style={[styles.listTitle, { color: colors.foreground }]}>Lançamentos Vinculados</Text>

          <FlatList
            data={projectTransactions}
            keyExtractor={keyExtractor}
            renderItem={renderItem}
            contentContainerStyle={styles.listContent}
            showsVerticalScrollIndicator={false}
            initialNumToRender={10}
            maxToRenderPerBatch={10}
            windowSize={5}
            removeClippedSubviews={true}
            ListEmptyComponent={
              <View style={styles.emptyState}>
                <Ionicons name="receipt-outline" size={40} color={colors.mutedForeground} />
                <Text style={[styles.emptyText, { color: colors.mutedForeground }]}>Nenhum lançamento vinculado a este projeto ainda.</Text>
              </View>
            }
          />
        </View>
      </View>
    </Modal>
  );
}


const styles = StyleSheet.create({
  modalOverlayBottom: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.6)',
    justifyContent: 'flex-end',
  },
  modalContent: {
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    borderWidth: 1,
    padding: 24,
    paddingBottom: 40,
    maxHeight: '80%',
    minHeight: '50%',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 20,
  },
  modalTitle: {
    fontSize: 20,
    fontWeight: '700',
  },
  closeBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  summaryContainer: {
    marginBottom: 24,
  },
  progressBarBg: {
    height: 8,
    borderRadius: 4,
    overflow: 'hidden',
    marginBottom: 8,
  },
  progressBarFill: {
    height: '100%',
    borderRadius: 4,
  },
  summaryTextRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  summarySpent: {
    fontSize: 16,
    fontWeight: '800',
  },
  summaryBudget: {
    fontSize: 12,
  },
  listTitle: {
    fontSize: 16,
    fontWeight: '600',
    marginBottom: 12,
  },
  listContent: {
    paddingBottom: 20,
  },
  txItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  txInfo: {
    flex: 1,
    gap: 2,
  },
  txDesc: {
    fontSize: 14,
    fontWeight: '600',
  },
  txMetaText: {
    fontSize: 12,
  },
  txAmount: {
    fontSize: 14,
    fontWeight: '700',
  },
  emptyState: {
    alignItems: 'center',
    padding: 40,
    gap: 8,
  },
  emptyText: {
    fontSize: 14,
    textAlign: 'center',
  },
});
