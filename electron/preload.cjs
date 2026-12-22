const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronApp', {
  quit: () => ipcRenderer.invoke('app:quit'),
});

contextBridge.exposeInMainWorld('electronSave', {
  loadCurrentRun: () => ipcRenderer.invoke('save:load'),
  saveCurrentRun: (saveData) => ipcRenderer.invoke('save:write', saveData),
  clearCurrentRun: () => ipcRenderer.invoke('save:clear'),
  loadRunHistory: (limit) => ipcRenderer.invoke('save:history:list', limit),
  appendRunHistory: (record) => ipcRenderer.invoke('save:history:append', record),
  getStorageInfo: () => ipcRenderer.invoke('save:info'),
});

contextBridge.exposeInMainWorld('electronGit', {
  status: () => ipcRenderer.invoke('git:status'),
  history: (limit) => ipcRenderer.invoke('git:history', limit),
  snapshot: (payload) => ipcRenderer.invoke('git:snapshot', payload),
  pull: (payload) => ipcRenderer.invoke('git:pull', payload),
  rollbackPreview: (targetHash) => ipcRenderer.invoke('git:rollbackPreview', targetHash),
  rollback: (payload) => ipcRenderer.invoke('git:rollback', payload),
  setRemote: (payload) => ipcRenderer.invoke('git:remote', payload),
  push: (payload) => ipcRenderer.invoke('git:push', payload),
  checkout: (payload) => ipcRenderer.invoke('git:checkout', payload),
});
