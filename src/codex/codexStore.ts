/**
 * 《废土图鉴》实时响应式数据源（含 Vite HMR 实时热更新）
 *
 * 任何时候修改 src/data/cards.ts、enemies.ts、relics.ts、events.ts、constants.ts、artManifest.ts，
 * 图鉴会自动重建索引并就地刷新当前页面，不丢失当前浏览位置。
 */
import { useSyncExternalStore } from 'react';
import { ART_MANIFEST } from '../data/artManifest';
import { buildCodexIndex, type CodexIndex } from './codexIndex';

export interface CodexAuditReport {
  totalEntries: number;
  cardCount: number;
  enemyCount: number;
  relicCount: number;
  eventCount: number;
  cardsWithArt: number;
  missingArtIds: string[];
  brokenEncounterEnemyIds: string[];
  brokenEventCardIds: string[];
}

let snapshot: CodexIndex = buildCodexIndex();
let revision = 1;
const listeners = new Set<() => void>();

function notify() {
  revision += 1;
  listeners.forEach((l) => l());
}

export function refreshCodexIndex(): CodexIndex {
  snapshot = buildCodexIndex();
  notify();
  return snapshot;
}

export const codexStore = {
  get(): CodexIndex {
    return snapshot;
  },
  getRevision(): number {
    return revision;
  },
  subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
};

export function useCodex(): CodexIndex {
  return useSyncExternalStore(codexStore.subscribe, codexStore.get, codexStore.get);
}

/** 对当前游戏数据做一次只读体检，确认图鉴与策划表零断链 */
export function auditCodex(index: CodexIndex = snapshot): CodexAuditReport {
  const missingArtIds: string[] = [];
  let cardsWithArt = 0;

  for (const card of index.cards) {
    if (!card.def.artId) continue;
    if (ART_MANIFEST[card.def.artId]) {
      cardsWithArt += 1;
    } else if (!missingArtIds.includes(card.def.artId)) {
      missingArtIds.push(card.def.artId);
    }
  }

  const brokenEncounterEnemyIds: string[] = [];
  for (const enemy of index.enemies) {
    for (const enc of enemy.encounters) {
      for (const eid of enc.enemyIds) {
        if (!index.enemyById[eid] && !brokenEncounterEnemyIds.includes(eid)) {
          brokenEncounterEnemyIds.push(eid);
        }
      }
    }
  }

  const brokenEventCardIds: string[] = [];
  for (const ev of index.events) {
    for (const cid of ev.linkedCardIds) {
      if (!index.cardById[cid] && !brokenEventCardIds.includes(cid)) {
        brokenEventCardIds.push(cid);
      }
    }
  }

  return {
    totalEntries:
      index.cards.length + index.enemies.length + index.relics.length + index.events.length,
    cardCount: index.cards.length,
    enemyCount: index.enemies.length,
    relicCount: index.relics.length,
    eventCount: index.events.length,
    cardsWithArt,
    missingArtIds,
    brokenEncounterEnemyIds,
    brokenEventCardIds,
  };
}

// Vite 开发环境实时热更新：只要策划表任意文件改动，自动无刷新重建图鉴索引
if (import.meta.hot) {
  import.meta.hot.accept(
    [
      '../data/cards.ts',
      '../data/enemies.ts',
      '../data/relics.ts',
      '../data/events.ts',
      '../data/constants.ts',
      '../data/artManifest.ts',
      './codexIndex.ts',
      './glossary.ts',
    ],
    () => {
      refreshCodexIndex();
    },
  );
}
