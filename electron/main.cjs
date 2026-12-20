/**
 * Electron Main Process (Steam Desktop Shell + Internal Test Build Git IPC)
 * Ready for Steam packaging via electron-builder + steamworks.js
 */
const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('node:path');
const { initSteamworks } = require('./steamworks-bridge.cjs');

const IS_DEV = !app.isPackaged;
const ENABLE_GIT_CONSOLE = process.env.VITE_ENABLE_GIT_CONSOLE !== 'false';

let gitServicePromise = null;
function getGitService() {
  if (!gitServicePromise) {
    gitServicePromise = import('../server/git-service.mjs').then(
      ({ GitControlService }) => new GitControlService(process.cwd()),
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
    title: '尘土与獠牙 · Dust & Fang',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  if (IS_DEV) {
    win.loadURL(process.env.VITE_DEV_SERVER_URL || 'http://localhost:5173');
  } else {
    win.loadFile(path.join(__dirname, '../dist/index.html'));
  }
}

if (ENABLE_GIT_CONSOLE) {
  ipcMain.handle('git:status', async () => (await getGitService()).getStatus());
  ipcMain.handle('git:history', async (_e, limit) => (await getGitService()).getHistory(limit));
  ipcMain.handle('git:snapshot', async (_e, payload) => (await getGitService()).createSnapshot(payload));
  ipcMain.handle('git:pull', async (_e, payload) => (await getGitService()).pullUpdate(payload));
  ipcMain.handle('git:rollback', async (_e, payload) => (await getGitService()).rollback(payload));
  ipcMain.handle('git:remote', async (_e, payload) => (await getGitService()).setRemote(payload));
  ipcMain.handle('git:push', async (_e, payload) => (await getGitService()).pushCurrent(payload));
  ipcMain.handle('git:checkout', async (_e, payload) => (await getGitService()).checkoutBranch(payload));
}

app.whenReady().then(() => {
  initSteamworks();
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
