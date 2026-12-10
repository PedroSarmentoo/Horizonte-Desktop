jest.mock('@react-native-async-storage/async-storage', () => ({ getItem: async () => null, setItem: async () => {} }));
import { addPayment, paidOf, pendingOf, Receivable, sanitizeReceivables, summarize } from '../lib/receivables';

const rec = (patch: Partial<Receivable> = {}): Receivable => ({ id: 'r1', person: 'Ana', description: 'Festa', amount: 100, date: '2026-11-14', payments: [], ...patch });

describe('valores a receber', () => {
  it('calcula pago e pendente em centavos, sem erro de ponto flutuante', () => {
    const r = rec({ amount: 0.3, payments: [{ id: 'p1', amount: 0.1, date: '2026-11-15' }, { id: 'p2', amount: 0.2, date: '2026-11-16' }] });
    expect(paidOf(r)).toBe(0.3);
    expect(pendingOf(r)).toBe(0);
  });
  it('recebimento parcial e total', () => {
    const parcial = addPayment(rec(), { id: 'p', amount: 40, date: '2026-12-01', transactionId: 't1' });
    expect(pendingOf(parcial)).toBe(60);
    expect(parcial.payments[0].transactionId).toBe('t1');
    expect(pendingOf(addPayment(parcial, { id: 'q', amount: 60, date: '2026-12-02' }))).toBe(0);
  });
  it('recusa valor zero, negativo, acima do saldo ou data inválida', () => {
    expect(() => addPayment(rec(), { id: 'p', amount: 0, date: '2026-12-01' })).toThrow(/maior que zero/);
    expect(() => addPayment(rec(), { id: 'p', amount: -5, date: '2026-12-01' })).toThrow(/maior que zero/);
    expect(() => addPayment(rec(), { id: 'p', amount: 100.01, date: '2026-12-01' })).toThrow(/saldo pendente/);
    expect(() => addPayment(rec(), { id: 'p', amount: 10, date: '01/12/2026' })).toThrow(/Data/);
    expect(() => addPayment(rec(), { id: 'p', amount: NaN, date: '2026-12-01' })).toThrow();
  });
  it('resume por pessoa (sem diferenciar caixa), ordenando por pendente', () => {
    const s = summarize([rec({ id: 'a', person: 'Ana', amount: 50 }), rec({ id: 'b', person: 'ana', amount: 30, payments: [{ id: 'p', amount: 30, date: '2026-12-01' }] }),
      rec({ id: 'c', person: 'Beto', amount: 200 })]);
    expect(s.people.map(p => [p.person, p.items, p.original, p.paid, p.pending])).toEqual([['Beto', 1, 200, 0, 200], ['Ana', 2, 80, 30, 50]]);
    expect(s).toMatchObject({ original: 280, paid: 30, pending: 250 });
  });
  it('pagamento acima do valor (dado corrompido) não gera pendente negativo', () => {
    const s = summarize([rec({ amount: 10, payments: [{ id: 'p', amount: 25, date: '2026-12-01' }] })]);
    expect(pendingOf(rec({ amount: 10, payments: [{ id: 'p', amount: 25, date: '2026-12-01' }] }))).toBe(0);
    expect(s.pending).toBe(0);
  });
  it('sanitizeReceivables descarta lixo e limita tamanhos', () => {
    const out = sanitizeReceivables([rec(), null, 3, { id: 'x' }, rec({ id: 'y', person: '  ' }), rec({ id: 'z', amount: -1 }),
      rec({ id: 'w', person: 'P'.repeat(200), description: '', date: 'ontem', payments: [{ id: 'p', amount: 5, date: '2026-12-01' }, { id: 'q', amount: -1, date: '2026-12-01' }, { id: 'r', amount: 5, date: 'x' }] as any })]);
    expect(out.map(r => r.id)).toEqual(['r1', 'w']);
    expect(out[1].person).toHaveLength(60);
    expect(out[1].description).toBe('Sem descrição');
    expect(out[1].payments).toHaveLength(1);
    expect(sanitizeReceivables('x')).toEqual([]);
  });
});
