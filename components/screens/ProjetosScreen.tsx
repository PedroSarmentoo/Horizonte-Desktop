import React, { useState, useMemo } from 'react';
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
  Switch,
  // Original: useWindowDimensions,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '@/hooks/useTheme';
import { useStoreContext } from '@/context/StoreContext';
import { ProjetosBento } from './ProjetosBento';
import { useBentoWide } from '../bento';
import { EMPTY_PROJECT } from '@/lib/financialIndex';

const PROJECT_COLORS = [
  '#FF3B30', '#FF9500', '#FFCC00', '#4CD964', '#5AC8FA', '#007AFF', '#5856D6', '#FF2D55'
];

export function ProjetosScreen() {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  // Original: const { width: windowWidth, fontScale } = useWindowDimensions();
  // Original: const wide = windowWidth / fontScale >= 1100; // PC: cartões em 2 colunas
  const wide = useBentoWide(); // PC: cartões em 2 colunas (alinhado com bento.tsx)
  const bento = true; // Bento escuro também no celular (layout compacto dentro do componente)
  // Original: const { transactions, projects, getProjectStats, addProject, updateProject, deleteProject } = useStoreContext();
  const { transactions, projects, getProjectStats, addProject, updateProject, deleteProject, financialIndex } = useStoreContext();

  const [modalVisible, setModalVisible] = useState(false);
  const [editingProjectId, setEditingProjectId] = useState<string | null>(null);
  const [newProjectName, setNewProjectName] = useState('');
  const [newProjectBudget, setNewProjectBudget] = useState('');
  const [newProjectColor, setNewProjectColor] = useState(PROJECT_COLORS[0]);
  const [newProjectActive, setNewProjectActive] = useState(true);
  // Original: const [newProjectKind, setNewProjectKind] = useState<'projeto' | 'limite'>('projeto');
  const [newProjectKind, setNewProjectKind] = useState<'projeto' | 'limite' | 'gastos'>('projeto');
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

  const openNewProjectModal = () => {
    setEditingProjectId(null);
    setNewProjectName('');
    setNewProjectBudget('');
    setNewProjectColor(PROJECT_COLORS[0]);
    setNewProjectActive(true);
    setNewProjectKind('projeto');
    setFormError('');
    setModalVisible(true);
  };

  const handleEditProject = (project: any) => {
    setEditingProjectId(project.id);
    setNewProjectName(project.name);
    // Original: setNewProjectBudget(formatCurrencyMask(String(project.targetBudget * 100)));
    setNewProjectBudget(project.targetBudget > 0 ? formatCurrencyMask(String(Math.round(project.targetBudget * 100))) : '');
    setNewProjectColor(project.color);
    setNewProjectActive(project.active !== false); // Default to true if undefined
    // Original: setNewProjectKind(project.kind === 'limite' ? 'limite' : 'projeto');
    setNewProjectKind(project.kind === 'limite' ? 'limite' : project.kind === 'gastos' ? 'gastos' : 'projeto');
    setFormError('');
    setModalVisible(true);
  };

  const handleDeleteProject = (id: string) => {
    if (Platform.OS === 'web') {
      if (window.confirm('Tem certeza que deseja excluir este projeto? As transações vinculadas não serão apagadas, apenas desvinculadas.')) {
        deleteProject(id).catch(() => Alert.alert('Não foi possível excluir', 'Tente novamente. Seus dados foram preservados.'));
      }
    } else {
      Alert.alert(
        'Excluir Projeto',
        'Tem certeza que deseja excluir este projeto? As transações vinculadas não serão apagadas, apenas desvinculadas.',
        [
          { text: 'Cancelar', style: 'cancel' },
          { text: 'Excluir', style: 'destructive', onPress: () => deleteProject(id).catch(() => Alert.alert('Não foi possível excluir', 'Tente novamente. Seus dados foram preservados.')) },
        ]
      );
    }
  };

  const handleAddProject = async () => {
    const name = newProjectName.trim();
    // Original: const numericBudget = parseFloat(newProjectBudget.replace(/\./g, '').replace(',', '.'));
    const isGastos = newProjectKind === 'gastos';
    const numericBudget = isGastos ? 0 : parseFloat(newProjectBudget.replace(/\./g, '').replace(',', '.'));
    if (!name) {
      setFormError('Informe um nome para o projeto.');
      return;
    }
    // Original: if (!Number.isFinite(numericBudget) || numericBudget <= 0) {
    if (!isGastos && (!Number.isFinite(numericBudget) || numericBudget <= 0)) {
      setFormError(newProjectKind === 'limite' ? 'Informe um limite de gastos maior que zero.' : 'Informe um orçamento maior que zero.');
      return;
    }

    setSaving(true);
    setFormError('');
    try {
      if (editingProjectId) {
        await updateProject({ id: editingProjectId, name, targetBudget: numericBudget, color: newProjectColor, active: newProjectActive, kind: newProjectKind });
      } else {
        await addProject({ name, targetBudget: numericBudget, color: newProjectColor, active: newProjectActive, kind: newProjectKind });
      }
      setModalVisible(false);
      setEditingProjectId(null);
      setNewProjectName('');
      setNewProjectBudget('');
      setNewProjectColor(PROJECT_COLORS[0]);
      setNewProjectActive(true);
      setNewProjectKind('projeto');
    } catch {
      setFormError('Não foi possível salvar o projeto. Tente novamente.');
    } finally {
      setSaving(false);
    }
  };

  const projectStats = useMemo(() => {
    return projects.map((project) => {
      const stats = getProjectStats(project.id);
      const idxStats = financialIndex?.projects?.get(project.id) || EMPTY_PROJECT;
      const pending = Math.max(0, Math.round((idxStats.spent - idxStats.realisedSpent) * 100) / 100);

      const progress = project.targetBudget > 0 ? Math.min(stats.spent / project.targetBudget, 1) : 0;
      // Original: const isOverBudget = stats.spent > project.targetBudget;
      const isOverBudget = project.kind !== 'gastos' && stats.spent > project.targetBudget;

      return {
        ...project,
        totalIncome: stats.income,
        totalSpent: stats.spent,
        available: stats.available,
        progress,
        isOverBudget,
        pending,
      };
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  // Original: }, [projects, getProjectStats, transactions]);
  }, [projects, getProjectStats, transactions, financialIndex]);

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      {/* Original: header sem gap/flexWrap, container do título sem flex:1/minWidth e botão sem minHeight:44 */}
      <View style={[styles.header, { paddingTop: insets.top + 20, paddingHorizontal: wide ? 20 : 16 }]}>
        <View style={{ flex: 1, minWidth: 140 }}>
          <Text style={[styles.headerTitle, { color: colors.foreground }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>Projetos</Text>
          <Text style={[styles.headerSubtitle, { color: colors.mutedForeground }]} numberOfLines={1}>
            Centro de Custos
          </Text>
        </View>
        <TouchableOpacity
          style={[styles.newProjectBtn, { backgroundColor: colors.primary }]}
          onPress={openNewProjectModal}
          accessibilityRole="button"
          accessibilityLabel="Criar novo projeto"
        >
          <Text style={styles.newProjectBtnText} numberOfLines={1}>Novo Projeto</Text>
        </TouchableOpacity>
      </View>

      {/* Original: contentContainerStyle={[styles.content, wide && styles.wideContent]} */}
      <ScrollView contentContainerStyle={[styles.content, !wide && { paddingHorizontal: 14 }, wide && styles.wideContent, { paddingBottom: insets.bottom + 96 }]} showsVerticalScrollIndicator={false}>
        {projectStats.length === 0 ? (
          <View style={styles.emptyState}>
            <Ionicons name="briefcase-outline" size={64} color={colors.mutedForeground} style={{ opacity: 0.5 }} />
            <Text style={[styles.emptyTitle, { color: colors.foreground }]}>Nenhum projeto ativo</Text>
            <Text style={[styles.emptyText, { color: colors.mutedForeground }]}>
              Crie projetos para isolar e acompanhar gastos específicos (ex: Reforma, Viagem, Setup PC).
            </Text>
            <TouchableOpacity
              style={[styles.mockBtn, { borderColor: colors.primary }]}
              onPress={openNewProjectModal}
              accessibilityRole="button"
              accessibilityLabel="Criar primeiro projeto"
            >
              <Text style={{ color: colors.primary, fontWeight: '600' }}>Criar Projeto</Text>
            </TouchableOpacity>
          </View>
        ) : bento ? (
          <ProjetosBento projects={projectStats} transactions={transactions} onEdit={handleEditProject} onDelete={handleDeleteProject} />
        ) : (
          projectStats.map((project) => {
            const isInactive = project.active === false;
            return (
              <View key={project.id} style={[styles.card, wide && styles.wideItem, { backgroundColor: colors.card, borderColor: colors.border, opacity: isInactive ? 0.6 : 1 }]}>
                <View style={styles.cardHeader}>
                  <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 12, flex: 1 }}>
                    <View style={[styles.iconBox, { backgroundColor: isInactive ? colors.mutedForeground + '20' : project.color + '20' }]}>
                      <Ionicons name="briefcase-outline" size={18} color={isInactive ? colors.mutedForeground : project.color} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.projectName, { color: colors.foreground }]} numberOfLines={1}>
                        {project.name}
                        {isInactive && <Text style={{ color: colors.mutedForeground, fontSize: 12, fontWeight: 'normal' }}> (Inativo)</Text>}
                      </Text>
                      <Text style={[styles.spentText, { color: project.available < 0 && !isInactive ? colors.destructive : colors.primary, marginTop: 4, fontWeight: '600' }]}>
                        Disponível: {formatCurrency(project.available)}
                      </Text>
                    </View>
                  </View>
                  <View style={{ flexDirection: 'row', gap: 16, alignItems: 'center' }}>
                    <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Editar ${project.name}`} onPress={() => handleEditProject(project)} hitSlop={{top: 10, bottom: 10, left: 10, right: 10}}>
                      <Ionicons name="pencil-outline" size={20} color={colors.mutedForeground} />
                    </TouchableOpacity>
                    <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Excluir ${project.name}`} onPress={() => handleDeleteProject(project.id)} hitSlop={{top: 10, bottom: 10, left: 10, right: 10}}>
                      <Ionicons name="trash-outline" size={20} color={colors.destructive} />
                    </TouchableOpacity>
                  </View>
                </View>

                <View style={styles.progressContainer}>
                  <View style={[styles.progressBarBg, { backgroundColor: colors.border }]}>
                    <View
                      style={[
                        styles.progressBarFill,
                        { 
                          backgroundColor: isInactive ? colors.mutedForeground : (project.isOverBudget ? colors.destructive : project.color),
                          width: `${project.progress * 100}%` 
                        }
                      ]}
                    />
                  </View>
                  <View style={styles.budgetLabels}>
                    <Text style={[styles.budgetLabelText, { color: project.isOverBudget && !isInactive ? colors.destructive : colors.mutedForeground }]}>
                      {project.targetBudget > 0 ? `${Math.round((project.totalSpent / project.targetBudget) * 100)}% do orçamento` : 'Sem orçamento'}
                    </Text>
                    <Text style={[styles.budgetLabelText, { color: colors.mutedForeground }]}>
                      Juntei: {formatCurrency(project.totalIncome)}
                    </Text>
                    <Text style={[styles.budgetLabelText, { color: colors.mutedForeground }]}>
                      Gasto: {formatCurrency(project.totalSpent)} / Orç: {formatCurrency(project.targetBudget)}
                    </Text>
                  </View>
                </View>
              </View>
            );
          })
        )}
        {/* Original: <View style={{ height: 100 }} /> (substituído por paddingBottom com insets.bottom no contentContainerStyle) */}
      </ScrollView>

      <Modal
        visible={modalVisible}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setModalVisible(false)}
      >
        <KeyboardAvoidingView
          style={{ flex: 1, backgroundColor: colors.background }}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        >
          {/* Original: botões do modalHeader sem área mínima de 44dp/hitSlop e modalTitle sem flex:1/numberOfLines */}
          <View style={[styles.modalHeader, { borderBottomColor: colors.border, paddingTop: Math.max(insets.top, 16) }]}>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel="Fechar formulário" onPress={() => setModalVisible(false)} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }} style={{ minWidth: 44, minHeight: 44, alignItems: 'flex-start', justifyContent: 'center' }}>
              <Ionicons name="close" size={24} color={colors.foreground} />
            </TouchableOpacity>
            <Text style={[styles.modalTitle, { color: colors.foreground, flex: 1, textAlign: 'center' }]} numberOfLines={1}>
              {editingProjectId ? 'Editar Projeto' : 'Novo Projeto'}
            </Text>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel="Salvar projeto" onPress={handleAddProject} disabled={saving} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }} style={{ minWidth: 44, minHeight: 44, alignItems: 'flex-end', justifyContent: 'center' }}>
              <Text style={[styles.saveBtnText, { color: saving ? colors.mutedForeground : colors.primary }]} numberOfLines={1}>
                {saving ? 'Salvando...' : 'Salvar'}
              </Text>
            </TouchableOpacity>
          </View>

          {/* Original: <ScrollView style={styles.modalContent} contentContainerStyle={{ paddingBottom: insets.bottom + 32 }} ...> */}
          <ScrollView style={{ flex: 1 }} contentContainerStyle={[styles.modalContent, { paddingBottom: insets.bottom + 32 }]} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
            {!!formError && <Text accessibilityRole="alert" style={[styles.formError, { color: colors.destructive }]}>{formError}</Text>}
            <View style={styles.field}>
              <Text style={[styles.label, { color: colors.mutedForeground }]}>Tipo</Text>
              {/* Original: <View style={{ flexDirection: 'row', gap: 8 }}> sem flexWrap e botões sem minHeight/minWidth */}
              {/* Original: {([['projeto', 'Projeto'], ['limite', 'Orçamento limite']] as const).map(([k, title]) => (... onPress={() => setNewProjectKind(k)} */}
              <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
                {([['projeto', 'Projeto'], ['limite', 'Orçamento limite'], ['gastos', 'Só controle de gastos']] as const).map(([k, title]) => (
                  <TouchableOpacity key={k} accessibilityRole="button" accessibilityLabel={`Tipo ${title}`} accessibilityState={{ selected: newProjectKind === k }} onPress={() => { setNewProjectKind(k); setFormError(''); }}
                    style={{ flex: 1, minWidth: 130, minHeight: 44, padding: 12, borderRadius: 10, borderWidth: 1, alignItems: 'center', justifyContent: 'center', borderColor: newProjectKind === k ? colors.primary : colors.border, backgroundColor: newProjectKind === k ? colors.primary + '22' : colors.card }}>
                    <Text style={{ color: colors.foreground, fontWeight: newProjectKind === k ? '700' : '500', textAlign: 'center' }}>{title}</Text>
                  </TouchableOpacity>
                ))}
              </View>
              <Text style={{ color: colors.mutedForeground, fontSize: 13 }}>
                {/* Original: {newProjectKind === 'limite' ? 'Acompanha só os gastos contra um teto: mostra quanto já gastou, quanto resta e avisa ao se aproximar ou estourar.' : 'Isola os lançamentos de um objetivo (reforma, viagem…), com orçamento alvo e o que você juntou.'} */}
                {newProjectKind === 'gastos'
                  ? 'Só soma o que você gastou, sem orçamento: mostra o total, os gastos por categoria e quanto ainda falta pagar.'
                  : newProjectKind === 'limite'
                    ? 'Acompanha só os gastos contra um teto: mostra quanto já gastou, quanto resta e avisa ao se aproximar ou estourar.'
                    : 'Isola os lançamentos de um objetivo (reforma, viagem…), com orçamento alvo e o que você juntou.'}
              </Text>
            </View>

            <View style={styles.field}>
              <Text style={[styles.label, { color: colors.mutedForeground }]}>Nome do Projeto</Text>
              <TextInput
                style={[styles.input, { color: colors.foreground, borderColor: colors.border, backgroundColor: colors.card }]}
                value={newProjectName}
                onChangeText={setNewProjectName}
                onFocus={() => setFormError('')}
                placeholder="Ex: Reforma do Quarto"
                placeholderTextColor={colors.mutedForeground}
              />
            </View>

            {newProjectKind !== 'gastos' && (
              <View style={styles.field}>
                <Text style={[styles.label, { color: colors.mutedForeground }]}>{newProjectKind === 'limite' ? 'Limite de gastos' : 'Orçamento Alvo'}</Text>
                <TextInput
                  style={[styles.amountInput, { color: colors.foreground, borderBottomColor: colors.border }]}
                  value={newProjectBudget}
                  onChangeText={(t) => setNewProjectBudget(formatCurrencyMask(t))}
                  onFocus={() => setFormError('')}
                  placeholder="0,00"
                  keyboardType="numeric"
                  placeholderTextColor={colors.mutedForeground}
                />
              </View>
            )}

            <View style={styles.field}>
              <Text style={[styles.label, { color: colors.mutedForeground }]}>Cor do Projeto</Text>
              <View style={styles.colorRow}>
                {/* Original: colorCircle 32x32 sem hitSlop nem accessibilityRole/Label */}
                {PROJECT_COLORS.map(c => (
                  <TouchableOpacity
                    key={c}
                    accessibilityRole="button"
                    accessibilityLabel={`Cor ${c}`}
                    accessibilityState={{ selected: newProjectColor === c }}
                    hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                    style={[
                      styles.colorCircle,
                      { backgroundColor: c },
                      newProjectColor === c && styles.colorCircleSelected
                    ]}
                    onPress={() => setNewProjectColor(c)}
                  />
                ))}
              </View>
            </View>
            
            {/* Original: <View> dos textos sem flex:1/minWidth:0, empurrando o Switch para fora da tela no celular */}
            <View style={[styles.field, { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginTop: 10 }]}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={[styles.label, { color: colors.foreground, marginBottom: 2 }]}>Projeto Ativo</Text>
                <Text style={{ color: colors.mutedForeground, fontSize: 13 }}>Projetos inativos não aparecem no quadro da tela inicial.</Text>
              </View>
              <Switch
                value={newProjectActive}
                onValueChange={setNewProjectActive}
                trackColor={{ false: colors.border, true: colors.primary }}
              />
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  // Original: header: { paddingHorizontal: 20, paddingBottom: 10, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  header: { paddingHorizontal: 20, paddingBottom: 10, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' },
  headerTitle: { fontSize: 28, fontWeight: '800' },
  headerSubtitle: { fontSize: 15, marginTop: 4 },
  // Original: newProjectBtn: { paddingHorizontal: 16, paddingVertical: 8, borderRadius: 8 },
  newProjectBtn: { paddingHorizontal: 16, paddingVertical: 10, minHeight: 44, justifyContent: 'center', borderRadius: 8, flexShrink: 0 },
  newProjectBtnText: { color: '#FFF', fontWeight: '600', fontSize: 14 },
  content: { padding: 20, gap: 16 },
  wideContent: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-start' },
  wideItem: { width: '48.5%', flexGrow: 1 },
  card: {
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  iconBox: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  projectName: { fontSize: 16, fontWeight: '700' },
  spentText: { fontSize: 18, fontWeight: '800' },
  progressContainer: { gap: 8 },
  progressBarBg: { height: 8, borderRadius: 4, overflow: 'hidden' },
  progressBarFill: { height: '100%', borderRadius: 4 },
  budgetLabels: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: 6 },
  budgetLabelText: { fontSize: 12, fontWeight: '500' },
  // Original: modalHeader sem gap e padding: 20 fixo
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingHorizontal: 16,
    paddingBottom: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  modalTitle: { fontSize: 17, fontWeight: '600' },
  saveBtnText: { fontSize: 16, fontWeight: '600' },
  // Original: modalContent: { padding: 20, gap: 24 },
  modalContent: { padding: 20, gap: 4 },
  field: { gap: 8, marginBottom: 20 },
  label: { fontSize: 12, fontWeight: '700', textTransform: 'uppercase' },
  input: { borderWidth: 1, borderRadius: 10, padding: 14, fontSize: 16 },
  amountInput: { fontSize: 32, fontWeight: '700', borderBottomWidth: 1, paddingBottom: 8 },
  colorRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginTop: 8 },
  colorCircle: { width: 32, height: 32, borderRadius: 16 },
  colorCircleSelected: { borderWidth: 3, borderColor: '#FFF', shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.5, shadowRadius: 3, elevation: 4 },
  emptyState: { width: '100%', alignItems: 'center', justifyContent: 'center', paddingVertical: 60, gap: 12 },
  emptyTitle: { fontSize: 18, fontWeight: '700', marginTop: 8 },
  emptyText: { textAlign: 'center', fontSize: 14, lineHeight: 20, paddingHorizontal: 20 },
  mockBtn: { marginTop: 16, paddingHorizontal: 16, paddingVertical: 8, borderRadius: 20, borderWidth: 1 },
  formError: { fontSize: 14, fontWeight: '600', marginBottom: 4 },
});
