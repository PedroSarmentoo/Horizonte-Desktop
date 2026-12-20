// components/screens/MenuScreen.tsx
import React, { useState } from 'react'
import {
  View,
  Text,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  Alert,
  Platform,
  Modal,
  useWindowDimensions,
} from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { useTheme } from '@/hooks/useTheme'
import { useStoreContext } from '@/context/StoreContext'
import * as FileSystem from 'expo-file-system'
import * as Sharing from 'expo-sharing'
import * as DocumentPicker from 'expo-document-picker'
import { PRIMARY_COLORS } from '@/constants/theme'
import { TagManagementModal } from '../TagManagementModal'
import { CloudSyncPanel } from '../CloudSyncPanel'
import { CloudWebPanel } from '../CloudWebPanel'
import { AdjustmentManagementModal } from '../AdjustmentManagementModal'
import { createBackup, parseBackup } from '@/lib/backup'
import { buildTransactionsCsv } from '@/lib/csvExport'
import { version as appVersion } from '../../package.json'
import { MenuBento } from './MenuBento'

interface MenuItemProps {
  icon: string
  label: string
  value?: string
  onPress?: () => void
  danger?: boolean
  disabled?: boolean
  colors: any
}

function MenuItem({ icon, label, value, onPress, danger, disabled = false, colors }: MenuItemProps) {
  return (
    <TouchableOpacity
      style={[styles.menuItem, disabled && { opacity: 0.55 }]}
      onPress={onPress}
      activeOpacity={0.7}
      disabled={!onPress || disabled}
      accessibilityRole="button"
      accessibilityLabel={value ? `${label}, ${value}` : label}
      accessibilityState={{ disabled: !onPress || disabled }}
    >
      <View style={[styles.menuIcon, { backgroundColor: danger ? colors.dangerLight : colors.secondary }]}>
        <Ionicons
          name={icon as any}
          size={18}
          color={danger ? colors.destructive : colors.primary}
        />
      </View>
      {/* Original:
      <Text style={[styles.menuLabel, { color: danger ? colors.destructive : colors.foreground }]}>
        {label}
      </Text>
      {value && (
        <Text style={[styles.menuValue, { color: colors.mutedForeground }]}>{value}</Text>
      )}
      {onPress && (
        <Ionicons name="chevron-forward" size={16} color={colors.mutedForeground} />
      )}
      */}
      <Text numberOfLines={2} ellipsizeMode="tail" style={[styles.menuLabel, { color: danger ? colors.destructive : colors.foreground }]}>
        {label}
      </Text>
      {!!value && (
        <Text numberOfLines={1} ellipsizeMode="tail" style={[styles.menuValue, { color: colors.mutedForeground }]}>{value}</Text>
      )}
      {onPress && (
        <Ionicons name="chevron-forward" size={16} color={colors.mutedForeground} style={{ flexShrink: 0 }} />
      )}
    </TouchableOpacity>
  )
}

interface MenuScreenProps {
  onNavigateToAccounts: () => void
  onNavigateToProjects: () => void
  onNavigateToMetas: () => void
  onNavigateToHomeLayout: () => void
  onNavigateToTotaisLayout: () => void
  onNavigateToReceber?: () => void
}

export function MenuScreen({ onNavigateToAccounts, onNavigateToProjects, onNavigateToMetas, onNavigateToHomeLayout, onNavigateToTotaisLayout, onNavigateToReceber }: MenuScreenProps) {
  const { width: winWidth, fontScale } = useWindowDimensions()
  const wide = winWidth / fontScale >= 1100 // PC: seções em 2 colunas
  const { colors, themeMode, setThemeMode, primaryColor, setPrimaryColor, reloadTheme } = useTheme()
  const { 
    accounts, 
    transactions, 
    restoreBackup,
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    totalBalance, 
    clearAllData,
    syncBalances,
    purgeAdjustments,
  } = useStoreContext()

  const [themeModalVisible, setThemeModalVisible] = useState(false)
  const [colorModalVisible, setColorModalVisible] = useState(false)
  const [tagModalVisible, setTagModalVisible] = useState(false) // 👉 Novo estado
  const [adjustmentModalVisible, setAdjustmentModalVisible] = useState(false) // 👉 Novo estado
  const [busyOperation, setBusyOperation] = useState<string | null>(null)

  const runOperation = async (name: string, operation: () => Promise<unknown>) => {
    if (busyOperation) return
    setBusyOperation(name)
    try { await operation() } finally { setBusyOperation(null) }
  }

  const themeModeLabel = {
    light: 'Claro',
    dark: 'Escuro',
    system: 'Automático'
  }[themeMode]

  const currentColorLabel = PRIMARY_COLORS.find(c => c.value === primaryColor)?.label || 'Customizada'

  const handleSyncBalances = async () => {
    if (Platform.OS === 'web') {
      if (window.confirm('Isso irá recalcular o saldo de todas as suas contas com base no histórico de transações. Deseja continuar?')) {
        await runOperation('sync', () => syncBalances(transactions, accounts));
        alert('Saldos sincronizados com sucesso!');
      }
    } else {
      Alert.alert(
        'Sincronizar Saldos',
        'Isso irá recalcular o saldo de todas as suas contas com base no histórico de transações. Útil para corrigir erros de integridade. Deseja continuar?',
        [
          { text: 'Cancelar', style: 'cancel' },
          { 
            text: 'Sincronizar', 
            onPress: async () => {
              await runOperation('sync', () => syncBalances(transactions, accounts));
              Alert.alert('Sucesso', 'Saldos sincronizados com sucesso!');
            } 
          }
        ]
      )
    }
  }

  const handlePurgeAdjustments = async () => {
    if (Platform.OS === 'web') {
      if (window.confirm('Isso irá excluir todos os ajustes, inclusive os saldos iniciais. Os saldos das contas serão recalculados imediatamente sem esses valores. Deseja continuar?')) {
        await runOperation('purge', purgeAdjustments);
        alert('Ajustes removidos com sucesso!');
      }
    } else {
      Alert.alert(
        'Limpar Ajustes de Saldo',
        'Isso irá excluir todos os ajustes, inclusive os saldos iniciais. Os saldos das contas serão recalculados imediatamente sem esses valores. Deseja continuar?',
        [
          { text: 'Cancelar', style: 'cancel' },
          { 
            text: 'Limpar Ajustes', 
            style: 'destructive',
            onPress: async () => {
              await runOperation('purge', purgeAdjustments);
              Alert.alert('Sucesso', 'Ajustes removidos com sucesso!');
            } 
          }
        ]
      )
    }
  }

  // --- EXPORTAR PARA EXCEL (CSV) ---
  const handleExportCSV = async () => {
    try {
      if (transactions.length === 0) {
        Alert.alert('Aviso', 'Não há dados para exportar.')
        return
      }

      const csvString = buildTransactionsCsv(transactions, accounts)

      const fileName = `Horizonte_Relatorio_${new Date().getTime()}.csv`

      if (Platform.OS === 'web') {
        const blob = new Blob([csvString], { type: 'text/csv;charset=utf-8;' })
        const url = URL.createObjectURL(blob)
        const link = document.createElement('a')
        link.href = url
        link.setAttribute('download', fileName)
        link.style.visibility = 'hidden'
        document.body.appendChild(link)
        link.click()
        document.body.removeChild(link)
        return
      }

      const fileUri = FileSystem.documentDirectory + fileName
      await FileSystem.writeAsStringAsync(fileUri, csvString, {
        encoding: FileSystem.EncodingType.UTF8,
      })

      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(fileUri, { mimeType: 'text/csv', dialogTitle: 'Exportar Relatório Excel' })
      }
    } catch (error) {
      console.error(error)
      Alert.alert('Erro', 'Não foi possível exportar os dados para CSV.')
    }
  }

  // --- CRIAR BACKUP (JSON COMPLETO) ---
  const handleCreateBackup = async () => {
    try {
      // Reúne todos os dados estruturais do aplicativo
      const backupData = await createBackup();

      const jsonString = JSON.stringify(backupData);
      const fileName = `Horizonte_Backup_${new Date().getTime()}.json`;

      if (Platform.OS === 'web') {
        const blob = new Blob([jsonString], { type: 'application/json;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.setAttribute('download', fileName);
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        return;
      }

      // Usa documentDirectory para arquivos que o usuário deve ter acesso/compartilhar
      const fileUri = FileSystem.documentDirectory + fileName;
      await FileSystem.writeAsStringAsync(fileUri, jsonString, { encoding: FileSystem.EncodingType.UTF8 });

      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(fileUri, { mimeType: 'application/json', dialogTitle: 'Salvar Backup Seguro' });
      } else {
        Alert.alert('Aviso', 'O compartilhamento de arquivos não está disponível neste dispositivo.');
      }
    } catch (error) {
      console.error(error);
      Alert.alert('Erro', 'Falha ao criar o arquivo de backup.');
    }
  }

  // --- RESTAURAR BACKUP (LÊ JSON E SOBRESCREVE) ---
  const handleRestoreBackup = async () => {
    try {
      let fileContent: string;

      if (Platform.OS === 'web') {
        const result = await DocumentPicker.getDocumentAsync({
          type: 'application/json',
        });

        if (result.canceled || !result.assets || result.assets.length === 0) return;

        const file = result.assets[0].file;
        if (!file) {
          Alert.alert('Erro', 'Não foi possível acessar o arquivo selecionado.');
          return;
        }

        fileContent = await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = (e) => resolve(e.target?.result as string);
          reader.onerror = (e) => reject(new Error('Erro ao ler arquivo'));
          reader.readAsText(file);
        });
      } else {
        // 1. Pede para o usuário escolher o arquivo
        const result = await DocumentPicker.getDocumentAsync({
          type: 'application/json',
          copyToCacheDirectory: true,
        });

        if (result.canceled || !result.assets || result.assets.length === 0) return;

        const fileUri = result.assets[0].uri;
        fileContent = await FileSystem.readAsStringAsync(fileUri);
      }
      
      // 2. Faz o parse do JSON
      let parsedData;
      try {
        parsedData = JSON.parse(fileContent);
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      } catch (e) {
        Alert.alert('Erro', 'O arquivo selecionado não é um backup válido do Horizonte.');
        return;
      }

      let parsedBackup;
      try {
        parsedBackup = parseBackup(parsedData);
      } catch (error) {
        Alert.alert('Erro', error instanceof Error ? error.message : 'Backup inválido.');
        return;
      }
      const extractedData = parsedBackup.data;
      const legacyWarning = parsedBackup.legacy
        ? '\nEste backup antigo não contém todos os cadastros e configurações. Campos ausentes serão redefinidos e vínculos sem cadastro serão removidos.'
        : '';

      const performRestore = () => runOperation('restore', async () => {
        try {
          await restoreBackup(parsedData);
          await reloadTheme();
          Alert.alert('Sucesso', 'Backup restaurado. Seus dados já estão disponíveis.');
        } catch {
          Alert.alert('Erro', 'Não foi possível concluir a restauração. Os dados anteriores serão preservados ou recuperados na próxima abertura.');
        }
      });
      // 4. Confirmação crítica de substituição
      if (Platform.OS === 'web') {
        if (window.confirm(`Isso irá apagar todos os dados atuais e restaurar o backup com ${extractedData.transactions.length} lançamentos. Tem certeza?${legacyWarning}`)) {
          await performRestore();
        }
      } else {
        Alert.alert(
          'Restaurar Dados',
          `Isso irá apagar todos os dados atuais e restaurar o backup com ${extractedData.transactions.length} lançamentos. Tem certeza?${legacyWarning}`,
          [
            { text: 'Cancelar', style: 'cancel' },
            {
              text: 'Sim, Restaurar',
              style: 'destructive',
              onPress: performRestore
            }
          ]
        );
      }
    } catch (error) {
      console.error(error);
      Alert.alert('Erro', 'Ocorreu um problema ao tentar ler o arquivo de backup.');
    }
  }

  const isBento = true // Bento escuro também no celular
  const divider = { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border }
  const divided = (items: React.ReactNode[]) => items.map((item, i) => <View key={i} style={i ? divider : undefined}>{item}</View>)

  const managementItems = divided([
    ...(onNavigateToReceber ? [<MenuItem key="r" icon="people-outline" label="A receber" onPress={onNavigateToReceber} colors={colors} />] : []),
    <MenuItem key="a" icon="wallet-outline" label="Gerenciar Contas" onPress={onNavigateToAccounts} colors={colors} />,
    <MenuItem key="p" icon="folder-open-outline" label="Gerenciar Projetos" colors={colors} onPress={onNavigateToProjects} />,
    <MenuItem key="m" icon="flag-outline" label="Gerenciar Metas" colors={colors} onPress={onNavigateToMetas} />,
    <MenuItem key="c" icon="pricetags-outline" label="Gerenciar Categorias" onPress={() => setTagModalVisible(true)} colors={colors} />,
    <MenuItem key="j" icon="construct-outline" label="Ajustes de Saldo" onPress={() => setAdjustmentModalVisible(true)} colors={colors} />,
  ])
  const homeItems = [
    <MenuItem key="h" icon="options-outline" label="Personalizar Tela Inicial" onPress={onNavigateToHomeLayout} colors={colors} />,
    <MenuItem key="t" icon="bar-chart-outline" label="Personalizar Tela de Totais" onPress={onNavigateToTotaisLayout} colors={colors} />,
  ]
  const themeItems = [
    <MenuItem key="th" icon="moon-outline" label="Tema" value={themeModeLabel} onPress={() => setThemeModalVisible(true)} colors={colors} />,
    <MenuItem key="co" icon="color-palette-outline" label="Cor principal" value={currentColorLabel} onPress={() => setColorModalVisible(true)} colors={colors} />,
  ]
  const backupItems = divided([
    <MenuItem key="b" icon="download-outline" label="Criar Backup de Segurança" value={busyOperation === 'backup' ? 'Preparando...' : undefined} disabled={!!busyOperation} onPress={() => runOperation('backup', handleCreateBackup)} colors={colors} />,
    <MenuItem key="r" icon="push-outline" label="Restaurar Backup" value={busyOperation === 'restore' ? 'Lendo...' : undefined} disabled={!!busyOperation} onPress={() => runOperation('restore', handleRestoreBackup)} colors={colors} />,
    <MenuItem key="e" icon="document-text-outline" label="Exportar para Excel (CSV)" value={busyOperation === 'export' ? 'Exportando...' : undefined} disabled={!!busyOperation} onPress={() => runOperation('export', handleExportCSV)} colors={colors} />,
  ])
  const handleClearAll = () => {
    if (Platform.OS === 'web') {
      if (window.confirm('Atenção: Isso irá apagar todos os dados permanentemente. Tem certeza?')) {
        void runOperation('clear', clearAllData)
      }
    } else {
      Alert.alert(
        'Atenção Crítica',
        'Isso irá apagar todos os seus dados permanentemente e não pode ser desfeito. Faça um backup antes. Tem certeza?',
        [
          { text: 'Cancelar', style: 'cancel' },
          { text: 'Apagar Tudo', style: 'destructive', onPress: () => void runOperation('clear', clearAllData) }
        ]
      )
    }
  }
  const dangerItems = divided([
    <MenuItem key="s" icon="sync-outline" label="Sincronizar Saldos (Correção)" value={busyOperation === 'sync' ? 'Sincronizando...' : undefined} disabled={!!busyOperation} onPress={handleSyncBalances} colors={colors} />,
    <MenuItem key="p" icon="beaker-outline" label="Limpar Ajustes de Saldo" value={busyOperation === 'purge' ? 'Limpando...' : undefined} onPress={handlePurgeAdjustments} disabled={!!busyOperation} danger colors={colors} />,
    <MenuItem key="x" icon="trash-outline" label="Limpar todos os dados" value={busyOperation === 'clear' ? 'Limpando...' : undefined} disabled={!!busyOperation} onPress={handleClearAll} danger colors={colors} />,
  ])
  const box = (items: React.ReactNode) => <View style={[styles.section, { backgroundColor: colors.card, borderColor: colors.border }]}>{items}</View>
  const cloudPanel = Platform.OS === 'web' ? <CloudWebPanel embedded={isBento} /> : <CloudSyncPanel />

  return (
    // Original: <ScrollView style={{ flex: 1, backgroundColor: colors.background }} contentContainerStyle={isBento ? undefined : [styles.content, wide && styles.contentWide]} showsVerticalScrollIndicator={false}>
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.background }}
      contentContainerStyle={isBento ? undefined : [styles.content, wide && styles.contentWide]}
      showsVerticalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
    >
      {isBento ? (
        <MenuBento
          accounts={accounts.length}
          transactions={transactions.length}
          cloud={cloudPanel}
          management={box(managementItems)}
          home={box(divided(homeItems))}
          backup={box(backupItems)}
          appearance={box(divided(themeItems))}
          danger={box(dangerItems)}
          version={appVersion}
        />
      ) : (
      <>
      <View style={[styles.statsRow, wide && { width: '100%' }]}>
        <View style={[styles.statCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <Text style={[styles.statValue, { color: colors.foreground }]}>{accounts.length}</Text>
          <Text style={[styles.statLabel, { color: colors.mutedForeground }]}>Contas</Text>
        </View>
        <View style={[styles.statCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <Text style={[styles.statValue, { color: colors.foreground }]}>{transactions.length}</Text>
          <Text style={[styles.statLabel, { color: colors.mutedForeground }]}>Lançamentos</Text>
        </View>
      </View>

      {cloudPanel}

      <View style={wide ? styles.menuCol : styles.menuColNarrow}>
      <Text style={[styles.sectionTitle, { color: colors.mutedForeground }]}>GERENCIAMENTO</Text>
      {box(managementItems)}
      </View>

      <View style={wide ? styles.menuCol : styles.menuColNarrow}>
      <Text style={[styles.sectionTitle, { color: colors.mutedForeground }]}>APARÊNCIA</Text>
      {box(divided([...homeItems, ...themeItems]))}
      </View>

      <View style={wide ? styles.menuCol : styles.menuColNarrow}>
      <Text style={[styles.sectionTitle, { color: colors.mutedForeground }]}>BACKUP E EXPORTAÇÃO</Text>
      {box(backupItems)}
      </View>

      <View style={wide ? styles.menuCol : styles.menuColNarrow}>
      <Text style={[styles.sectionTitle, { color: colors.destructive }]}>CORREÇÕES E ZONA DE RISCO</Text>
      {box(dangerItems)}
      </View>

      <Text style={[styles.footer, { color: colors.mutedForeground }]}>
        Horizonte · Gestão Financeira Pessoal · v{appVersion}
      </Text>
      <View style={{ height: 20 }} />
      </>
      )}

      {/* Modais de Tema e Cor */}
      <Modal visible={themeModalVisible} transparent animationType="fade" onRequestClose={() => setThemeModalVisible(false)}>
        <View style={styles.modalOverlay}>
          <View style={[styles.modalContent, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <Text style={[styles.modalTitle, { color: colors.foreground }]}>Tema</Text>
            {/* Original: opções renderizadas direto no View sem ScrollView interno e sem flexShrink/minWidth no Text */}
            <ScrollView bounces={false} showsVerticalScrollIndicator={false}>
              {[
                { id: 'system', label: 'Automático (Sistema)' },
                { id: 'light', label: 'Desativado (Claro)' },
                { id: 'dark', label: 'Ativado (Escuro)' }
              ].map(option => (
                <TouchableOpacity
                  key={option.id}
                  accessibilityRole="radio"
                  accessibilityLabel={`Tema ${option.label}`}
                  accessibilityState={{ selected: themeMode === option.id }}
                  style={[styles.modalOption, themeMode === option.id && { backgroundColor: colors.primary + '15' }]}
                  onPress={() => {
                    setThemeMode(option.id as any);
                    setThemeModalVisible(false);
                  }}
                >
                  {/* Original: <Text style={{ color: themeMode === option.id ? colors.primary : colors.foreground, fontSize: 16, fontWeight: themeMode === option.id ? '700' : '500' }}> */}
                  <Text style={{ flex: 1, flexShrink: 1, minWidth: 0, color: themeMode === option.id ? colors.primary : colors.foreground, fontSize: 16, fontWeight: themeMode === option.id ? '700' : '500' }}>
                    {option.label}
                  </Text>
                  {themeMode === option.id && <Ionicons name="checkmark-circle" size={20} color={colors.primary} style={{ flexShrink: 0 }} />}
                </TouchableOpacity>
              ))}
            </ScrollView>
            {/* Original: <TouchableOpacity ... style={styles.modalCloseBtn} ...> */}
            <TouchableOpacity accessibilityRole="button" accessibilityLabel="Fechar seleção de tema" style={[styles.modalCloseBtn, { borderTopColor: colors.border }]} onPress={() => setThemeModalVisible(false)}>
              <Text style={{ color: colors.primary, fontSize: 16, fontWeight: '600' }}>Fechar</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      <Modal visible={colorModalVisible} transparent animationType="fade" onRequestClose={() => setColorModalVisible(false)}>
        <View style={styles.modalOverlay}>
          <View style={[styles.modalContent, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <Text style={[styles.modalTitle, { color: colors.foreground }]}>Cor Principal</Text>
            {/* Original: <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 16, marginBottom: 24 }}> sem ScrollView */}
            <ScrollView bounces={false} showsVerticalScrollIndicator={false}>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 16, marginBottom: 24 }}>
                {PRIMARY_COLORS.map(color => (
                  <TouchableOpacity
                    key={color.value}
                    accessibilityRole="button"
                    accessibilityLabel={`Usar cor ${color.label}`}
                    accessibilityState={{ selected: primaryColor === color.value }}
                    style={[styles.colorCircle, { backgroundColor: color.value }, primaryColor === color.value && { borderWidth: 3, borderColor: colors.foreground }]}
                    onPress={() => {
                      setPrimaryColor(color.value);
                      setColorModalVisible(false);
                    }}
                  />
                ))}
              </View>
            </ScrollView>
            {/* Original: <TouchableOpacity ... style={styles.modalCloseBtn} ...> */}
            <TouchableOpacity accessibilityRole="button" accessibilityLabel="Fechar seleção de cor" style={[styles.modalCloseBtn, { borderTopColor: colors.border }]} onPress={() => setColorModalVisible(false)}>
              <Text style={{ color: colors.primary, fontSize: 16, fontWeight: '600' }}>Fechar</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      <TagManagementModal 
        visible={tagModalVisible} 
        onClose={() => setTagModalVisible(false)} 
      />
      <AdjustmentManagementModal
        visible={adjustmentModalVisible}
        onClose={() => setAdjustmentModalVisible(false)}
      />

    </ScrollView>
  )
}

const styles = StyleSheet.create({
  content: { padding: 16, paddingBottom: 32, gap: 8 },
  contentWide: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-start', columnGap: 16, rowGap: 8 },
  menuColNarrow: { gap: 8 },
  menuCol: { width: '49%', flexGrow: 1, gap: 8 },
  profileCard: { flexDirection: 'row', alignItems: 'center', gap: 14, borderRadius: 16, borderWidth: 1, padding: 16, marginBottom: 8 },
  avatar: { width: 52, height: 52, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: '#FFF', fontSize: 22, fontWeight: '700' },
  profileName: { fontSize: 18, fontWeight: '700' },
  profileSub: { fontSize: 13, marginTop: 2 },
  statsRow: { flexDirection: 'row', gap: 10, marginBottom: 8 },
  statCard: { flex: 1, alignItems: 'center', borderRadius: 12, borderWidth: 1, paddingVertical: 14, gap: 2 },
  statValue: { fontSize: 22, fontWeight: '700' },
  statLabel: { fontSize: 11 },
  sectionTitle: { fontSize: 11, fontWeight: '600', letterSpacing: 0.8, marginTop: 8, marginLeft: 4 },
  // Original: section: { borderRadius: 16, borderWidth: 1, overflow: 'hidden' },
  section: { borderRadius: 16, borderWidth: 1, overflow: 'hidden', minWidth: 0 },
  // Original: menuItem: { flexDirection: 'row', alignItems: 'center', padding: 14, gap: 12 },
  menuItem: { flexDirection: 'row', alignItems: 'center', minHeight: 48, paddingVertical: 13, paddingHorizontal: 12, gap: 10 },
  // Original: menuIcon: { width: 34, height: 34, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  menuIcon: { width: 34, height: 34, borderRadius: 10, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  // Original: menuLabel: { flex: 1, fontSize: 15, fontWeight: '400' },
  menuLabel: { flex: 1, flexShrink: 1, minWidth: 0, fontSize: 15, fontWeight: '400' },
  // Original: menuValue: { fontSize: 14 },
  menuValue: { flexShrink: 1, maxWidth: '42%', textAlign: 'right', fontSize: 14 },
  footer: { textAlign: 'center', fontSize: 12, marginTop: 8 },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', alignItems: 'center', padding: 24 },
  // Original: modalContent: { width: '100%', borderRadius: 20, borderWidth: 1, padding: 24 },
  modalContent: { width: '100%', maxWidth: 420, maxHeight: '85%', borderRadius: 20, borderWidth: 1, padding: 24 },
  modalTitle: { fontSize: 18, fontWeight: '700', marginBottom: 16, textAlign: 'center' },
  // Original: modalOption: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 14, paddingHorizontal: 16, borderRadius: 12, marginBottom: 8 },
  modalOption: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, minHeight: 48, paddingVertical: 14, paddingHorizontal: 16, borderRadius: 12, marginBottom: 8 },
  // Original: modalCloseBtn: { alignItems: 'center', paddingTop: 16, marginTop: 8, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: 'rgba(0,0,0,0.1)' },
  modalCloseBtn: { alignItems: 'center', justifyContent: 'center', minHeight: 48, paddingVertical: 12, marginTop: 8, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: 'rgba(0,0,0,0.1)' },
  colorCircle: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
})
