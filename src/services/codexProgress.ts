/**
 * 《废土图鉴》本地历程统计（发现/击杀/获取次数）
 * 图鉴本身始终完整开放浏览全部内容；历程数据用于展示通缉令「已击毙 ×N」红章、
 * 终端击杀统计与手札亲历标记。
 */
import { useSyncExternalStore } from 'react';

export interface CodexProgress {
  cardsSeen: Record<string, number>;
  enemiesEncountered: Record<string, number>;
  enemiesKilled: Record<string, number>;
  relicsSeen: Record<string, number>;
  eventsSeen: Record<string, number>;
}

const STORAGE_KEY = 'wasteland.codex.progress.v1';

const EMPTY_PROGRESS: CodexProgress = {
  cardsSeen: {},
  enemiesEncountered: {},
  enemiesKilled: {},
  relicsSeen: {},
  eventsSeen: {},
};

function loadProgress(): CodexProgress {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(STORAGE_KEY) : null;
    if (!raw) return EMPTY_PROGRESS;
    const parsed = JSON.parse(raw) as Partial<CodexProgress>;
    return {
      cardsSeen: parsed.cardsSeen ?? {},
      enemiesEncountered: parsed.enemiesEncountered ?? {},
      enemiesKilled: parsed.enemiesKilled ?? {},
      relicsSeen: parsed.relicsSeen ?? {},
      eventsSeen: parsed.eventsSeen ?? {},
    };
  } catch {
    return EMPTY_PROGRESS;
  }
}

let state: CodexProgress = loadProgress();
const listeners = new Set<() => void>();

function commit(next: CodexProgress) {
  state = next;
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    }
  } catch {
    // 忽略受限存储
  }
  listeners.forEach((l) => l());
}

export const codexProgressStore = {
  get(): CodexProgress {
    return state;
  },
  subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  recordCards(cardIds: string[]) {
    if (cardIds.length === 0) return;
    let changed = false;
    const nextMap = { ...state.cardsSeen };
    for (const id of cardIds) {
      if (!nextMap[id]) {
        nextMap[id] = 1;
        changed = true;
      }
    }
    if (changed) commit({ ...state, cardsSeen: nextMap });
  },
  recordRelics(relicIds: string[]) {
    if (relicIds.length === 0) return;
    let changed = false;
    const nextMap = { ...state.relicsSeen };
    for (const id of relicIds) {
      if (!nextMap[id]) {
        nextMap[id] = 1;
        changed = true;
      }
    }
    if (changed) commit({ ...state, relicsSeen: nextMap });
  },
  recordEnemyEncounter(templateIds: string[]) {
    if (templateIds.length === 0) return;
    const nextMap = { ...state.enemiesEncountered };
    for (const id of templateIds) {
      nextMap[id] = (nextMap[id] ?? 0) + 1;
    }
    commit({ ...state, enemiesEncountered: nextMap });
  },
  recordEnemyKills(templateIds: string[]) {
    if (templateIds.length === 0) return;
    const nextKills = { ...state.enemiesKilled };
    const nextSeen = { ...state.enemiesEncountered };
    for (const id of templateIds) {
      nextKills[id] = (nextKills[id] ?? 0) + 1;
      if (!nextSeen[id]) nextSeen[id] = 1;
    }
    commit({ ...state, enemiesKilled: nextKills, enemiesEncountered: nextSeen });
  },
  recordEvent(eventId: string) {
    if (!eventId) return;
    const nextMap = { ...state.eventsSeen };
    nextMap[eventId] = (nextMap[eventId] ?? 0) + 1;
    commit({ ...state, eventsSeen: nextMap });
  },
};

export function useCodexProgress(): CodexProgress {
  return useSyncExternalStore(
    codexProgressStore.subscribe,
    codexProgressStore.get,
    codexProgressStore.get,
  );
}
