import AsyncStorage from '@react-native-async-storage/async-storage';

export const RECEIVABLES_KEY = '@horizonte:receivables';

export interface ReceivablePayment { id: string; amount: number; date: string; transactionId?: string }
/** Dinheiro que outra pessoa deve ao usuário (rateios, compras divididas). */
export interface Receivable {
  id: string; person: string; description: string; origin?: string; amount: number; date: string; notes?: string; payments: ReceivablePayment[];
}
export interface PersonSummary { person: string; items: number; original: number; paid: number; pending: number }
export interface ReceivablesSummary { people: PersonSummary[]; original: number; paid: number; pending: number }

const cents = (v: number) => Math.round(v * 100);
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const text = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');
const money = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.round(v * 100) / 100 : 0);

export const paidOf = (r: Receivable) => r.payments.reduce((s, p) => s + cents(p.amount), 0) / 100;
export const pendingOf = (r: Receivable) => Math.max(0, cents(r.amount) - cents(paidOf(r))) / 100;

/** Limpa o que vem do armazenamento: descarta registros malformados e limita tamanhos. */
export function sanitizeReceivables(value: unknown): Receivable[] {
  if (!Array.isArray(value)) return [];
  const out: Receivable[] = [];
  for (const raw of value.slice(0, 2000)) {
    const r = raw as Partial<Receivable> | null;
    if (!r || typeof r !== 'object' || typeof r.id !== 'string' || !r.id) continue;
    const person = text(r.person, 60), amount = money(r.amount);
    if (!person || !amount) continue;
    const payments: ReceivablePayment[] = [];
    for (const p of Array.isArray(r.payments) ? r.payments.slice(0, 200) : []) {
      if (p && typeof p.id === 'string' && money(p.amount) && typeof p.date === 'string' && DAY.test(p.date))
        payments.push({ id: p.id, amount: money(p.amount), date: p.date, ...(typeof p.transactionId === 'string' && p.transactionId ? { transactionId: p.transactionId } : {}) });
    }
    out.push({
      id: r.id, person, description: text(r.description, 80) || 'Sem descrição', amount,
      date: typeof r.date === 'string' && DAY.test(r.date) ? r.date : '1970-01-01', payments,
      ...(text(r.origin, 40) ? { origin: text(r.origin, 40) } : {}), ...(text(r.notes, 200) ? { notes: text(r.notes, 200) } : {}),
    });
  }
  return out;
}

export function summarize(list: Receivable[]): ReceivablesSummary {
  const map = new Map<string, { person: string; items: number; original: number; paid: number }>();
  for (const r of list) {
    const key = r.person.toLocaleLowerCase('pt-BR');
    const s = map.get(key) || { person: r.person, items: 0, original: 0, paid: 0 };
    s.items += 1; s.original += cents(r.amount); s.paid += Math.min(cents(r.amount), cents(paidOf(r)));
    map.set(key, s);
  }
  const people = [...map.values()].map(s => ({ person: s.person, items: s.items, original: s.original / 100, paid: s.paid / 100, pending: (s.original - s.paid) / 100 }))
    .sort((a, b) => b.pending - a.pending || a.person.localeCompare(b.person, 'pt-BR'));
  const sum = (f: (p: PersonSummary) => number) => Math.round(people.reduce((t, p) => t + cents(f(p)), 0)) / 100;
  return { people, original: sum(p => p.original), paid: sum(p => p.paid), pending: sum(p => p.pending) };
}

/** Registra um recebimento parcial ou total. Lança erro se o valor for inválido ou maior que o saldo. */
export function addPayment(r: Receivable, payment: ReceivablePayment): Receivable {
  const value = cents(payment.amount);
  if (!Number.isSafeInteger(value) || value <= 0) throw new Error('Informe um valor maior que zero.');
  if (value > cents(pendingOf(r))) throw new Error('O valor não pode superar o saldo pendente.');
  if (!DAY.test(payment.date)) throw new Error('Data inválida.');
  return { ...r, payments: [...r.payments, { ...payment, amount: value / 100 }] };
}

export async function loadReceivables(): Promise<Receivable[]> {
  let raw: string | null = null;
  try {
    raw = await AsyncStorage.getItem(RECEIVABLES_KEY);
    return raw ? sanitizeReceivables(JSON.parse(raw)) : [];
  } catch {
    // Ilegível: guarda o texto original antes de o próximo salvamento sobrescrevê-lo com a lista vazia.
    if (raw) await AsyncStorage.setItem(`@horizonte:corrupt:receivables:${Date.now()}`, raw).catch(() => undefined);
    return [];
  }
}
export const saveReceivables = (list: Receivable[]) => AsyncStorage.setItem(RECEIVABLES_KEY, JSON.stringify(list));
