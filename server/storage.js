'use strict';
const fs = require('node:fs');
const path = require('node:path');

/** Armazenamento chave→texto em um único arquivo JSON, com escrita atômica e cópia diária. */
function createStorage(dir) {
  const file = path.join(dir, 'horizonte.json');
  const backups = path.join(dir, 'backups');
  let queue = Promise.resolve();

  function load() {
    if (!fs.existsSync(file)) return {};
    const data = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (data === null || typeof data !== 'object' || Array.isArray(data)) throw new Error('Arquivo de dados inválido.');
    return data;
  }

  function writeAtomic(data) {
    fs.mkdirSync(dir, { recursive: true });
    const tmp = file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(data));
    fs.renameSync(tmp, file);
  }

  function dailyBackup() {
    if (!fs.existsSync(file)) return;
    const day = new Date().toISOString().slice(0, 10);
    const target = path.join(backups, day + '.json');
    if (fs.existsSync(target)) return;
    fs.mkdirSync(backups, { recursive: true });
    fs.copyFileSync(file, target);
  }

  /** Lê tudo. Lança erro se o arquivo existir mas estiver corrompido. */
  function readAll() { return load(); }

  /** Aplica { set: [[chave, valor]], remove: [chave], clear } em ordem; nunca sobrescreve arquivo corrompido. */
  function apply(change) {
    const run = queue.then(() => {
      const data = load();
      dailyBackup();
      if (change.clear) for (const key of Object.keys(data)) delete data[key];
      for (const [key, value] of change.set || []) {
        if (typeof key !== 'string' || typeof value !== 'string') throw new Error('Par chave/valor inválido.');
        data[key] = value;
      }
      for (const key of change.remove || []) delete data[key];
      writeAtomic(data);
    });
    queue = run.catch(() => undefined);
    return run;
  }

  return { readAll, apply };
}

module.exports = { createStorage };
