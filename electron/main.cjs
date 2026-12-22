/**
 * Electron Main Process (Steam Desktop Shell + Internal Test Build Git IPC)
 * Ready for Steam packaging via electron-builder + steamworks.js
 */
const { app, BrowserWindow, ipcMain } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { initSteamworks } = require('./steamworks-bridge.cjs');
const { SaveService, ACCOUNT_ID_REGEX } = require('./save-service.cjs');

const ENABLE_GIT_CONSOLE = process.env.VITE_ENABLE_GIT_CONSOLE !== 'false';
let activeSteamAccountId = 'local';
let saveServiceInstance = null;

function resolveSteamAccountId(steamClient) {
  try {
    const raw = steamClient?.localplayer?.getSteamId?.();
    const id64 =
      typeof raw === 'object' && raw !== null
        ? String(raw.steamId64 ?? raw.accountId ?? '')
        : String(raw ?? '');
    const candidate = id64 ? `steam_${id64}` : 'local';
    return ACCOUNT_ID_REGEX.test(candidate) ? candidate : 'local';
  } catch {
    return 'local';
  }
}

function getSaveService() {
  if (!saveServiceInstance) {
    saveServiceInstance = new SaveService({
      baseDir: path.join(app.getPath('userData'), 'saves'),
      accountId: activeSteamAccountId,
    });
  }
  return saveServiceInstance;
}

function findGitRepoRoot() {
  if (process.env.WASTELAND_REPO_ROOT && fs.existsSync(path.join(process.env.WASTELAND_REPO_ROOT, '.git'))) {
    return process.env.WASTELAND_REPO_ROOT;
  }
  // 打包为 release/win-unpacked/wasteland.exe 或 release/wasteland.exe 时，自动向上查找项目 .git 根目录
  const candidates = [
    process.cwd(),
    path.dirname(app.getPath('exe')),
    path.resolve(__dirname, '..'),
  ];
  for (const startDir of candidates) {
    let cur = startDir;
    for (let i = 0; i < 6; i++) {
      if (fs.existsSync(path.join(cur, '.git'))) {
        return cur;
      }
      const parent = path.dirname(cur);
      if (parent === cur) break;
      cur = parent;
    }
  }
  return process.cwd();
}

let gitServicePromise = null;
function getGitService() {
  if (!gitServicePromise) {
    const repoRoot = findGitRepoRoot();
    const rawModulePath = path.join(__dirname, '../server/git-service.mjs');
    const modulePath = rawModulePath.includes('app.asar')
      ? rawModulePath.replace('app.asar', 'app.asar.unpacked')
      : rawModulePath;
    gitServicePromise = import(pathToFileURL(modulePath).href).then(
      ({ GitControlService }) => new GitControlService(repoRoot),
    );
  }
  return gitServicePromise;
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1200,
    minHeight: 720,
    backgroundColor: '#120e0b',
    autoHideMenuBar: true,
    title: 'wasteland',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  if (process.env.VITE_DEV_SERVER_URL) {
    win.loadURL(process.env.VITE_DEV_SERVER_URL);
  } else {
    win.loadFile(path.join(__dirname, '../dist/index.html'));
  }
}

ipcMain.handle('app:quit', () => {
  app.quit();
  return { ok: true };
});

// 本地自动存档与历史战绩 IPC（正式发行版与测试版均常驻启用）
ipcMain.handle('save:load', () => getSaveService().loadCurrentRun());
ipcMain.handle('save:write', (_e, saveData) => getSaveService().saveCurrentRun(saveData));
ipcMain.handle('save:clear', () => getSaveService().clearCurrentRun());
ipcMain.handle('save:history:list', (_e, limit) => getSaveService().loadRunHistory(limit));
ipcMain.handle('save:history:append', (_e, record) => getSaveService().appendRunHistory(record));
ipcMain.handle('save:info', () => getSaveService().getStorageInfo());

if (ENABLE_GIT_CONSOLE) {
  ipcMain.handle('git:status', async () => (await getGitService()).getStatus());
  ipcMain.handle('git:history', async (_e, limit) => (await getGitService()).getHistory(limit));
  ipcMain.handle('git:snapshot', async (_e, payload) => (await getGitService()).createSnapshot(payload));
  ipcMain.handle('git:pull', async (_e, payload) => (await getGitService()).pullUpdate(payload));
  ipcMain.handle('git:rollbackPreview', async (_e, targetHash) =>
    (await getGitService()).getRollbackPreview({ targetHash }),
  );
  ipcMain.handle('git:rollback', async (_e, payload) => (await getGitService()).rollback(payload));
  ipcMain.handle('git:remote', async (_e, payload) => (await getGitService()).setRemote(payload));
  ipcMain.handle('git:push', async (_e, payload) => (await getGitService()).pushCurrent(payload));
  ipcMain.handle('git:checkout', async (_e, payload) => (await getGitService()).checkoutBranch(payload));
}

app.whenReady().then(() => {
  const steamClient = initSteamworks();
  activeSteamAccountId = resolveSteamAccountId(steamClient);
  saveServiceInstance = null;
  getSaveService();
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
