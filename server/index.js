'use strict';
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { createStorage } = require('./storage');
const { createExtractor } = require('./extract');

const HOST = '127.0.0.1';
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
  res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store' });
  res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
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
function createServer({ dataDir, staticDir, extractor }) {
  const storage = createStorage(dataDir);
  const extract = extractor || createExtractor();
  return http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://localhost');
      if (url.pathname === '/api/storage' && req.method === 'GET') return send(res, 200, storage.readAll());
      if (url.pathname === '/api/storage' && req.method === 'POST') {
        let change;
        try { change = JSON.parse(await readBody(req)); } catch (e) { if (e.status) throw e; return send(res, 400, { error: 'JSON inválido.' }); }
        await storage.apply(change || {});
        return send(res, 200, { ok: true });
      }
      if (url.pathname === '/api/extract' && req.method === 'POST') {
        let body;
        try { body = JSON.parse(await readBody(req)); } catch (e) { if (e.status) throw e; return send(res, 400, { error: 'JSON inválido.' }); }
        return send(res, 202, { jobId: extract.start(body || {}) });
      }
      const job = /^\/api\/extract\/([\w-]+)$/.exec(url.pathname);
      if (job && req.method === 'GET') {
        const found = extract.get(job[1]);
        return found ? send(res, 200, found) : send(res, 404, { error: 'Tarefa inexistente.' });
      }
      if (url.pathname.startsWith('/api/')) return send(res, 404, { error: 'Rota inexistente.' });
      if (req.method === 'GET') return serveStatic(staticDir, url.pathname, res);
      send(res, 405, { error: 'Método não permitido.' });
    } catch (error) {
      send(res, error.status || 500, { error: String(error.message || error) });
    }
  });
}

module.exports = { createServer, HOST };

if (require.main === module) {
  const root = path.resolve(__dirname, '..');
  const port = Number(process.env.PORT) || 4780;
  createServer({ dataDir: path.join(root, 'data'), staticDir: path.join(root, 'dist-web') })
    .listen(port, HOST, () => console.log(`Horizonte Desktop em http://${HOST}:${port}`));
}
