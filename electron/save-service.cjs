/**
 * 《wasteland》桌面端本地原子存档服务（零数据库，纯版本化 JSON）
 * 存储路径：app.getPath('userData')/saves/<accountId>/
 *   - current-run.json      进行中单局存档
 *   - current-run.json.bak  上一次有效写入备份（坏档自动回退）
 *   - run-history.json      标准化历史战绩列表（最多保留最近 500 条）
 *
 * 安全与稳定性约束：
 *   1. accountId 严格校验 ^[a-zA-Z0-9_-]{1,64}$，并验证规范路径不逃逸 baseDir（防路径穿越）；
 *   2. 写入采用 .tmp (+ fsync) -> 有效旧档轮换 .bak -> 原子重命名覆盖正式文件，杜绝半截 JSON 坏档；
 *   3. 未来接 Steamworks 时仅需切换 accountId 为 steam_<steamId64> 并在 Steam Cloud 配置同步 *.json。
 */
const fs = require('node:fs');
const path = require('node:path');

const ACCOUNT_ID_REGEX = /^[a-zA-Z0-9_-]{1,64}$/;
const MAX_HISTORY_RECORDS = 500;

function assertValidAccountId(accountId) {
  const value =
    accountId === undefined || accountId === null || accountId === ''
      ? 'local'
      : String(accountId);
  if (!ACCOUNT_ID_REGEX.test(value)) {
    throw new Error(
      `Invalid accountId "${value}": only letters, digits, "_" and "-" (1-64 chars) are allowed.`,
    );
  }
  return value;
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isValidSaveEnvelope(parsed) {
  return (
    isPlainObject(parsed) &&
    typeof parsed.schemaVersion === 'number' &&
    Number.isFinite(parsed.schemaVersion) &&
    isPlainObject(parsed.run)
  );
}

function tryReadJson(filePath) {
  try {
    if (!fs.existsSync(filePath)) {
      return { ok: false, missing: true, data: null };
    }
    const raw = fs.readFileSync(filePath, 'utf8');
    if (!raw.trim()) {
      return { ok: false, missing: false, data: null, error: 'Empty file' };
    }
    const parsed = JSON.parse(raw);
    return { ok: true, missing: false, data: parsed };
  } catch (err) {
    return {
      ok: false,
      missing: false,
      data: null,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

function writeFileSynced(filePath, content) {
  const fd = fs.openSync(filePath, 'w');
  try {
    fs.writeSync(fd, content, 0, 'utf8');
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }
}

function replaceFileAtomic(tmpPath, targetPath) {
  try {
    fs.renameSync(tmpPath, targetPath);
  } catch (err) {
    const code = err && typeof err === 'object' ? err.code : '';
    if (code === 'EPERM' || code === 'EACCES' || code === 'EEXIST') {
      fs.copyFileSync(tmpPath, targetPath);
      fs.rmSync(tmpPath, { force: true });
      return;
    }
    throw err;
  }
}

function writeJsonAtomic(targetPath, data, validator) {
  const dir = path.dirname(targetPath);
  fs.mkdirSync(dir, { recursive: true });

  const tmpPath = `${targetPath}.tmp`;
  const bakPath = `${targetPath}.bak`;
  const serialized = JSON.stringify(data, null, 2);

  try {
    // 1. 写入 .tmp 并落盘 fsync
    writeFileSynced(tmpPath, serialized);

    // 2. 仅当现有主文件是合法 JSON 时才轮换覆盖 .bak，避免损坏的主文件污染有效备份
    if (fs.existsSync(targetPath)) {
      const existing = tryReadJson(targetPath);
      if (existing.ok && (!validator || validator(existing.data))) {
        fs.copyFileSync(targetPath, bakPath);
      }
    }

    // 3. 原子替换主文件
    replaceFileAtomic(tmpPath, targetPath);
  } catch (err) {
    try {
      fs.rmSync(tmpPath, { force: true });
    } catch {
      // 清理失败不掩盖原始异常
    }
    throw err;
  }
}

class SaveService {
  constructor({ baseDir, accountId = 'local', maxHistory = MAX_HISTORY_RECORDS }) {
    if (!baseDir || typeof baseDir !== 'string') {
      throw new Error('SaveService requires a valid baseDir path.');
    }
    this.accountId = assertValidAccountId(accountId);
    this.baseDir = path.resolve(baseDir);
    this.saveDir = path.resolve(this.baseDir, this.accountId);
    this.maxHistory = maxHistory;

    if (
      this.saveDir === this.baseDir ||
      !this.saveDir.startsWith(this.baseDir + path.sep)
    ) {
      throw new Error('Resolved saveDir escapes baseDir.');
    }

    this.currentRunPath = path.join(this.saveDir, 'current-run.json');
    this.currentRunBakPath = `${this.currentRunPath}.bak`;
    this.currentRunTmpPath = `${this.currentRunPath}.tmp`;

    this.historyPath = path.join(this.saveDir, 'run-history.json');
    this.historyBakPath = `${this.historyPath}.bak`;
  }

  getStorageInfo() {
    return {
      backend: 'electron-fs',
      accountId: this.accountId,
      saveDir: this.saveDir,
      currentRunPath: this.currentRunPath,
      historyPath: this.historyPath,
    };
  }

  loadCurrentRun() {
    const primaryExists = fs.existsSync(this.currentRunPath);
    const bakExists = fs.existsSync(this.currentRunBakPath);

    if (!primaryExists && !bakExists) {
      return {
        ok: true,
        exists: false,
        save: null,
        recoveredFromBackup: false,
        corrupted: false,
      };
    }

    const primary = tryReadJson(this.currentRunPath);
    if (primary.ok && isValidSaveEnvelope(primary.data)) {
      return {
        ok: true,
        exists: true,
        save: primary.data,
        recoveredFromBackup: false,
        corrupted: false,
      };
    }

    // 主档缺失或损坏 -> 自动回退 .bak
    const backup = tryReadJson(this.currentRunBakPath);
    if (backup.ok && isValidSaveEnvelope(backup.data)) {
      // 用有效备份自愈主文件（不覆盖 .bak）
      try {
        fs.mkdirSync(this.saveDir, { recursive: true });
        writeFileSynced(this.currentRunTmpPath, JSON.stringify(backup.data, null, 2));
        replaceFileAtomic(this.currentRunTmpPath, this.currentRunPath);
      } catch {
        // 自愈写盘失败不影响本次内存读档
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
      error: '主存档与备份文件均已损坏或格式无效',
    };
  }

  saveCurrentRun(saveData) {
    if (!isValidSaveEnvelope(saveData)) {
      return { ok: false, error: '无效的存档数据结构，拒绝写盘' };
    }
    try {
      writeJsonAtomic(this.currentRunPath, saveData, isValidSaveEnvelope);
      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : String(err),
      };
    }
  }

  clearCurrentRun() {
    try {
      fs.rmSync(this.currentRunPath, { force: true });
      fs.rmSync(this.currentRunBakPath, { force: true });
      fs.rmSync(this.currentRunTmpPath, { force: true });
      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : String(err),
      };
    }
  }

  loadRunHistory(limit = this.maxHistory) {
    const maxItems = Math.max(0, Math.min(this.maxHistory, Number(limit) || this.maxHistory));
    const primary = tryReadJson(this.historyPath);
    if (primary.ok && Array.isArray(primary.data)) {
      return primary.data.slice(0, maxItems);
    }
    const backup = tryReadJson(this.historyBakPath);
    if (backup.ok && Array.isArray(backup.data)) {
      return backup.data.slice(0, maxItems);
    }
    return [];
  }

  appendRunHistory(record) {
    if (!isPlainObject(record) || typeof record.id !== 'string' || !record.id.trim()) {
      return { ok: false, error: '无效的历史战绩记录' };
    }
    try {
      const existing = this.loadRunHistory(this.maxHistory);
      const deduped = existing.filter((item) => item && item.id !== record.id);
      const next = [record, ...deduped].slice(0, this.maxHistory);
      writeJsonAtomic(this.historyPath, next, Array.isArray);
      return { ok: true, count: next.length };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : String(err),
      };
    }
  }
}

module.exports = {
  SaveService,
  assertValidAccountId,
  ACCOUNT_ID_REGEX,
  MAX_HISTORY_RECORDS,
};
