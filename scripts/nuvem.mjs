// Liga o Horizonte Desktop à nuvem (Supabase) e mostra o estado da sincronização.
// Uso:
//   node scripts/nuvem.mjs login                 -> pede e-mail e senha e guarda só o token de sessão
//   node scripts/nuvem.mjs status                -> estado da sincronização (app aberto)
//   node scripts/nuvem.mjs sync                  -> sincroniza agora (app aberto)
//   node scripts/nuvem.mjs resolver nuvem|local  -> em conflito, vale a nuvem ou este PC (app aberto)
// Por padrão age sobre o app instalado (%APPDATA%\Horizonte Desktop\data, porta 4781).
// Com --navegador age sobre o modo navegador (data\ do projeto, porta 4780).
import path from 'node:path';
import readline from 'node:readline';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { createCloud } = require('../server/cloud.js');

const SUPABASE_URL = 'https://cktirncfggynkanfvlvy.supabase.co';
const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_8EE_ubZG4CvdLMYMlAdy0g_jGyx19p6'; // chave pública, feita para ficar no app

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const navegador = process.argv.includes('--navegador');
const dataDir = navegador ? path.join(root, 'data') : path.join(process.env.APPDATA || '', 'Horizonte Desktop', 'data');
const base = `http://127.0.0.1:${navegador ? 4780 : 4781}`;
const args = process.argv.slice(2).filter(a => !a.startsWith('--'));

function ask(question, hidden = false) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
  if (hidden) rl._writeToOutput = s => { if (s.includes(question)) process.stdout.write(s); };
  return new Promise(resolve => rl.question(question, answer => { rl.close(); if (hidden) process.stdout.write('\n'); resolve(answer); }));
}

async function call(route, init) {
  try {
    const res = await fetch(base + route, init);
    return await res.json();
  } catch {
    throw new Error(`O app não respondeu em ${base}. Abra o Horizonte primeiro.`);
  }
}

const command = args[0];
if (command === 'login') {
  const email = (await ask('E-mail: ')).trim();
  const password = await ask('Senha: ', true);
  await createCloud(dataDir).login({ url: SUPABASE_URL, anonKey: SUPABASE_PUBLISHABLE_KEY, email, password });
  console.log(`Conectado. Sessão guardada em ${path.join(dataDir, 'cloud.json')}. Reabra o app (ou rode "sync").`);
} else if (command === 'status') {
  console.log(await call('/api/cloud/status'));
} else if (command === 'sync') {
  console.log(await call('/api/cloud/sync', { method: 'POST', body: '{}' }));
} else if (command === 'resolver' && (args[1] === 'nuvem' || args[1] === 'local')) {
  console.log(await call('/api/cloud/sync', { method: 'POST', body: JSON.stringify({ resolve: args[1] === 'nuvem' ? 'cloud' : 'local' }) }));
} else {
  console.log('Comandos: login | status | sync | resolver nuvem|local   (opção: --navegador)');
  process.exitCode = 1;
}
