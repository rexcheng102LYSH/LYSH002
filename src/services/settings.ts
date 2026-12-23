/**
 * 玩家本地设置（声音 / 护眼减弱动效 / 快速战斗模式），持久化到 localStorage。
 * Electron 下 localStorage 会保存到 userData，重启后保留。
 */
import { useSyncExternalStore } from 'react';

export interface GameSettings {
  soundEnabled: boolean;
  reduceMotion: boolean;
  fastCombatMode: boolean;
}

const STORAGE_KEY = 'wasteland.settings.v1';

const DEFAULT_SETTINGS: GameSettings = {
  soundEnabled: true,
  reduceMotion: false,
  fastCombatMode: false,
};

function load(): GameSettings {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(STORAGE_KEY) : null;
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<GameSettings>;
    return {
      soundEnabled: parsed.soundEnabled ?? DEFAULT_SETTINGS.soundEnabled,
      reduceMotion: parsed.reduceMotion ?? DEFAULT_SETTINGS.reduceMotion,
      fastCombatMode: parsed.fastCombatMode ?? DEFAULT_SETTINGS.fastCombatMode,
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

let current: GameSettings = load();
const listeners = new Set<() => void>();

export const settingsStore = {
  get(): GameSettings {
    return current;
  },
  update(patch: Partial<GameSettings>) {
    current = { ...current, ...patch };
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(current));
    } catch {
      // 存储不可用时仅在内存中生效
    }
    listeners.forEach((l) => l());
  },
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
};

export function useSettings(): GameSettings {
  return useSyncExternalStore(settingsStore.subscribe, settingsStore.get, settingsStore.get);
}
