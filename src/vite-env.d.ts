/// <reference types="vite/client" />

import type { RunRecord, SaveFileV1 } from './engine/saveCodec';

interface ElectronAppBridge {
  quit: () => Promise<{ ok: boolean }>;
}

interface ElectronSaveLoadResult {
  ok: boolean;
  exists: boolean;
  save: SaveFileV1 | null;
  recoveredFromBackup: boolean;
  corrupted: boolean;
  error?: string;
}

interface ElectronSaveActionResult {
  ok: boolean;
  count?: number;
  error?: string;
}

interface ElectronSaveStorageInfo {
  backend: 'electron-fs' | 'localStorage';
  accountId: string;
  saveDir: string;
  currentRunPath: string;
  historyPath: string;
}

interface ElectronSaveBridge {
  loadCurrentRun: () => Promise<ElectronSaveLoadResult>;
  saveCurrentRun: (saveData: SaveFileV1) => Promise<ElectronSaveActionResult>;
  clearCurrentRun: () => Promise<ElectronSaveActionResult>;
  loadRunHistory: (limit?: number) => Promise<RunRecord[]>;
  appendRunHistory: (record: RunRecord) => Promise<ElectronSaveActionResult>;
  getStorageInfo: () => Promise<ElectronSaveStorageInfo>;
}

declare global {
  interface Window {
    electronApp?: ElectronAppBridge;
    electronSave?: ElectronSaveBridge;
  }
}

export {};
