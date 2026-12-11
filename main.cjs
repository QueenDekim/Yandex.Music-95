const { app, BrowserWindow, dialog, ipcMain, nativeTheme, shell } = require('electron');
const { spawn } = require('node:child_process');
const { randomBytes } = require('node:crypto');
const { join } = require('node:path');
const { createInterface } = require('node:readline');
const { readFileSync, writeFileSync, renameSync } = require('node:fs');

const verificationSites = new Set([
  'https://ya.ru/device',
  'https://oauth.yandex.ru/device',
  'https://oauth.yandex.com/device',
]);
const secret = randomBytes(32).toString('hex');
let backend;
let origin;
let window;
let closing = false;
let preferences = {};
const settingKey = /^ym-[a-z0-9-]{1,32}$/;
const themeModes = new Set(['system', 'light', 'dark']);

function isShell(event) {
  const frame = event.senderFrame;
  return window && event.sender === window.webContents && frame === window.webContents.mainFrame && frame.url === origin + '/';
}

function preferencesPath() { return join(app.getPath('userData'), 'player-settings.json'); }

function windowState() {
  return { maximized: window.isMaximized(), focused: window.isFocused(), dark: nativeTheme.shouldUseDarkColors };
}

ipcMain.handle('window:state', event => isShell(event) ? windowState() : undefined);
ipcMain.on('window:action', (event, action) => {
  if (!isShell(event)) return;
  switch (action) {
    case 'minimize': window.minimize(); break;
    case 'maximize':
      if (window.isMaximized()) window.unmaximize();
      else window.maximize();
      break;
    case 'close': window.close(); break;
  }
});

ipcMain.handle('music:read-setting', (event, key) =>
  isShell(event) && typeof key === 'string' && settingKey.test(key) ? preferences[key] : undefined);
ipcMain.handle('music:write-setting', (event, key, value) => {
  if (!isShell(event) || typeof key !== 'string' || !settingKey.test(key) || value === undefined) return;
  if (key === 'ym-theme' && !themeModes.has(value)) return;
  const next = { ...preferences, [key]: value };
  const json = JSON.stringify(next);
  if (json.length > 65536) return;
  const path = preferencesPath();
  writeFileSync(path + '.tmp', json, { mode: 0o600 });
  renameSync(path + '.tmp', path);
  preferences = next;
  if (key === 'ym-theme') nativeTheme.themeSource = value;
});

function startBackend() {
  const resources = app.isPackaged ? process.resourcesPath : join(__dirname, 'build');
  const executable = join(resources, 'helper', process.platform === 'win32' ? 'yandex-music-api.exe' : 'yandex-music-api');
  const env = {
    ...process.env,
    Y95_DESKTOP_KEY: secret,
    Y95_DESKTOP_SHELL: app.isPackaged ? join(resources, 'desktop-shell') : join(__dirname, 'shell'),
    Y95_DESKTOP_PLAYER: join(resources, 'player'),
    Y95_DESKTOP_DATA: app.getPath('userData'),
  };
  backend = spawn(executable, [], { env, windowsHide: true, stdio: ['pipe', 'pipe', 'inherit'] });
  backend.on('exit', () => { if (!closing) app.quit(); });
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Music service startup timed out')), 20000);
    const lines = createInterface({ input: backend.stdout });
    const finish = (error, port) => {
      clearTimeout(timer);
      lines.close();
      if (error) reject(error);
      else resolve(`http://127.0.0.1:${port}`);
    };
    backend.once('error', error => finish(error));
    backend.once('exit', () => finish(new Error('Music service exited')));
    lines.once('line', line => {
      try {
        const { port } = JSON.parse(line);
        if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid music service port');
        finish(null, port);
      } catch (error) {
        finish(error);
      }
    });
  });
}

function createWindow() {
  window = new BrowserWindow({
    width: 1060, height: 730, minWidth: 350, minHeight: 450, show: false,
    title: 'Yandex.Music ’95',
    frame: false,
    backgroundColor: '#c0c0c0',
    autoHideMenuBar: true,
    icon: join(app.isPackaged ? process.resourcesPath : join(__dirname, 'build'), 'player', 'icon.png'),
    webPreferences: { preload: join(__dirname, 'preload.cjs'), sandbox: true, contextIsolation: true, nodeIntegration: false },
  });
  const contents = window.webContents;
  const updateWindowState = () => { if (!contents.isDestroyed()) contents.send('window:state', windowState()); };
  for (const event of ['focus', 'blur', 'maximize', 'unmaximize']) window.on(event, updateWindowState);
  nativeTheme.on('updated', updateWindowState);
  contents.session.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
  contents.setWindowOpenHandler(({ url }) => {
    if (verificationSites.has(url.replace(/\/$/, ''))) void shell.openExternal(url);
    return { action: 'deny' };
  });
  contents.on('will-navigate', event => event.preventDefault());
  contents.on('will-frame-navigate', event => {
    if (event.isMainFrame || !event.url.startsWith(origin + '/store-apps/yandex-music-95/')) event.preventDefault();
  });
  window.once('ready-to-show', () => window?.show());
  window.on('closed', () => {
    nativeTheme.off('updated', updateWindowState);
    window = undefined;
  });
  void window.loadURL(origin + '/');
}

ipcMain.handle('music:command', async (event, payload) => {
  if (!isShell(event)) return { error: 'Music command denied' };
  try {
    const response = await fetch(origin + '/music-command', {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Desktop-Key': secret },
      body: JSON.stringify(payload), signal: AbortSignal.timeout(24000),
    });
    return response.ok ? { value: await response.json() } : { error: await response.text() };
  } catch {
    return { error: 'Music service is unavailable' };
  }
});

app.whenReady().then(async () => {
  try { preferences = JSON.parse(readFileSync(preferencesPath(), 'utf8')); }
  catch { preferences = {}; }
  nativeTheme.themeSource = themeModes.has(preferences['ym-theme']) ? preferences['ym-theme'] : 'system';
  origin = await startBackend();
  createWindow();
}).catch(error => {
  dialog.showErrorBox('Yandex.Music ’95', error.message);
  app.quit();
});
app.on('activate', () => { if (origin && !window) createWindow(); });
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
app.on('before-quit', () => { closing = true; backend?.stdin.end(); });
