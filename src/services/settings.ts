/**
 * 玩家本地设置（美术风格 / 声音 / 动效），持久化到 localStorage。
 * Electron 下 localStorage 会保存到 userData，重启后保留。
 */
import { useSyncExternalStore } from 'react';

export type ArtStyle = 'dossier' | 'terminal' | 'journal';

export interface GameSettings {
  artStyle: ArtStyle;
  soundEnabled: boolean;
  reduceMotion: boolean;
}

export const ART_STYLE_OPTIONS: { id: ArtStyle; name: string; subtitle: string }[] = [
  { id: 'dossier', name: '荒原赏金档案柜', subtitle: '通缉令 · 软木板 · 证物袋 · 剪报' },
  { id: 'terminal', name: '避难所废土终端', subtitle: '琥珀 CRT · 扫描线 · 线框雷达' },
  { id: 'journal', name: '枪手旅途手札', subtitle: '皮革手札 · 素描 · 手写批注' },
];

const STORAGE_KEY = 'wasteland.settings.v1';

const DEFAULT_SETTINGS: GameSettings = {
  artStyle: 'dossier',
  soundEnabled: true,
  reduceMotion: false,
};

function load(): GameSettings {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(STORAGE_KEY) : null;
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<GameSettings>;
    const artStyle = ART_STYLE_OPTIONS.some((o) => o.id === parsed.artStyle)
      ? (parsed.artStyle as ArtStyle)
      : DEFAULT_SETTINGS.artStyle;
    return {
      artStyle,
      soundEnabled: parsed.soundEnabled ?? DEFAULT_SETTINGS.soundEnabled,
      reduceMotion: parsed.reduceMotion ?? DEFAULT_SETTINGS.reduceMotion,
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
