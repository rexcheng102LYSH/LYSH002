/**
 * 《wasteland》跨端本地存档客户端适配器
 * - Electron 桌面端：走 window.electronSave IPC（写入 userData/saves/<accountId>/ 原子文件 + .bak）
 * - 浏览器 dev 预览端：透明降级至 localStorage（同样内置主/备双槽回退与最近 500 条历史战绩）
 */
import type { RunRecord, SaveFileV1 } from '../engine/saveCodec';

export interface SaveLoadResult {
  ok: boolean;
  exists: boolean;
  save: SaveFileV1 | null;
  recoveredFromBackup: boolean;
  corrupted: boolean;
  error?: string;
}

export interface SaveActionResult {
  ok: boolean;
  count?: number;
  error?: string;
}

export interface SaveStorageInfo {
  backend: 'electron-fs' | 'localStorage';
  accountId: string;
  saveDir: string;
  currentRunPath: string;
  historyPath: string;
}

const LS_CURRENT_KEY = 'wasteland.save.local.current-run.v1';
const LS_CURRENT_BAK_KEY = 'wasteland.save.local.current-run.v1.bak';
const LS_HISTORY_KEY = 'wasteland.save.local.run-history.v1';
const MAX_HISTORY_RECORDS = 500;

function isValidSaveEnvelope(value: unknown): value is SaveFileV1 {
  return (
    typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value) &&
    typeof (value as SaveFileV1).schemaVersion === 'number' &&
    typeof (value as SaveFileV1).run === 'object' &&
    (value as SaveFileV1).run !== null
  );
}

function getLocalStorage(): Storage | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

function tryParseJson(raw: string | null): { ok: boolean; data: unknown } {
  if (!raw || !raw.trim()) return { ok: false, data: null };
  try {
    return { ok: true, data: JSON.parse(raw) };
  } catch {
    return { ok: false, data: null };
  }
}

function loadFromLocalStorage(): SaveLoadResult {
  const storage = getLocalStorage();
  if (!storage) {
    return {
      ok: true,
      exists: false,
      save: null,
      recoveredFromBackup: false,
      corrupted: false,
    };
  }

  const primaryRaw = storage.getItem(LS_CURRENT_KEY);
  const bakRaw = storage.getItem(LS_CURRENT_BAK_KEY);

  if (primaryRaw === null && bakRaw === null) {
    return {
      ok: true,
      exists: false,
      save: null,
      recoveredFromBackup: false,
      corrupted: false,
    };
  }

  const primary = tryParseJson(primaryRaw);
  if (primary.ok && isValidSaveEnvelope(primary.data)) {
    return {
      ok: true,
      exists: true,
      save: primary.data,
      recoveredFromBackup: false,
      corrupted: false,
    };
  }

  const backup = tryParseJson(bakRaw);
  if (backup.ok && isValidSaveEnvelope(backup.data)) {
    try {
      storage.setItem(LS_CURRENT_KEY, JSON.stringify(backup.data));
    } catch {
      // 忽略配额异常
    }
    return {
      ok: true,
      exists: true,
      save: backup.data,
      recoveredFromBackup: true,
      corrupted: false,
    };
  }

  return {
    ok: false,
    exists: true,
    save: null,
    recoveredFromBackup: false,
    corrupted: true,
    error: '浏览器本地存档数据已损坏，且无法从备份恢复',
  };
}

function saveToLocalStorage(saveData: SaveFileV1): SaveActionResult {
  const storage = getLocalStorage();
  if (!storage) {
    return { ok: false, error: '当前运行环境不支持 localStorage' };
  }
  try {
    const existingRaw = storage.getItem(LS_CURRENT_KEY);
    const existing = tryParseJson(existingRaw);
    if (existing.ok && isValidSaveEnvelope(existing.data) && existingRaw) {
      storage.setItem(LS_CURRENT_BAK_KEY, existingRaw);
    }
    storage.setItem(LS_CURRENT_KEY, JSON.stringify(saveData));
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

function clearLocalStorage(): SaveActionResult {
  const storage = getLocalStorage();
  if (!storage) return { ok: true };
  try {
    storage.removeItem(LS_CURRENT_KEY);
    storage.removeItem(LS_CURRENT_BAK_KEY);
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

function loadHistoryFromLocalStorage(limit = MAX_HISTORY_RECORDS): RunRecord[] {
  const storage = getLocalStorage();
  if (!storage) return [];
  const parsed = tryParseJson(storage.getItem(LS_HISTORY_KEY));
  if (!parsed.ok || !Array.isArray(parsed.data)) return [];
  return (parsed.data as RunRecord[]).slice(0, Math.max(0, Math.min(MAX_HISTORY_RECORDS, limit)));
}

function appendHistoryToLocalStorage(record: RunRecord): SaveActionResult {
  const storage = getLocalStorage();
  if (!storage) return { ok: false, error: '当前运行环境不支持 localStorage' };
  try {
    const existing = loadHistoryFromLocalStorage(MAX_HISTORY_RECORDS);
    const deduped = existing.filter((item) => item && item.id !== record.id);
    const next = [record, ...deduped].slice(0, MAX_HISTORY_RECORDS);
    storage.setItem(LS_HISTORY_KEY, JSON.stringify(next));
    return { ok: true, count: next.length };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

export const saveClient = {
  isDesktopBackend(): boolean {
    return typeof window !== 'undefined' && Boolean(window.electronSave);
  },

  async loadCurrentRun(): Promise<SaveLoadResult> {
    if (typeof window !== 'undefined' && window.electronSave) {
      return window.electronSave.loadCurrentRun();
    }
    return loadFromLocalStorage();
  },

  async saveCurrentRun(saveData: SaveFileV1): Promise<SaveActionResult> {
    if (typeof window !== 'undefined' && window.electronSave) {
      return window.electronSave.saveCurrentRun(saveData);
    }
    return saveToLocalStorage(saveData);
  },

  async clearCurrentRun(): Promise<SaveActionResult> {
    if (typeof window !== 'undefined' && window.electronSave) {
      return window.electronSave.clearCurrentRun();
    }
    return clearLocalStorage();
  },

  async loadRunHistory(limit = MAX_HISTORY_RECORDS): Promise<RunRecord[]> {
    if (typeof window !== 'undefined' && window.electronSave) {
      return window.electronSave.loadRunHistory(limit);
    }
    return loadHistoryFromLocalStorage(limit);
  },

  async appendRunHistory(record: RunRecord): Promise<SaveActionResult> {
    if (typeof window !== 'undefined' && window.electronSave) {
      return window.electronSave.appendRunHistory(record);
    }
    return appendHistoryToLocalStorage(record);
  },

  async getStorageInfo(): Promise<SaveStorageInfo> {
    if (typeof window !== 'undefined' && window.electronSave) {
      return window.electronSave.getStorageInfo();
    }
    return {
      backend: 'localStorage',
      accountId: 'local',
      saveDir: '浏览器 localStorage（开发预览模式）',
      currentRunPath: LS_CURRENT_KEY,
      historyPath: LS_HISTORY_KEY,
    };
  },
};
