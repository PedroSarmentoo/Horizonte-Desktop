'use strict';
// Processo principal do Electron: sobe o servidor local de dados e abre o app numa janela própria.
const { app, BrowserWindow, Menu, shell, dialog } = require('electron');
const path = require('node:path');
const { createServer, HOST } = require('../server/index');

const PREFERRED_PORT = 4781; // fixo para manter a mesma origem entre execuções; 4780 fica para o modo navegador
// Pasta fixa e previsível dos dados: %APPDATA%\Horizonte Desktop\data
app.setPath('userData', path.join(app.getPath('appData'), 'Horizonte Desktop'));
let server = null;
let win = null;

function listen(srv, port) {
  return new Promise((resolve, reject) => {
    srv.once('error', reject);
    srv.listen(port, HOST, () => { srv.off('error', reject); resolve(srv.address().port); });
  });
}

async function startServer() {
  const dataDir = process.env.HORIZONTE_DATA_DIR || path.join(app.getPath('userData'), 'data');
  const staticDir = path.join(__dirname, '..', 'dist-web');
  server = createServer({ dataDir, staticDir });
  try { return await listen(server, PREFERRED_PORT); }
  catch (e) {
    if (e.code !== 'EADDRINUSE') throw e;
    server.close(); server = createServer({ dataDir, staticDir });
    return listen(server, 0);
  }
}

function openWindow(port) {
  const origin = `http://${HOST}:${port}`;
  win = new BrowserWindow({
    width: 1280, height: 820, minWidth: 900, minHeight: 600,
    title: 'Horizonte', backgroundColor: '#121212', autoHideMenuBar: true,
    icon: path.join(__dirname, 'icon.png'),
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  const guard = (event, url) => {
    let same = false;
    try { same = new URL(url).origin === origin; } catch { /* URL inválida */ }
    if (!same) { event.preventDefault(); if (/^https?:/.test(url)) shell.openExternal(url); }
  };
  win.webContents.on('will-navigate', guard);
  win.webContents.on('will-redirect', guard);
  win.on('closed', () => { win = null; });
  win.loadURL(origin);
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
  app.whenReady().then(async () => {
    Menu.setApplicationMenu(null);
    try { openWindow(await startServer()); }
    catch (e) { dialog.showErrorBox('Horizonte', `Não foi possível iniciar: ${e.message}`); app.quit(); }
  });
  app.on('window-all-closed', () => app.quit());
  app.on('before-quit', () => { if (server) server.close(); });
}
