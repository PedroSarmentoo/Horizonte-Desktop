import React, { useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, ScrollView, StyleSheet, TouchableOpacity, TextInput, Platform, Alert, useWindowDimensions } from 'react-native';
import { ReceberBento } from './ReceberBento';
import { useTheme } from '@/hooks/useTheme';
import { useStoreContext } from '@/context/StoreContext';
import { formatCurrency } from '@/lib/utils';
import { financialDate } from '@/lib/financialDate';
import { addPayment, loadReceivables, paidOf, pendingOf, Receivable, saveReceivables, summarize } from '@/lib/receivables';

const parseMoney = (s: string) => Number(s.trim().replace(/\./g, '').replace(',', '.'));
const NONE = '';

export function ReceberScreen() {
  const { colors } = useTheme();
  const { width: winWidth, fontScale } = useWindowDimensions();
  const isCompact = winWidth / fontScale < 700;
  const wide = true; // Bento escuro também no celular
  const { accounts, tags, addTransaction, today } = useStoreContext();
  const [list, setList] = useState<Receivable[]>([]);
  const listRef = useRef<Receivable[]>([]);
  const touched = useRef(false);
  const [message, setMessage] = useState('');
  const [showPaid, setShowPaid] = useState(false);
  const [form, setForm] = useState({ person: '', description: '', amount: '', origin: '' });
  const [receiving, setReceiving] = useState<{ id: string; amount: string; accountId: string } | null>(null);
  const busy = useRef(false);
  const banks = useMemo(() => accounts.filter(a => a.type !== 'cartao_credito'), [accounts]);
  const summary = useMemo(() => summarize(list), [list]);

  useEffect(() => {
    let alive = true;
    void loadReceivables().then(v => { if (alive && !touched.current) { listRef.current = v; setList(v); } });
    return () => { alive = false; };
  }, []);

  const persist = async (next: Receivable[]) => {
    touched.current = true; listRef.current = next; setList(next);
    try { await saveReceivables(next); return true; } catch { setMessage('Não foi possível salvar. Tente de novo.'); return false; }
  };

  const add = async () => {
    const amount = parseMoney(form.amount);
    if (!form.person.trim() || !form.description.trim()) { setMessage('Informe a pessoa e a descrição.'); return; }
    if (!Number.isFinite(amount) || amount <= 0) { setMessage('Informe um valor maior que zero.'); return; }
    const item: Receivable = { id: `rec-${Date.now().toString(36)}-${listRef.current.length}`, person: form.person.trim(), description: form.description.trim(), amount: Math.round(amount * 100) / 100, date: today, payments: [], ...(form.origin.trim() ? { origin: form.origin.trim() } : {}) };
    if (await persist([...listRef.current, item])) { setMessage(`Cobrança de ${item.person} adicionada.`); setForm({ person: form.person, description: '', amount: '', origin: '' }); }
  };

  const confirm = async () => {
    if (!receiving || busy.current) return;
    const current = listRef.current.find(r => r.id === receiving.id);
    if (!current) return;
    const amount = Math.round(parseMoney(receiving.amount) * 100) / 100;
    if (!Number.isFinite(amount) || amount <= 0) { setMessage('Informe um valor maior que zero.'); return; }
    if (Math.round(amount * 100) > Math.round(pendingOf(current) * 100)) { setMessage('O valor não pode superar o saldo pendente.'); return; }
    busy.current = true;
    try {
      const date = today;
      let transactionId: string | undefined;
      if (receiving.accountId !== NONE) {
        const created = await addTransaction({
          description: `Recebido de ${current.person}: ${current.description}`, amount, type: 'receita', date: financialDate(date).toISOString(),
          accountId: receiving.accountId, tag: tags.find(t => t.label === 'Outros')?.label, recurrence: 'unica', paid: true, totalInstallments: 1, paymentMethod: 'debito',
        });
        transactionId = created?.id;
      }
      const updated = addPayment(current, { id: `pay-${Date.now().toString(36)}`, amount, date, ...(transactionId ? { transactionId } : {}) });
      const ok = await persist(listRef.current.map(r => (r.id === current.id ? updated : r)));
      setReceiving(null);
      if (ok) setMessage(`${formatCurrency(amount)} recebido de ${current.person}${transactionId ? ' e lançado como receita' : ''}.`);
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'Falha ao registrar o recebimento.');
    } finally { busy.current = false; }
  };

  const doRemove = (r: Receivable) => void persist(listRef.current.filter(x => x.id !== r.id)).then(ok => { if (ok) setMessage(`Cobrança "${r.description}" removida.`); });
  const remove = (r: Receivable) => {
    if (!r.payments.length) { doRemove(r); return; }
    const warn = 'Esta cobrança já tem recebimentos. Remover apaga só o registro da cobrança; as receitas já lançadas continuam nos lançamentos. Remover mesmo assim?';
    if (Platform.OS === 'web') { if (window.confirm(warn)) doRemove(r); return; }
    Alert.alert('Remover cobrança', warn, [{ text: 'Cancelar', style: 'cancel' }, { text: 'Remover', style: 'destructive', onPress: () => doRemove(r) }]);
  };

  const text = { color: colors.foreground }, muted = { color: colors.mutedForeground };
  const surface = { backgroundColor: colors.card, borderColor: colors.border };
  const button = (label: string, onPress: () => void, primary = false, shown = label) => (
    <TouchableOpacity accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={[styles.button, primary ? { backgroundColor: colors.primary } : surface]}>
      <Text style={{ color: primary ? '#FFF' : colors.foreground, fontWeight: '700' }}>{shown}</Text>
    </TouchableOpacity>
  );
  const input = (label: string, value: string, onChange: (v: string) => void, width: number, placeholder = label) => (
    <TextInput accessibilityLabel={label} placeholder={placeholder} placeholderTextColor={colors.mutedForeground} value={value} onChangeText={onChange} style={[styles.input, { width }, surface, text]} />
  );
  const visible = list.filter(r => showPaid || pendingOf(r) > 0);

  // Original:
  // if (wide) return (
  //   <ScrollView contentContainerStyle={styles.content}>
  //     <ReceberBento list={list} summary={summary} banks={banks} receiving={receiving} message={message} form={form} setForm={setForm} setReceiving={setReceiving}
  //       onAdd={() => void add()} onConfirm={() => void confirm()} onRemove={remove} none={NONE} />
  //   </ScrollView>
  // );
  if (wide) return (
    <ScrollView contentContainerStyle={[styles.content, isCompact && styles.contentCompact]} keyboardShouldPersistTaps="handled">
      <ReceberBento list={list} summary={summary} banks={banks} receiving={receiving} message={message} form={form} setForm={setForm} setReceiving={setReceiving}
        onAdd={() => void add()} onConfirm={() => void confirm()} onRemove={remove} none={NONE} />
    </ScrollView>
  );

  return (
    <ScrollView contentContainerStyle={styles.content}>
      <Text style={[styles.title, text]}>A receber</Text>
      <Text style={[styles.note, muted]}>Dinheiro que outras pessoas devem a você (rateios, compras divididas). Ao registrar um recebimento, você pode lançá-lo como receita na conta escolhida.</Text>

      <View style={styles.kpis}>
        {([['Pendente', summary.pending], ['Cobrado', summary.original], ['Recebido', summary.paid]] as const).map(([label, value]) => (
          <View key={label} style={[styles.card, surface, styles.kpi]}>
            <Text style={[styles.note, muted]}>{label}</Text>
            <Text accessibilityLabel={`${label}: ${formatCurrency(value)}`} style={[styles.kpiValue, label === 'Pendente' ? { color: colors.primary } : text]}>{formatCurrency(value)}</Text>
          </View>
        ))}
      </View>

      {!!message && <Text accessibilityRole="alert" style={[styles.note, text]}>{message}</Text>}

      <View style={[styles.card, surface]}>
        <Text style={[styles.label, text]}>Nova cobrança</Text>
        <View style={styles.row}>
          {input('Pessoa', form.person, person => setForm(f => ({ ...f, person })), 160)}
          {input('Descrição', form.description, description => setForm(f => ({ ...f, description })), 240)}
          {input('Origem (opcional)', form.origin, origin => setForm(f => ({ ...f, origin })), 170)}
          {input('Valor', form.amount, amount => setForm(f => ({ ...f, amount })), 110)}
          {button('Adicionar cobrança', () => void add(), true)}
        </View>
      </View>

      {summary.people.length > 0 && <View style={[styles.card, surface]}>
        <Text style={[styles.label, text]}>Por pessoa</Text>
        {summary.people.map(p => (
          <View key={p.person} style={styles.line} accessible accessibilityLabel={`${p.person}: ${p.items} ${p.items === 1 ? 'item' : 'itens'}, pendente ${formatCurrency(p.pending)}`}>
            <Text style={[styles.label, text, { flex: 1 }]}>{p.person}</Text>
            <Text style={[styles.note, muted]}>{p.items} {p.items === 1 ? 'item' : 'itens'} · cobrado {formatCurrency(p.original)} · recebido {formatCurrency(p.paid)}</Text>
            <Text style={[styles.label, { color: p.pending > 0 ? colors.primary : colors.mutedForeground, minWidth: 100, textAlign: 'right' }]}>{p.pending > 0 ? formatCurrency(p.pending) : 'Quitado'}</Text>
          </View>
        ))}
      </View>}

      <View style={[styles.card, surface]}>
        <View style={styles.line}>
          <Text style={[styles.label, text, { flex: 1 }]}>Cobranças</Text>
          {button(showPaid ? 'Ocultar quitadas' : 'Mostrar quitadas', () => setShowPaid(v => !v))}
        </View>
        {visible.length === 0 && <Text style={[styles.note, muted]}>{list.length ? 'Nenhuma cobrança pendente.' : 'Nenhuma cobrança cadastrada.'}</Text>}
        {visible.map(r => {
          const pending = pendingOf(r), open = receiving?.id === r.id;
          return (
            <View key={r.id} style={[styles.item, { borderColor: colors.border }]}>
              <View style={styles.line}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text numberOfLines={1} style={[styles.label, text]}>{r.person} · {r.description}</Text>
                  <Text style={[styles.note, muted]}>{r.origin ? `${r.origin} · ` : ''}cobrado {formatCurrency(r.amount)} · recebido {formatCurrency(paidOf(r))}{r.notes ? ` · ${r.notes}` : ''}</Text>
                </View>
                <Text style={[styles.label, { color: pending > 0 ? colors.primary : colors.mutedForeground }]}>{pending > 0 ? formatCurrency(pending) : 'Quitado'}</Text>
                {pending > 0 && !open && button(`Receber de ${r.person}: ${r.description}`, () => setReceiving({ id: r.id, amount: pending.toFixed(2).replace('.', ','), accountId: banks[0]?.id || NONE }), false, 'Receber')}
                {!open && <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Remover cobrança ${r.description} de ${r.person}`} onPress={() => remove(r)} style={[styles.button, { borderColor: colors.destructive }]}><Text style={{ color: colors.destructive, fontWeight: '700' }}>Remover</Text></TouchableOpacity>}
              </View>
              {open && receiving && <View style={styles.row}>
                {input('Valor recebido', receiving.amount, amount => setReceiving({ ...receiving, amount }), 120)}
                {banks.map(a => (
                  <TouchableOpacity key={a.id} accessibilityRole="button" accessibilityLabel={`Conta ${a.name}`} accessibilityState={{ selected: receiving.accountId === a.id }}
                    onPress={() => setReceiving({ ...receiving, accountId: a.id })} style={[styles.chip, receiving.accountId === a.id ? { borderColor: colors.primary, backgroundColor: colors.card } : { borderColor: colors.border }]}>
                    <Text style={text}>{a.name}</Text>
                  </TouchableOpacity>
                ))}
                <TouchableOpacity accessibilityRole="button" accessibilityLabel="Só abater, sem lançar" accessibilityState={{ selected: receiving.accountId === NONE }}
                  onPress={() => setReceiving({ ...receiving, accountId: NONE })} style={[styles.chip, receiving.accountId === NONE ? { borderColor: colors.primary, backgroundColor: colors.card } : { borderColor: colors.border }]}>
                  <Text style={text}>Só abater (sem lançar)</Text>
                </TouchableOpacity>
                {button('Confirmar recebimento', () => void confirm(), true)}
                {button('Cancelar', () => setReceiving(null))}
              </View>}
            </View>
          );
        })}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  // Original: content: { padding: 16, paddingBottom: 32, gap: 12 }, title: { fontSize: 28, fontWeight: '800' }, note: { fontSize: 13, lineHeight: 19 },
  content: { padding: 16, paddingBottom: 32, gap: 12 }, contentCompact: { paddingBottom: 96 }, title: { fontSize: 28, fontWeight: '800' }, note: { fontSize: 13, lineHeight: 19 },
  card: { padding: 16, borderRadius: 16, borderWidth: StyleSheet.hairlineWidth, gap: 12 }, label: { fontSize: 14, fontWeight: '700' }, row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' },
  line: { flexDirection: 'row', alignItems: 'center', gap: 12, flexWrap: 'wrap' }, item: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 12, gap: 10 },
  chip: { paddingHorizontal: 14, paddingVertical: 10, borderRadius: 10, borderWidth: 1 }, input: { padding: 10, borderRadius: 10, borderWidth: 1, fontSize: 14 },
  button: { paddingHorizontal: 14, paddingVertical: 10, borderRadius: 10, borderWidth: StyleSheet.hairlineWidth }, kpis: { flexDirection: 'row', gap: 12, flexWrap: 'wrap' }, kpi: { flex: 1, minWidth: 180 }, kpiValue: { fontSize: 24, fontWeight: '800' },
});
