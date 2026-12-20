import { financialDate, goalForecast } from '@/lib/financialDate';
import React, { useState } from 'react';
import { useWindowDimensions } from 'react-native';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Modal,
  TextInput,
  KeyboardAvoidingView,
  Platform,
  Alert,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '@/hooks/useTheme';
import { useStoreContext } from '@/context/StoreContext';
import { MetasBento } from './MetasBento';

const GOAL_COLORS = [
  '#FF3B30', '#FF9500', '#FFCC00', '#4CD964', '#5AC8FA', '#007AFF', '#5856D6', '#FF2D55', '#E91E63', '#00BCD4'
];

export function MetasScreen() {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { goals, addGoal, updateGoal, deleteGoal, getGoalSavedAmount, today } = useStoreContext();
  const { width: windowWidth, fontScale } = useWindowDimensions();
  const wide = windowWidth / fontScale >= 1100; // PC: cartões em 2 colunas
  const bento = true; // Bento escuro também no celular (layout compacto dentro do componente)

  const [modalVisible, setModalVisible] = useState(false);
  const [editingGoalId, setEditingGoalId] = useState<string | null>(null);
  const [newGoalName, setNewGoalName] = useState('');
  const [newGoalTarget, setNewGoalTarget] = useState('');
  const [newGoalContribution, setNewGoalContribution] = useState('');
  const [newGoalSaved, setNewGoalSaved] = useState('');
  const [newGoalColor, setNewGoalColor] = useState(GOAL_COLORS[0]);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  const formatCurrency = (value: number) => {
    return value.toLocaleString('pt-BR', {
      style: 'currency',
      currency: 'BRL',
    });
  };

  const formatCurrencyMask = (value: string) => {
    const cleanValue = value.replace(/\D/g, '');
    const amountNumber = Number(cleanValue) / 100;
    return amountNumber.toLocaleString('pt-BR', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
  };

  const openNewGoalModal = () => {
    setEditingGoalId(null);
    setNewGoalName('');
    setNewGoalTarget('');
    setNewGoalContribution('');
    setNewGoalSaved('');
    setNewGoalColor(GOAL_COLORS[0]);
    setFormError('');
    setModalVisible(true);
  };

  const handleEditGoal = (goal: any) => {
    setEditingGoalId(goal.id);
    setNewGoalName(goal.name);
    setNewGoalTarget(formatCurrencyMask(String(goal.targetAmount * 100)));
    setNewGoalContribution(formatCurrencyMask(String(goal.monthlyContribution * 100)));
    setNewGoalSaved(formatCurrencyMask(String((goal.savedAmount || 0) * 100)));
    setNewGoalColor(goal.color);
    setFormError('');
    setModalVisible(true);
  };

  const handleDeleteGoal = (id: string) => {
    if (Platform.OS === 'web') {
      if (window.confirm('Tem certeza que deseja excluir esta meta?')) {
        deleteGoal(id).catch(() => Alert.alert('Não foi possível excluir', 'Tente novamente. Seus dados foram preservados.'));
      }
    } else {
      Alert.alert(
        'Excluir Meta',
        'Tem certeza que deseja excluir esta meta?',
        [
          { text: 'Cancelar', style: 'cancel' },
          { text: 'Excluir', style: 'destructive', onPress: () => deleteGoal(id).catch(() => Alert.alert('Não foi possível excluir', 'Tente novamente. Seus dados foram preservados.')) },
        ]
      );
    }
  };

  const handleAddGoal = async () => {
    const name = newGoalName.trim();
    const targetNumeric = parseFloat(newGoalTarget.replace(/\./g, '').replace(',', '.'));
    const contribNumeric = parseFloat(newGoalContribution.replace(/\./g, '').replace(',', '.'));
    const savedNumeric = newGoalSaved ? parseFloat(newGoalSaved.replace(/\./g, '').replace(',', '.')) : 0;

    if (!name) {
      setFormError('Informe um nome para a meta.');
      return;
    }
    if (!Number.isFinite(targetNumeric) || targetNumeric <= 0 || !Number.isFinite(contribNumeric) || contribNumeric <= 0 || !Number.isFinite(savedNumeric) || savedNumeric < 0) {
      setFormError('Use valores válidos. Alvo e aporte devem ser maiores que zero.');
      return;
    }

    setSaving(true);
    setFormError('');
    try {
      const goal = { name, targetAmount: targetNumeric, monthlyContribution: contribNumeric, savedAmount: savedNumeric, color: newGoalColor, icon: 'star' };
      if (editingGoalId) await updateGoal({ ...goal, id: editingGoalId });
      else await addGoal(goal);
      setModalVisible(false);
    } catch {
      setFormError('Não foi possível salvar a meta. Tente novamente.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      {/* Original: paddingTop: Math.max(insets.top, 20) e <View> sem flex/minWidth */}
      <View style={[styles.header, { paddingTop: Math.max(insets.top + 8, 20), paddingHorizontal: wide ? 20 : 16 }]}>
        <View style={{ flex: 1, minWidth: 0, flexShrink: 1 }}>
          <Text style={[styles.title, { color: colors.foreground }]} numberOfLines={1}>Metas</Text>
          <Text style={[styles.subtitle, { color: colors.mutedForeground }]} numberOfLines={2}>Objetivos e prazos</Text>
        </View>
        <TouchableOpacity
          style={[styles.addBtn, { backgroundColor: colors.primary }]}
          onPress={openNewGoalModal}
          accessibilityRole="button"
          accessibilityLabel="Criar nova meta"
        >
          <Text style={styles.addBtnText} numberOfLines={1}>Nova meta</Text>
        </TouchableOpacity>
      </View>

      <ScrollView 
        /* Original: contentContainerStyle={[styles.content, wide && !bento && styles.wideContent, { paddingBottom: insets.bottom + 80 }]} */
        contentContainerStyle={[styles.content, !wide && { paddingHorizontal: 16 }, wide && !bento && styles.wideContent, { paddingBottom: insets.bottom + 80 }]}
        showsVerticalScrollIndicator={false}
      >
        {goals.length === 0 ? (
          <View style={styles.emptyContainer}>
            <Ionicons name="flag-outline" size={64} color={colors.border} />
            <Text style={[styles.emptyText, { color: colors.mutedForeground }]}>
              Você ainda não tem nenhuma meta.
            </Text>
            <Text style={[styles.emptySubtext, { color: colors.mutedForeground }]}>
              Crie uma meta para planejar quanto tempo falta para alcançar seus objetivos.
            </Text>
            <TouchableOpacity
              style={[styles.emptyBtn, { borderColor: colors.primary }]}
              onPress={openNewGoalModal}
              accessibilityRole="button"
              accessibilityLabel="Criar primeira meta"
            >
              <Text style={{ color: colors.primary, fontWeight: '600' }}>Criar meta</Text>
            </TouchableOpacity>
          </View>
        ) : bento ? (
          <MetasBento goals={goals} getSaved={getGoalSavedAmount} today={financialDate(today)} onNew={openNewGoalModal} onEdit={handleEditGoal} onDelete={handleDeleteGoal} />
        ) : (
          goals.map(goal => {
            const savedAmount = getGoalSavedAmount(goal.id);
            const remainingAmount = Math.max(0, goal.targetAmount - savedAmount);
            const percent = goal.targetAmount > 0 ? Math.min(Math.max(savedAmount / goal.targetAmount, 0), 1) : 0;
            const timeString = goalForecast(remainingAmount, goal.monthlyContribution, financialDate(today));

            return (
              <View
                key={goal.id}
                style={[styles.goalCard, wide && styles.wideItem, { backgroundColor: colors.card, borderColor: colors.border }]}
              >
                <View style={styles.goalHeader}>
                  {/* Original: <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}> */}
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1, minWidth: 0 }}>
                    <View style={[styles.goalIcon, { backgroundColor: goal.color + '20' }]}>
                      <Ionicons name="flag" size={16} color={goal.color} />
                    </View>
                    <Text style={[styles.goalName, { color: colors.foreground }]} numberOfLines={1}>{goal.name}</Text>
                  </View>
                  {/* Original: gap: 16 com hitSlop={10} (40dp e áreas sobrepostas) */}
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, flexShrink: 0 }}>
                    <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Editar meta ${goal.name}`} onPress={() => handleEditGoal(goal)} hitSlop={4} style={styles.iconActionBtn}>
                      <Ionicons name="pencil-outline" size={20} color={colors.primary} />
                    </TouchableOpacity>
                    <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Excluir meta ${goal.name}`} onPress={() => handleDeleteGoal(goal.id)} hitSlop={4} style={styles.iconActionBtn}>
                      <Ionicons name="trash-outline" size={20} color={colors.destructive} />
                    </TouchableOpacity>
                  </View>
                </View>

                <View>
                  <View accessible accessibilityLabel={`Guardado: ${Math.round(percent * 100)}% da meta`} style={[styles.track, { backgroundColor: colors.border }]}>
                    <View style={{ height: 8, borderRadius: 4, width: `${percent * 100}%`, backgroundColor: goal.color }} />
                  </View>
                  <View style={styles.trackLabels}>
                    <Text style={[styles.valueLabel, { color: colors.mutedForeground, marginBottom: 0, flexShrink: 1 }]}>Guardado: {formatCurrency(savedAmount)}</Text>
                    <Text style={[styles.valueLabel, { color: colors.mutedForeground, marginBottom: 0 }]}>{Math.round(percent * 100)}%</Text>
                  </View>
                </View>

                <View style={styles.goalValues}>
                  <View style={styles.valueItem}>
                    <Text style={[styles.valueLabel, { color: colors.mutedForeground }]}>Alvo</Text>
                    <Text style={[styles.valueText, { color: colors.foreground }]} numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.4}>
                      {formatCurrency(goal.targetAmount)}
                    </Text>
                  </View>
                  <View style={styles.valueItem}>
                    <Text style={[styles.valueLabel, { color: colors.mutedForeground }]}>Aporte Mensal</Text>
                    <Text style={[styles.valueText, { color: colors.success }]} numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.4}>
                      {formatCurrency(goal.monthlyContribution)}
                    </Text>
                  </View>
                </View>

                <View style={[styles.progressContainer, { backgroundColor: goal.color + '10', borderColor: goal.color + '30' }]}>
                  <Ionicons name={remainingAmount <= 0 ? "checkmark-circle" : "time-outline"} size={18} color={goal.color} />
                  <Text style={[styles.progressText, { color: goal.color }]}>
                    {remainingAmount <= 0 ? timeString : `Previsão: ${timeString}`}
                  </Text>
                </View>
              </View>
            );
          })
        )}
      </ScrollView>

      {/* Modal Nova Meta */}
      <Modal visible={modalVisible} transparent animationType="slide" onRequestClose={() => setModalVisible(false)}>
        <KeyboardAvoidingView 
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.modalOverlay}
        >
          {/* Original: modalContent sem marginTop: insets.top e modalHeader com paddingTop: Math.max(insets.top, 16) */}
          <View style={[styles.modalContent, { backgroundColor: colors.card, borderColor: colors.border, marginTop: insets.top }]}>
            <View style={[styles.modalHeader, { borderBottomColor: colors.border }]}>
              <Text style={[styles.modalTitle, { color: colors.foreground }]} numberOfLines={1}>
                {editingGoalId ? 'Editar Meta' : 'Nova Meta'}
              </Text>
              <TouchableOpacity accessibilityRole="button" accessibilityLabel="Fechar formulário" onPress={() => setModalVisible(false)} style={styles.closeBtn}>
                <Ionicons name="close" size={24} color={colors.foreground} />
              </TouchableOpacity>
            </View>

            <ScrollView style={styles.modalBody} contentContainerStyle={{ paddingBottom: insets.bottom + 16 }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
              {!!formError && <Text accessibilityRole="alert" style={[styles.formError, { color: colors.destructive }]}>{formError}</Text>}
              <Text style={[styles.inputLabel, { color: colors.mutedForeground }]}>Nome da Meta</Text>
              <TextInput
                style={[styles.input, { color: colors.foreground, borderColor: colors.border, backgroundColor: colors.background }]}
                placeholder="Ex: Carro Novo"
                placeholderTextColor={colors.mutedForeground}
                value={newGoalName}
                onChangeText={setNewGoalName}
                onFocus={() => setFormError('')}
              />

              <Text style={[styles.inputLabel, { color: colors.mutedForeground }]}>Valor Alvo</Text>
              <TextInput
                style={[styles.input, { color: colors.foreground, borderColor: colors.border, backgroundColor: colors.background }]}
                placeholder="0,00"
                placeholderTextColor={colors.mutedForeground}
                keyboardType="numeric"
                value={newGoalTarget}
                onChangeText={(text) => setNewGoalTarget(formatCurrencyMask(text))}
                onFocus={() => setFormError('')}
              />

              <Text style={[styles.inputLabel, { color: colors.mutedForeground }]}>Aporte Mensal (Quanto consegue guardar?)</Text>
              <TextInput
                style={[styles.input, { color: colors.foreground, borderColor: colors.border, backgroundColor: colors.background }]}
                placeholder="0,00"
                placeholderTextColor={colors.mutedForeground}
                keyboardType="numeric"
                value={newGoalContribution}
                onChangeText={(text) => setNewGoalContribution(formatCurrencyMask(text))}
                onFocus={() => setFormError('')}
              />

              <Text style={[styles.inputLabel, { color: colors.mutedForeground }]}>Valor Inicial Guardado (Opcional)</Text>
              <TextInput
                style={[styles.input, { color: colors.foreground, borderColor: colors.border, backgroundColor: colors.background }]}
                placeholder="0,00"
                placeholderTextColor={colors.mutedForeground}
                keyboardType="numeric"
                value={newGoalSaved}
                onChangeText={(text) => setNewGoalSaved(formatCurrencyMask(text))}
                onFocus={() => setFormError('')}
              />

              <Text style={[styles.inputLabel, { color: colors.mutedForeground }]}>Cor de Destaque</Text>
              <View style={styles.colorGrid}>
                {GOAL_COLORS.map(c => (
                  <TouchableOpacity
                    key={c}
                    onPress={() => setNewGoalColor(c)}
                    accessibilityRole="radio"
                    accessibilityLabel={`Usar cor ${c}`}
                    accessibilityState={{ selected: newGoalColor === c }}
                    style={[
                      styles.colorOption,
                      { backgroundColor: c },
                      newGoalColor === c && styles.colorOptionSelected
                    ]}
                  >
                    {newGoalColor === c && <Ionicons name="checkmark" size={16} color="#FFF" />}
                  </TouchableOpacity>
                ))}
              </View>
            </ScrollView>

            {/* Original: paddingBottom fixo no StyleSheet sem insets.bottom no Android */}
            <View style={[styles.modalFooter, { borderTopColor: colors.border, paddingBottom: Math.max(insets.bottom, 16) + 12 }]}>
              <TouchableOpacity
                style={[styles.saveBtn, { backgroundColor: colors.primary }]}
                onPress={handleAddGoal}
                disabled={saving}
                accessibilityRole="button"
                accessibilityLabel="Salvar meta"
              >
                <Text style={styles.saveBtnText}>{saving ? 'Salvando...' : 'Salvar Meta'}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 12,
    flexWrap: 'wrap',
    paddingHorizontal: 20,
    paddingBottom: 16,
  },
  title: {
    fontSize: 28,
    fontWeight: '800',
  },
  subtitle: { fontSize: 15, marginTop: 4 },
  // Original: addBtn: { paddingHorizontal: 16, paddingVertical: 8, borderRadius: 8 },
  addBtn: { paddingHorizontal: 16, paddingVertical: 10, minHeight: 44, justifyContent: 'center', alignItems: 'center', borderRadius: 8, flexShrink: 0 },
  addBtnText: { color: '#FFF', fontWeight: '600', fontSize: 14 },
  content: {
    padding: 20,
    gap: 16,
  },
  emptyContainer: {
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 60,
    gap: 16,
  },
  emptyText: {
    fontSize: 18,
    fontWeight: '600',
    textAlign: 'center',
  },
  emptySubtext: {
    fontSize: 14,
    textAlign: 'center',
    paddingHorizontal: 32,
  },
  goalCard: {
    borderRadius: 16,
    padding: 16,
    borderWidth: StyleSheet.hairlineWidth,
    gap: 16,
  },
  goalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  goalIcon: {
    width: 32,
    height: 32,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  goalName: {
    fontSize: 16,
    fontWeight: '600',
    flexShrink: 1,
  },
  goalValues: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    gap: 12,
  },
  valueItem: {
    flex: 1,
    minWidth: 0,
  },
  iconActionBtn: {
    minWidth: 44,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  wideContent: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-start' },
  wideItem: { width: '48.5%', flexGrow: 1 },
  track: { height: 8, borderRadius: 4, overflow: 'hidden' },
  // Original: trackLabels: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 6 },
  trackLabels: { flexDirection: 'row', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, marginTop: 6 },
  // Original: emptyBtn: { marginTop: 8, paddingHorizontal: 16, paddingVertical: 8, borderRadius: 20, borderWidth: 1 },
  emptyBtn: { marginTop: 8, paddingHorizontal: 20, paddingVertical: 10, minHeight: 44, justifyContent: 'center', alignItems: 'center', borderRadius: 20, borderWidth: 1 },
  valueLabel: {
    fontSize: 12,
    marginBottom: 4,
  },
  valueText: {
    fontSize: 18,
    fontWeight: '700',
  },
  progressContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 12,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
  },
  progressText: {
    fontSize: 14,
    fontWeight: '600',
    flexShrink: 1,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'flex-end',
  },
  modalContent: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    maxHeight: '90%',
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 12,
    padding: 20,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  modalTitle: {
    fontSize: 20,
    fontWeight: '600',
    flex: 1,
    minWidth: 0,
  },
  // Original: closeBtn: { padding: 4 },
  closeBtn: {
    minWidth: 44,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalBody: { padding: 20 },
  inputLabel: {
    fontSize: 14,
    marginBottom: 8,
    fontWeight: '500',
  },
  input: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 12,
    padding: 16,
    fontSize: 16,
    marginBottom: 20,
  },
  colorGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
    marginBottom: 32,
  },
  // Original: colorOption: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  colorOption: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  colorOptionSelected: {
    borderWidth: 2,
    borderColor: '#FFF',
  },
  modalFooter: {
    padding: 20,
    // Original: paddingBottom: Platform.OS === 'ios' ? 40 : 20,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  saveBtn: {
    padding: 16,
    minHeight: 48,
    justifyContent: 'center',
    borderRadius: 12,
    alignItems: 'center',
  },
  saveBtnText: {
    color: '#FFF',
    fontSize: 16,
    fontWeight: '600',
  },
  formError: { fontSize: 14, fontWeight: '600', marginBottom: 16 },
});
