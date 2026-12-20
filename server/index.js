'use strict';
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { createStorage } = require('./storage');
const { createCloud } = require('./cloud');

const STARTUP_SYNC_WAIT_MS = 6000;
const AUTO_SYNC_MS = 60000; // sincronização periódica com a nuvem enquanto o app está aberto

const HOST = '127.0.0.1';
const SECURITY_HEADERS = {
  'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'",
  'X-Frame-Options': 'DENY',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
};
const MAX_BODY = 50 * 1024 * 1024;
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.ico': 'image/x-icon', '.ttf': 'font/ttf', '.svg': 'image/svg+xml', '.map': 'application/json' };

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = []; let size = 0;
    req.on('data', chunk => { size += chunk.length; if (size > MAX_BODY) { reject(Object.assign(new Error('Corpo grande demais.'), { status: 413 })); req.destroy(); } else chunks.push(chunk); });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function send(res, status, body, type = 'application/json') {
  res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store', ...SECURITY_HEADERS });
  res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
}

/**
 * Defesa contra outros sites falando com o servidor local (CSRF e DNS rebinding):
 * o Host precisa ser o endereço local desta porta e, se houver Origin, ele precisa ser o próprio app.
 */
function checkRequest(req) {
  const port = req.socket.localPort;
  const host = String(req.headers.host || '').toLowerCase();
  if (host !== `127.0.0.1:${port}` && host !== `localhost:${port}`) return 'Host não permitido.';
  const origin = req.headers.origin;
  if (origin !== undefined && origin !== `http://${host}`) return 'Origem não permitida.';
  if (req.headers['sec-fetch-site'] === 'cross-site') return 'Origem não permitida.';
  return null;
}

function serveStatic(staticDir, urlPath, res) {
  const root = path.resolve(staticDir);
  let target = path.resolve(root, '.' + decodeURIComponent(urlPath));
  if (target !== root && !target.startsWith(root + path.sep)) return send(res, 403, { error: 'Proibido.' });
  if (!fs.existsSync(target) || fs.statSync(target).isDirectory()) target = path.join(root, 'index.html');
  if (!fs.existsSync(target)) return send(res, 404, { error: 'Faça o build web (npm run build:web).' });
  send(res, 200, fs.readFileSync(target), TYPES[path.extname(target)] || 'application/octet-stream');
}

/** Cria o servidor sem iniciá-lo. */
function createServer({ dataDir, staticDir, cloud = createCloud(dataDir), autoSyncMs = AUTO_SYNC_MS }) {
  const storage = createStorage(dataDir, { cloud });
  // Só depois de ocupar a porta: se ela estiver em uso e o servidor for descartado, nada sincroniza em duplicidade.
  // Na abertura baixa a nuvem; a primeira leitura espera um pouco para o app já ver os dados novos.
  let startupWait = Promise.resolve();
  let periodic = null;
  function startSync() {
    const startupSync = storage.sync();
    startupWait = Promise.race([startupSync, new Promise(r => setTimeout(r, STARTUP_SYNC_WAIT_MS).unref())]);
    // Traz mudanças feitas em outros aparelhos sem precisar reabrir o app. Conflitos ficam para o usuário resolver.
    if (autoSyncMs > 0) {
      let running = false;
      periodic = setInterval(() => {
        if (running || !cloud.enabled()) return;
        running = true;
        storage.sync().catch(() => undefined).finally(() => { running = false; });
      }, autoSyncMs);
      periodic.unref();
    }
  }
  const server = http.createServer(async (req, res) => {
    try {
      const denied = checkRequest(req);
      if (denied) return send(res, 403, { error: denied });
      const url = new URL(req.url, 'http://localhost');
      if (url.pathname === '/api/storage' && req.method === 'GET') { await startupWait; return send(res, 200, storage.readAll()); }
      if (url.pathname === '/api/cloud/status' && req.method === 'GET') return send(res, 200, storage.cloudStatus());
      if (url.pathname === '/api/cloud/sync' && req.method === 'POST') {
        let body = {};
        try { body = JSON.parse((await readBody(req)) || '{}'); } catch (e) { if (e.status) throw e; return send(res, 400, { error: 'JSON inválido.' }); }
        const policy = body.resolve === 'cloud' || body.resolve === 'local' ? body.resolve : undefined;
        return send(res, 200, await storage.sync(policy));
      }
      if (url.pathname === '/api/cloud/login' && req.method === 'POST') {
        let body = {};
        try { body = JSON.parse((await readBody(req)) || '{}'); } catch (e) { if (e.status) throw e; return send(res, 400, { error: 'JSON inválido.' }); }
        const email = typeof body.email === 'string' ? body.email.trim() : '';
        if (!email || typeof body.password !== 'string' || !body.password) return send(res, 400, { error: 'Informe e-mail e senha.' });
        const current = cloud.enabled() && cloud.email ? cloud.email() : null;
        if (current && current.toLowerCase() !== email.toLowerCase()) {
          return send(res, 409, { error: `Este PC já está conectado a ${current}. Saia da nuvem antes de entrar com outra conta.` });
        }
        try { await cloud.login({ email, password: body.password }); }
        catch (e) { return send(res, e.kind === 'auth' ? 401 : e.kind === 'offline' ? 503 : 502, { error: String(e.message || e) }); }
        return send(res, 200, await storage.sync());
      }
      if (url.pathname === '/api/cloud/logout' && req.method === 'POST') {
        cloud.logout();
        await storage.reset();
        return send(res, 200, storage.cloudStatus());
      }
      if (url.pathname === '/api/storage' && req.method === 'POST') {
        let change;
        try { change = JSON.parse(await readBody(req)); } catch (e) { if (e.status) throw e; return send(res, 400, { error: 'JSON inválido.' }); }
        await storage.apply(change || {});
        return send(res, 200, { ok: true });
      }
      if (url.pathname.startsWith('/api/')) return send(res, 404, { error: 'Rota inexistente.' });
      if (req.method === 'GET') return serveStatic(staticDir, url.pathname, res);
      send(res, 405, { error: 'Método não permitido.' });
    } catch (error) {
      send(res, error.status || 500, { error: String(error.message || error) });
    }
  });
  server.on('listening', startSync);
  server.on('close', () => { if (periodic) clearInterval(periodic); });
  return server;
}

module.exports = { createServer, HOST };

if (require.main === module) {
  const root = path.resolve(__dirname, '..');
  const port = Number(process.env.PORT) || 4780;
  createServer({ dataDir: path.join(root, 'data'), staticDir: path.join(root, 'dist-web') })
    .listen(port, HOST, () => console.log(`Horizonte Desktop em http://${HOST}:${port}`));
}
