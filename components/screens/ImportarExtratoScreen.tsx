import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, ScrollView, StyleSheet, TouchableOpacity, TextInput, ActivityIndicator } from 'react-native';
import { useTheme } from '@/hooks/useTheme';
import { useStoreContext } from '@/context/StoreContext';
import { formatCurrency } from '@/lib/utils';
import { financialDate } from '@/lib/financialDate';
import { PossiblePurchaseDuplicateError } from '@/lib/duplicates';
import { buildDrafts, Draft, learnCategory, parseExtraction } from '@/lib/statementImport';
import { loadCategoryMemory, saveCategoryMemory } from '@/lib/statementSettings';

type Phase = 'idle' | 'reading' | 'review' | 'saving';
const ACCEPTED = ['image/png', 'image/jpeg', 'image/webp'];

function toBase64(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1] || '');
    reader.onerror = () => reject(new Error('Não foi possível ler a imagem.'));
    reader.readAsDataURL(file);
  });
}

export function ImportarExtratoScreen() {
  const { colors } = useTheme();
  const { accounts, tags, transactions, addTransaction, today } = useStoreContext();
  const [accountId, setAccountId] = useState(accounts[0]?.id || '');
  const [year, setYear] = useState(String(new Date().getFullYear()));
  const [phase, setPhase] = useState<Phase>('idle');
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [message, setMessage] = useState('');
  const [duplicates, setDuplicates] = useState<Set<string>>(new Set());
  const [override, setOverride] = useState<Set<string>>(new Set());
  const memory = useRef<Record<string, string>>({});
  const cancelled = useRef(false);
  const tagLabels = useMemo(() => tags.map(tag => tag.label), [tags]);
  const account = accounts.find(a => a.id === accountId);
  const card = account?.type === 'cartao_credito';

  useEffect(() => { cancelled.current = false; void loadCategoryMemory().then(m => { memory.current = m; }); return () => { cancelled.current = true; }; }, []);
  useEffect(() => { if (!accounts.some(a => a.id === accountId)) setAccountId(accounts[0]?.id || ''); }, [accounts, accountId]);

  const readImage = useCallback(async (file: Blob) => {
    if (!ACCEPTED.includes(file.type)) { setMessage('Use uma imagem PNG, JPEG ou WebP.'); return; }
    const numericYear = Number(year);
    if (!account) { setMessage('Cadastre uma conta antes de importar.'); return; }
    if (!Number.isInteger(numericYear) || numericYear < 2000 || numericYear > 2100) { setMessage('Informe um ano válido.'); return; }
    setPhase('reading'); setMessage('Lendo o print… costuma levar de 20 a 90 segundos.');
    try {
      const image = await toBase64(file);
      const start = await fetch('/api/extract', { method: 'POST', body: JSON.stringify({ image, mime: file.type, categories: tagLabels }) });
      const started = await start.json();
      if (!start.ok) throw new Error(started.error || 'Falha ao enviar o print.');
      for (;;) {
        await new Promise(r => setTimeout(r, 2000));
        if (cancelled.current) return;
        const job = await (await fetch(`/api/extract/${started.jobId}`)).json();
        if (job.status === 'error') throw new Error(job.error);
        if (job.status === 'done') {
          const rows = parseExtraction(job.result);
          const next = buildDrafts(rows, { accountId: account.id, year: numericYear, today, categoryMemory: memory.current, tags: tagLabels });
          setDrafts(next); setDuplicates(new Set()); setOverride(new Set());
          setPhase('review'); setMessage(rows.length ? '' : 'Nenhum lançamento encontrado no print.');
          return;
        }
      }
    } catch (e) { setPhase('idle'); setMessage(e instanceof Error ? e.message : 'Falha ao ler o print.'); }
  }, [account, year, tagLabels, today]);

  const pick = () => {
    const input = document.createElement('input');
    input.type = 'file'; input.accept = ACCEPTED.join(',');
    input.onchange = () => { const file = input.files?.[0]; if (file) void readImage(file); };
    input.click();
  };
  // Ctrl+V cola um print copiado da área de transferência.
  useEffect(() => {
    if (phase !== 'idle') return;
    const onPaste = (event: ClipboardEvent) => {
      const file = Array.from(event.clipboardData?.files || []).find(f => ACCEPTED.includes(f.type));
      if (file) { event.preventDefault(); void readImage(file); }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [phase, readImage]);

  const patch = (id: string, change: Partial<Draft>) => setDrafts(list => list.map(d => d.id === id ? { ...d, ...change } : d));
  const selected = drafts.filter(d => d.included && d.date);
  const income = selected.filter(d => d.type === 'receita').reduce((s, d) => s + d.amount, 0);
  const expense = selected.filter(d => d.type === 'despesa').reduce((s, d) => s + d.amount, 0);

  const save = async () => {
    setPhase('saving');
    const failed = new Set<string>(); const dup = new Set<string>(); const saved = new Set<string>();
    let learned = memory.current;
    const existing = new Set(transactions.map(t => t.notificationImportId).filter(Boolean));
    let already = 0;
    for (const d of selected) {
      try {
        if (existing.has(d.id)) already++;
        await addTransaction({
          description: d.description, amount: d.amount, type: d.type, date: financialDate(d.date as string).toISOString(),
          accountId, tag: d.category || undefined, recurrence: 'unica', paid: !card, totalInstallments: 1,
          paymentMethod: card ? 'credito' : 'debito', notificationImportId: d.id, notificationImportOverride: override.has(d.id),
        });
        saved.add(d.id);
        if (d.category) learned = learnCategory(learned, d.description, d.category);
      } catch (e) {
        if (e instanceof PossiblePurchaseDuplicateError) dup.add(d.id);
        else { failed.add(d.id); patch(d.id, { problem: e instanceof Error ? e.message : 'Falha ao salvar.' }); }
      }
    }
    memory.current = learned;
    try { await saveCategoryMemory(learned); } catch { /* lembrança é só conveniência */ }
    setDrafts(list => list.filter(d => !saved.has(d.id)));
    setDuplicates(dup);
    const pending = dup.size + failed.size;
    setMessage(`${saved.size - already} lançamento(s) importado(s).` + (already ? ` ${already} já estavam importados.` : '') + (dup.size ? ` ${dup.size} parecem duplicados: marque "Importar mesmo assim" nos que quiser e salve de novo.` : '') + (failed.size ? ` ${failed.size} falharam, veja os avisos.` : ''));
    setPhase(pending || drafts.length > saved.size ? 'review' : 'idle');
  };

  const text = { color: colors.foreground }, muted = { color: colors.mutedForeground };
  const surface = { backgroundColor: colors.card, borderColor: colors.border };
  const button = (label: string, onPress: () => void, primary = false, disabled = false) => (
    <TouchableOpacity accessibilityRole="button" accessibilityLabel={label} disabled={disabled} onPress={onPress}
      style={[styles.button, primary ? { backgroundColor: colors.primary } : surface, disabled && { opacity: 0.5 }]}>
      <Text style={{ color: primary ? '#FFF' : colors.foreground, fontWeight: '700' }}>{label}</Text>
    </TouchableOpacity>
  );

  return <ScrollView style={{ flex: 1, backgroundColor: colors.background }} contentContainerStyle={styles.content}>
    <Text style={[styles.title, text]}>Importar extrato</Text>
    <Text style={[styles.note, muted]}>As imagens são enviadas ao serviço Antigravity para leitura. Confira tudo antes de salvar: nada é gravado sem a sua revisão. Transferências entre suas contas, registre manualmente (desmarque-as aqui).</Text>

    {phase === 'idle' && <View style={[styles.card, surface]}>
      <Text style={[styles.label, text]}>Conta ou cartão do extrato</Text>
      <View style={styles.row}>{accounts.map(a => <TouchableOpacity key={a.id} accessibilityRole="button" accessibilityState={{ selected: a.id === accountId }} accessibilityLabel={`Conta ${a.name}`} onPress={() => setAccountId(a.id)}
        style={[styles.chip, surface, a.id === accountId && { borderColor: colors.primary, borderWidth: 2 }]}><Text style={text}>{a.name}</Text></TouchableOpacity>)}</View>
      <Text style={[styles.label, text]}>Ano das datas (prints de cartão não trazem o ano)</Text>
      <TextInput accessibilityLabel="Ano" value={year} onChangeText={setYear} keyboardType="numeric" maxLength={4} style={[styles.input, surface, text]} />
      <View style={styles.row}>{button('Escolher imagem', pick, true, !account)}<Text style={[styles.note, muted, { alignSelf: 'center' }]}>ou cole um print com Ctrl+V</Text></View>
    </View>}

    {phase === 'reading' && <View style={[styles.card, surface, { alignItems: 'center' }]}><ActivityIndicator color={colors.primary} /></View>}
    {!!message && <Text accessibilityRole="alert" style={[styles.note, text]}>{message}</Text>}

    {(phase === 'review' || phase === 'saving') && drafts.length > 0 && <View style={[styles.card, surface]}>
      <View style={styles.row}>
        {button('Desmarcar todas', () => setDrafts(l => l.map(d => ({ ...d, included: false }))), false, phase === 'saving')}
        {button('Marcar todas', () => setDrafts(l => l.map(d => ({ ...d, included: !!d.date && d.amount > 0 }))), false, phase === 'saving')}
        {button('Descartar', () => { setDrafts([]); setPhase('idle'); setMessage(''); }, false, phase === 'saving')}
      </View>
      {drafts.map(d => <View key={d.id} style={[styles.draft, { borderColor: colors.border }]}>
        <TouchableOpacity accessibilityRole="checkbox" accessibilityState={{ checked: d.included }} accessibilityLabel={`Incluir ${d.description}`} disabled={!d.date || d.amount <= 0}
          onPress={() => patch(d.id, { included: !d.included })} style={[styles.box, { borderColor: colors.primary }, d.included && { backgroundColor: colors.primary }]}>
          {d.included && <Text style={styles.tick}>✓</Text>}
        </TouchableOpacity>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text numberOfLines={1} style={[styles.label, text]}>{d.description}</Text>
          <Text style={[styles.note, muted]}>{d.date ? d.date.split('-').reverse().join('/') : 'sem data'} · {d.type === 'receita' ? 'Receita' : 'Despesa'}</Text>
          {!!d.problem && <Text style={[styles.note, { color: colors.destructive }]}>{d.problem}</Text>}
          {duplicates.has(d.id) && <TouchableOpacity accessibilityRole="checkbox" accessibilityState={{ checked: override.has(d.id) }} accessibilityLabel={`Importar mesmo assim ${d.description}`}
            onPress={() => setOverride(s => { const n = new Set(s); n.has(d.id) ? n.delete(d.id) : n.add(d.id); return n; })}>
            <Text style={{ color: colors.destructive }}>{override.has(d.id) ? '☑' : '☐'} Possível duplicata — Importar mesmo assim</Text></TouchableOpacity>}
        </View>
        <TextInput accessibilityLabel={`Categoria de ${d.description}`} value={d.category} onChangeText={category => patch(d.id, { category })} placeholder="Categoria" placeholderTextColor={colors.mutedForeground} style={[styles.input, styles.category, surface, text]} />
        <Text style={[styles.amount, { color: d.type === 'receita' ? colors.success : colors.foreground }]}>{d.type === 'receita' ? '+' : '−'}{formatCurrency(d.amount)}</Text>
      </View>)}
      <Text style={[styles.label, text]}>{selected.length} marcado(s) · receitas {formatCurrency(income)} · despesas {formatCurrency(expense)}</Text>
      {button(phase === 'saving' ? 'Salvando…' : `Importar ${selected.length} lançamento(s)`, () => void save(), true, phase === 'saving' || selected.length === 0)}
    </View>}
  </ScrollView>;
}

const styles = StyleSheet.create({
  content: { padding: 16, paddingBottom: 32, gap: 12 }, title: { fontSize: 22, fontWeight: '800' }, note: { fontSize: 13, lineHeight: 19 },
  card: { padding: 16, borderRadius: 16, borderWidth: StyleSheet.hairlineWidth, gap: 12 }, label: { fontSize: 14, fontWeight: '700' }, row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { paddingHorizontal: 14, paddingVertical: 10, borderRadius: 10, borderWidth: 1 }, input: { padding: 10, borderRadius: 10, borderWidth: 1, fontSize: 14 }, category: { width: 150 },
  button: { paddingHorizontal: 16, minHeight: 44, borderRadius: 12, borderWidth: StyleSheet.hairlineWidth, alignItems: 'center', justifyContent: 'center' },
  draft: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8, borderBottomWidth: StyleSheet.hairlineWidth },
  box: { width: 24, height: 24, borderRadius: 6, borderWidth: 2, alignItems: 'center', justifyContent: 'center' }, tick: { color: '#FFF', fontWeight: '800' }, amount: { width: 110, textAlign: 'right', fontWeight: '800' },
});
