// Converte os dados exportados da planilha "Controle Financeiro" para o formato do Horizonte Desktop.
// Uso (com o servidor PARADO):
//   node scripts/importar-planilha.mjs            -> simulação: só mostra o resumo e as conferências
//   node scripts/importar-planilha.mjs --aplicar  -> grava em data/horizonte.json (faz backup antes)
//   node scripts/importar-planilha.mjs --a-receber [--aplicar] -> só as cobranças de "Valores a Receber"
// Entradas (ficam em data/, fora do git): planilha-lancamentos.txt e planilha-config.json.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const dataDir = path.join(root, 'data');
const aplicar = process.argv.includes('--aplicar');
const config = JSON.parse(fs.readFileSync(path.join(dataDir, 'planilha-config.json'), 'utf8'));
const linhas = fs.readFileSync(path.join(dataDir, 'planilha-lancamentos.txt'), 'utf8').split(/\r?\n/).filter(Boolean);

const avisos = [];

// Só as cobranças da aba "Valores a Receber" (não mexe em contas nem lançamentos).
if (process.argv.includes('--a-receber')) {
  const arquivo = path.join(dataDir, 'horizonte.json');
  const atual = fs.existsSync(arquivo) ? JSON.parse(fs.readFileSync(arquivo, 'utf8')) : {};
  const existentes = atual['@horizonte:receivables'] ? JSON.parse(atual['@horizonte:receivables']) : [];
  const lista = (config.aReceber || []).map((r, i) => ({ id: `plan-rec-${i + 1}`, person: r.pessoa, description: r.descricao, origin: r.origem, amount: r.valor, date: r.data, ...(r.obs ? { notes: r.obs } : {}), payments: [] }));
  const total = lista.reduce((s, r) => s + Math.round(r.amount * 100), 0) / 100;
  console.log(`${lista.length} cobranças, total R$ ${total.toFixed(2)} (planilha: 330,60).`);
  if (!aplicar) { console.log('Simulação. Rode com --aplicar para gravar.'); process.exit(0); }
  if (existentes.length) { console.error(`Recusado: já existem ${existentes.length} cobrança(s).`); process.exit(1); }
  fs.mkdirSync(path.join(dataDir, 'backups'), { recursive: true });
  fs.copyFileSync(arquivo, path.join(dataDir, 'backups', `pre-a-receber-${Date.now()}.json`));
  const tmp = `${arquivo}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify({ ...atual, '@horizonte:receivables': JSON.stringify(lista) })); fs.renameSync(tmp, arquivo);
  console.log('Gravado em data/horizonte.json.');
  process.exit(0);
}
const slug = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const cents = v => Math.round(v * 100);
const brl = s => { const n = Number(s.replace(/[^\d,]/g, '').replace(',', '.')); if (!Number.isFinite(n)) throw new Error(`Valor inválido: ${s}`); return n; };
const pad = n => String(n).padStart(2, '0');
const isoNoon = (y, m, d) => new Date(y, m - 1, d, 12, 0, 0).toISOString();
const monthKey = (y, m) => `${y}-${pad(m)}`;
const shiftMonth = (key, k) => { const [y, m] = key.split('-').map(Number); const d = new Date(y, m - 1 + k, 1); return monthKey(d.getFullYear(), d.getMonth() + 1); };
const lastDay = (y, m) => new Date(y, m, 0).getDate();
const MESES = { 'jan.': 1, 'fev.': 2, 'mar.': 3, 'abr.': 4, 'mai.': 5, 'jun.': 6, 'jul.': 7, 'ago.': 8, 'set.': 9, 'out.': 10, 'nov.': 11, 'dez.': 12 };

// ---- Contas e cartões ----
const accounts = [];
const byName = new Map();
const palette = ['#FF7A00', '#22C55E', '#EA580C', '#2563EB', '#8A05BE', '#14B8A6'];
config.contas.forEach((c, i) => {
  const acc = { id: `plan-acc-${slug(c.nome)}`, name: c.nome, balance: 0, type: c.tipo, color: palette[i % palette.length], icon: c.tipo === 'poupanca' ? 'leaf' : 'wallet' };
  accounts.push(acc); byName.set(c.nome, acc);
});
for (const c of config.cartoes) {
  const acc = { id: `plan-acc-${slug(c.nome)}`, name: c.nome, balance: 0, type: 'cartao_credito', creditLimit: c.limite, closingDay: c.fecha, dueDay: c.vence, color: c.nome.includes('Nubank') ? '#8A05BE' : '#FF7A00', icon: 'card' };
  accounts.push(acc); byName.set(c.nome, acc);
}
const acct = name => { const a = byName.get(name === 'BB' ? 'Banco do Brasil' : name); if (!a) throw new Error(`Conta desconhecida: ${name}`); return a; };
const cardOf = text => config.cartoes.map(c => byName.get(c.nome)).find(c => text.includes(c.name.replace('Crédito ', '')));

// ---- Lançamentos do mês ----
const txs = [];
const base = (id, desc, valor, type, date, accountId, extra = {}) => ({ id, description: desc, amount: valor, type, date, accountId, recurrence: 'unica', paid: true, ...extra });
const groupFor = (name, total) => `plan-grp-${slug(name)}-${total}`;
const payments = []; // faturas pagas na planilha
let seq = 0;
for (const linha of linhas) {
  const [data, mesAno, tipo, desc, cat, conta, valorTxt] = linha.split('|');
  const [d, m, y] = data.split('/').map(Number);
  const [mesTxt, anoTxt] = mesAno.split('/');
  const competencia = monthKey(Number(anoTxt), MESES[mesTxt]);
  const valor = brl(valorTxt);
  const id = `plan-${pad(++seq)}`;
  const date = isoNoon(y, m, d);
  const a = acct(conta);
  const isCard = a.type === 'cartao_credito';
  if (tipo === 'Pagamento Fatura') {
    const card = cardOf(desc);
    if (!card) throw new Error(`Cartão não identificado: ${desc}`);
    // Competência da planilha = mês de fechamento; no app a fatura leva o mês do vencimento (+1).
    const mes = /\(Out\)/.test(desc) ? '2026-11' : shiftMonth(competencia, 0);
    const pid = `payment:plan:${slug(card.name)}:${mes}`;
    payments.push({ pid, card, mes, valor, day: `${y}-${pad(m)}-${pad(d)}` });
    txs.push(base(`${pid}:bank`, `Pagamento Fatura - ${card.name}`, valor, 'despesa', date, a.id, { cardPaymentId: pid, paidCardId: card.id, invoiceMonth: mes, paymentMethod: 'debito' }));
    continue;
  }
  if (tipo === 'Transferência') {
    const mt = desc.match(/(.+?)\s*(?:→|->)\s*([^\s]+(?:\s[^\s]+)?)/);
    const norm = s => s.replace(/Fatura/i, '').trim();
    const dest = mt && [...byName.keys()].find(n => norm(mt[2]).startsWith(n === 'Banco do Brasil' ? 'BB' : n)) || (mt && norm(mt[2]).startsWith('Itaú') && 'Itaú') || (mt && norm(mt[2]).startsWith('Inter') && 'Inter');
    if (!dest) throw new Error(`Destino da transferência não identificado: ${desc}`);
    txs.push(base(id, desc, valor, 'transferencia', date, a.id, { targetAccountId: acct(dest).id, paymentMethod: 'debito' }));
    continue;
  }
  const type = tipo === 'Receita' ? 'receita' : 'despesa';
  const extra = { tag: cat, paymentMethod: isCard ? 'credito' : 'debito' };
  const inst = desc.match(/^(.*) \((\d+)\/(\d+)\)$/);
  if (inst) Object.assign(extra, { installmentNumber: Number(inst[2]), totalInstallments: Number(inst[3]), groupId: groupFor(inst[1], inst[3]), groupIndex: Number(inst[2]) - 1 });
  if (isCard) extra.invoiceMonth = shiftMonth(competencia, 1);
  txs.push(base(id, desc, valor, type, date, a.id, extra));
}
const total = linhas.length;

// ---- Liquidação das faturas pagas ----
for (const p of payments) {
  const rows = txs.filter(t => t.accountId === p.card.id && t.invoiceMonth === p.mes);
  const soma = rows.reduce((s, t) => s + cents(t.amount), 0);
  const pago = cents(p.valor);
  if (rows.length === 0) avisos.push(`Fatura ${p.card.name} ${p.mes}: sem lançamentos de cartão na planilha (pagamento R$ ${p.valor.toFixed(2)} registrado só na conta).`);
  else if (soma !== pago) avisos.push(`Fatura ${p.card.name} ${p.mes}: soma dos itens R$ ${(soma / 100).toFixed(2)} ≠ pagamento R$ ${p.valor.toFixed(2)}.`);
  for (const t of rows) Object.assign(t, { settledByPaymentId: p.pid, settledAt: p.day });
}

// ---- Parcelas futuras (cartão) ----
const ultimoMesPlanilha = '2026-11';
for (const p of config.parcelas) {
  const card = acct(p.cartao);
  const gid = groupFor(p.nome, p.total);
  if (!txs.some(t => t.groupId === gid && t.accountId === card.id)) avisos.push(`Parcelada "${p.nome}": sem linha de ${ultimoMesPlanilha} nos lançamentos.`);
  for (let n = p.atual + 1; n <= p.total; n++) {
    const mes = shiftMonth(ultimoMesPlanilha, n - p.atual); // mês de competência da planilha
    const [y, m] = mes.split('-').map(Number);
    txs.push(base(`plan-parc-${slug(p.nome)}-${n}`, `${p.nome} (${n}/${p.total})`, p.valor, 'despesa', isoNoon(y, m, 1), card.id, {
      paid: false, tag: p.tag, paymentMethod: 'credito', invoiceMonth: shiftMonth(mes, 1), installmentNumber: n, totalInstallments: p.total, groupId: gid, groupIndex: n - 1, ...(p.obs ? { notes: p.obs } : {}),
    }));
  }
}
for (const p of config.parcelasPix) {
  const conta = acct(p.conta);
  for (let n = 1; n <= p.total; n++) {
    const mes = shiftMonth(p.primeiroMes, n - 1); const [y, m] = mes.split('-').map(Number);
    txs.push(base(`plan-pix-${slug(p.nome)}-${n}`, `${p.nome} (${n}/${p.total})`, n === p.total ? p.ultima : p.valor, 'despesa', isoNoon(y, m, Math.min(p.dia, lastDay(y, m))), conta.id, {
      paid: false, tag: p.tag, paymentMethod: 'debito', installmentNumber: n, totalInstallments: p.total, groupId: groupFor(p.nome, p.total), groupIndex: n - 1, notes: `Pix parcelado; conta de origem assumida: ${conta.name}.`,
    }));
  }
}

// ---- Fixos mensais e VA (a partir do dia seguinte à posição da planilha) ----
const corte = config.posicaoEm; // yyyy-mm-dd
const primeiroMes = shiftMonth(corte.slice(0, 7), 0);
const dayStr = (y, m, d) => `${y}-${pad(m)}-${pad(d)}`;
for (const f of config.fixos) {
  const a = acct(f.conta); const isCard = a.type === 'cartao_credito'; const gid = `plan-fixo-${slug(f.nome)}`;
  const rows = [];
  for (let k = 0; k < config.horizonteMeses; k++) {
    const mes = shiftMonth(primeiroMes, k); const [y, m] = mes.split('-').map(Number);
    const d = Math.min(f.dia, lastDay(y, m));
    if (dayStr(y, m, d) <= corte || (f.pularMeses || []).includes(mes)) continue;
    rows.push({ y, m, d, mes });
  }
  rows.forEach((r, i) => {
    const competencia = r.d > (isCard ? a.closingDay : 99) ? shiftMonth(r.mes, 1) : r.mes;
    txs.push(base(`${gid}-${r.mes}`, f.nome, f.valor, f.tipo, isoNoon(r.y, r.m, r.d), a.id, {
      paid: false, tag: f.tag, paymentMethod: isCard ? 'credito' : 'debito', ...(isCard ? { invoiceMonth: shiftMonth(competencia, 1) } : {}),
      isRecurring: true, recurrence: 'mensal', recurrenceInterval: 'mensal', recurrenceStartDate: isoNoon(rows[0].y, rows[0].m, rows[0].d), recurrenceEndDate: isoNoon(rows.at(-1).y, rows.at(-1).m, rows.at(-1).d), groupId: gid, groupIndex: i,
    }));
  });
}
{
  const va = config.va; const a = acct(va.conta);
  for (let k = 0; k < config.horizonteMeses; k++) {
    const mes = shiftMonth(primeiroMes, k); const [y, m] = mes.split('-').map(Number);
    if (dayStr(y, m, va.dia) <= corte) continue;
    txs.push(base(`plan-va-${mes}`, 'Vale Alimentação (Benefício)', va.mesesTrimestrais.includes(m) ? va.trimestral : va.mensal, 'receita', isoNoon(y, m, va.dia), a.id, { paid: false, tag: 'Salario', paymentMethod: 'debito' }));
  }
}

// ---- Saldo inicial: faz o saldo de hoje bater com o da planilha ----
const hoje = new Date(); const hojeKey = dayStr(hoje.getFullYear(), hoje.getMonth() + 1, hoje.getDate());
const dayOf = t => dayStr(...[new Date(t.date).getFullYear(), new Date(t.date).getMonth() + 1, new Date(t.date).getDate()]);
const resumoSaldos = [];
for (const c of config.contas) {
  const a = acct(c.nome); let efeito = 0;
  for (const t of txs) {
    if (!t.paid || dayOf(t) > hojeKey) continue;
    if (t.accountId === a.id) efeito += t.type === 'receita' ? cents(t.amount) : -cents(t.amount);
    if (t.type === 'transferencia' && t.targetAccountId === a.id) efeito += cents(t.amount);
  }
  const abertura = cents(c.saldo) - efeito;
  resumoSaldos.push(`${c.nome}: saldo ${c.saldo.toFixed(2)} | movimentos ${(efeito / 100).toFixed(2)} | saldo inicial ${(abertura / 100).toFixed(2)}`);
  if (abertura < 0) avisos.push(`${c.nome}: saldo inicial implícito negativo (${(abertura / 100).toFixed(2)}); confira os lançamentos ou o saldo da planilha.`);
  if (abertura !== 0) txs.unshift({ id: `plan-saldo-${slug(c.nome)}`, description: 'Saldo Inicial (planilha)', amount: Math.abs(abertura) / 100, type: abertura > 0 ? 'receita' : 'despesa', date: isoNoon(2026, 10, 28), accountId: a.id, paid: true, recurrence: 'unica', isAdjustment: true });
}

// ---- Tags e catálogo ----
const DEFAULT_TAGS = [
  { id: '1', label: 'Lazer', icon: 'sunny', color: '#FF9500' }, { id: '2', label: 'Alimentação', icon: 'restaurant', color: '#FF3B30' },
  { id: '3', label: 'Transporte', icon: 'car', color: '#007AFF' }, { id: '4', label: 'Saúde', icon: 'heart', color: '#4CD964' },
  { id: '5', label: 'Educação', icon: 'book', color: '#5856D6' }, { id: '6', label: 'Moradia', icon: 'home', color: '#8E8E93' },
  { id: '7', label: 'Outros', icon: 'ellipsis-horizontal', color: '#AFB1B6' },
];
const tags = [...DEFAULT_TAGS];
config.tags.forEach((t, i) => { if (!tags.some(x => x.label === t.label)) tags.push({ id: String(8 + i), ...t }); });
const usadas = new Set(txs.map(t => t.tag).filter(Boolean));
for (const u of usadas) if (!tags.some(t => t.label === u)) avisos.push(`Categoria sem tag cadastrada: ${u}`);
const catalog = config.catalogo.map(([match, description, category, action, usual], i) => ({ id: `cat-plan-${i + 1}`, match, description, category, action, ...(usual ? { usualAmount: usual } : {}) }));

// ---- Conferências ----
const nov = txs.filter(t => t.id.startsWith('plan-') && /^plan-\d+$/.test(t.id));
const novoMes = linhas.map(l => l.split('|')).filter(c => c[1] === 'nov./2026');
const soma = (tipo) => novoMes.filter(c => c[2] === tipo).reduce((s, c) => s + cents(brl(c[6])), 0) / 100;
console.log(`Linhas lidas: ${total} | transações geradas: ${txs.length} | contas/cartões: ${accounts.length} | categorias novas: ${tags.length - DEFAULT_TAGS.length} | regras de catálogo: ${catalog.length}`);
console.log(`Conferência nov/2026 (planilha: receitas 2577,36 · despesas 2557,86 · neutro 1676,43): receitas ${soma('Receita').toFixed(2)} · despesas ${soma('Despesa').toFixed(2)} · neutro ${(soma('Pagamento Fatura') + soma('Transferência')).toFixed(2)}`);
console.log('Saldos:\n  ' + resumoSaldos.join('\n  '));
console.log(`Futuros: ${txs.filter(t => !t.paid).length} lançamentos previstos (parcelas, fixos, VA)`);
if (avisos.length) console.log('AVISOS:\n  - ' + avisos.join('\n  - '));
if (nov.length !== total) console.log(`(!) ${nov.length} de ${total} linhas viraram transações simples; o resto são pagamentos de fatura.`);

if (!aplicar) { console.log('\nSimulação. Rode com --aplicar para gravar.'); process.exit(0); }

const arquivo = path.join(dataDir, 'horizonte.json');
const atual = fs.existsSync(arquivo) ? JSON.parse(fs.readFileSync(arquivo, 'utf8')) : {};
const existentes = atual['@horizonte:transactions'] ? JSON.parse(atual['@horizonte:transactions']) : [];
const contasAtuais = atual['@horizonte:accounts'] ? JSON.parse(atual['@horizonte:accounts']) : [];
if (existentes.length || contasAtuais.length) { console.error(`\nRecusado: já existem ${contasAtuais.length} conta(s) e ${existentes.length} lançamento(s) em data/horizonte.json. Esvazie os dados no app ou apague o arquivo (há backup em data/backups) e rode de novo.`); process.exit(1); }
fs.mkdirSync(path.join(dataDir, 'backups'), { recursive: true });
if (fs.existsSync(arquivo)) fs.copyFileSync(arquivo, path.join(dataDir, 'backups', `pre-planilha-${Date.now()}.json`));
const memoria = atual['@horizonte:statement_import'] ? JSON.parse(atual['@horizonte:statement_import']) : {};
const novo = {
  ...atual,
  '@horizonte:accounts': JSON.stringify(accounts),
  '@horizonte:transactions': JSON.stringify(txs),
  '@horizonte:tags': JSON.stringify(tags),
  '@horizonte:onboarding': 'true',
  '@horizonte:statement_import': JSON.stringify({ categoryMemory: memoria.categoryMemory || {}, catalog }),
};
const tmp = `${arquivo}.tmp`;
fs.writeFileSync(tmp, JSON.stringify(novo)); fs.renameSync(tmp, arquivo);
console.log('\nGravado em data/horizonte.json.');
