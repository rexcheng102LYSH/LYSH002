/**
 * 《wasteland》纯 TypeScript 存档编解码与水合层（零 React / DOM / Node IO 依赖）
 * 严格遵循《杀戮尖塔》房间边界自动存档协议：
 * - 卡牌存轻量配方 { uid, id, upgraded }，读档按最新 CARD_CATALOG 水合并重算升级；
 * - 遗物与事件仅存 ID，彻底规避函数无法 JSON 序列化的问题，并支持缺 ID 容错；
 * - 战斗不存中途 CombatState，仅存 combatEntry，读档按相同 combatSeed 精准重建第 1 回合。
 */
import { CARD_CATALOG, upgradeCard } from '../data/cards';
import { ENEMY_TEMPLATES } from '../data/enemies';
import { WASTELAND_EVENTS } from '../data/events';
import { RELIC_CATALOG } from '../data/relics';
import { createCombatState } from './combatEngine';
import type {
  CardDefinition,
  CardInstance,
  CardRewardOffer,
  CombatEntryMeta,
  CombatState,
  EnemyTier,
  GameMap,
  MapNode,
  RelicDefinition,
  RewardState,
  RunScreen,
  RunState,
  ShopCardItem,
  ShopRelicItem,
  ShopState,
  WastelandEvent,
} from './types';

export const SAVE_SCHEMA_VERSION = 1 as const;
export const DEFAULT_GAME_VERSION = 'v0.1.2-alpha.1';

export type SaveType = 'RUN_START' | 'ENTER_ROOM' | 'POST_COMBAT' | 'LEAVE_ROOM';
export type RunOutcome = 'victory' | 'defeat' | 'abandoned';
export type ActiveRunScreen = 'map' | 'combat' | 'reward' | 'shop' | 'campfire' | 'event';

const ACTIVE_RUN_SCREENS: ReadonlySet<string> = new Set<ActiveRunScreen>([
  'map',
  'combat',
  'reward',
  'shop',
  'campfire',
  'event',
]);

export interface SerializedCardRecipe {
  uid: string;
  id: string;
  upgraded: boolean;
}

export interface SerializedCardRewardOffer {
  id: string;
  claimed: boolean;
  cardIds: string[];
}

export interface SerializedRewardState {
  sourceTier: EnemyTier;
  gold: number;
  goldClaimed: boolean;
  cardOffers: SerializedCardRewardOffer[];
  relicOfferId: string | null;
  relicClaimed: boolean;
}

export interface SerializedShopCardItem {
  id: string;
  cardId: string;
  price: number;
  sold: boolean;
}

export interface SerializedShopRelicItem {
  id: string;
  relicId: string;
  price: number;
  sold: boolean;
}

export interface SerializedShopState {
  bulletPrice: number;
  bulletStock: number;
  bulletMaxStock: number;
  cards: SerializedShopCardItem[];
  relics: SerializedShopRelicItem[];
  removeCost: number;
  removeUsed: boolean;
}

export interface SaveSummary {
  savedAt: number;
  saveType: SaveType;
  screen: ActiveRunScreen;
  sceneLabel: string;
  floor: number;
  hp: number;
  maxHp: number;
  dogHp: number;
  dogMaxHp: number;
  gold: number;
  bullets: number;
  deckCount: number;
  relicCount: number;
  seed: number;
}

export interface SerializedRunPayload {
  seed: number;
  rngCalls: number;
  screen: ActiveRunScreen;

  heroName: string;
  dogName: string;
  hp: number;
  maxHp: number;
  dogHp: number;
  dogMaxHp: number;
  gold: number;
  bullets: number;

  deck: SerializedCardRecipe[];
  relicIds: string[];
  cardRemoveCount: number;

  map: GameMap;
  currentNodeId: string | null;
  currentFloor: number;

  combatEntry: CombatEntryMeta | null;
  reward: SerializedRewardState | null;
  shop: SerializedShopState | null;
  activeEventId: string | null;
  eventOutcome: string | null;
  campfireDone: boolean;

  stats: RunState['stats'];
}

export interface SaveFileV1 {
  schemaVersion: 1;
  gameVersion: string;
  savedAt: number;
  saveType: SaveType;
  summary: SaveSummary;
  run: SerializedRunPayload;
}

export interface RunRecord {
  id: string;
  gameVersion: string;
  accountId: string;
  endedAt: number;
  outcome: RunOutcome;
  seed: number;
  floorReached: number;
  deckCardIds: string[];
  relicIds: string[];
  goldEnd: number;
  bulletsEnd: number;
  stats: RunState['stats'];
}

export interface MigrateSaveResult {
  ok: boolean;
  save?: SaveFileV1;
  warnings: string[];
  error?: string;
}

export interface HydrateRunResult {
  ok: boolean;
  run?: RunState;
  save?: SaveFileV1;
  warnings: string[];
  error?: string;
}

export type SaveTransitionDecision =
  | { kind: 'none' }
  | { kind: 'save'; saveType: SaveType }
  | { kind: 'end'; outcome: 'victory' | 'defeat' };

const RELIC_BY_ID: ReadonlyMap<string, RelicDefinition> = new Map(
  RELIC_CATALOG.map((r) => [r.id, r]),
);
const EVENT_BY_ID: ReadonlyMap<string, WastelandEvent> = new Map(
  WASTELAND_EVENTS.map((e) => [e.id, e]),
);

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function isActiveRunScreen(screen: RunScreen | string): screen is ActiveRunScreen {
  return ACTIVE_RUN_SCREENS.has(screen);
}

function cloneGameMap(map: GameMap): GameMap {
  const nodes: Record<string, MapNode> = {};
  for (const [id, node] of Object.entries(map.nodes)) {
    nodes[id] = {
      ...node,
      nextIds: [...node.nextIds],
      prevIds: [...node.prevIds],
    };
  }
  return {
    seed: map.seed,
    nodes,
    floors: map.floors.map((floor) => [...floor]),
    stats: {
      nonBossCount: map.stats.nonBossCount,
      countsByType: { ...map.stats.countsByType },
    },
  };
}

export function buildSceneLabel(
  screen: ActiveRunScreen,
  floor: number,
  combatEntry: CombatEntryMeta | null,
): string {
  switch (screen) {
    case 'map':
      return floor <= 0 ? '第一幕 · 荒原起点' : `第 ${floor} 层 · 大地图`;
    case 'combat': {
      const tierLabel =
        combatEntry?.encounterTier === 'boss'
          ? '首领战前'
          : combatEntry?.encounterTier === 'elite'
            ? '精英战前'
            : combatEntry?.encounterTier === 'strong'
              ? '强怪战前'
              : '遭遇战前';
      return `第 ${floor} 层 · ${tierLabel}`;
    }
    case 'reward':
      return `第 ${floor} 层 · 战利品结算`;
    case 'shop':
      return `第 ${floor} 层 · 废土小贩`;
    case 'campfire':
      return `第 ${floor} 层 · 荒野篝火`;
    case 'event':
      return `第 ${floor} 层 · 未知遭遇`;
  }
}

export function buildSaveSummary(
  payload: Pick<
    SerializedRunPayload,
    | 'screen'
    | 'currentFloor'
    | 'combatEntry'
    | 'hp'
    | 'maxHp'
    | 'dogHp'
    | 'dogMaxHp'
    | 'gold'
    | 'bullets'
    | 'seed'
  > & { deckCount: number; relicCount: number },
  saveType: SaveType,
  savedAt: number,
): SaveSummary {
  return {
    savedAt,
    saveType,
    screen: payload.screen,
    sceneLabel: buildSceneLabel(payload.screen, payload.currentFloor, payload.combatEntry),
    floor: payload.currentFloor,
    hp: payload.hp,
    maxHp: payload.maxHp,
    dogHp: payload.dogHp,
    dogMaxHp: payload.dogMaxHp,
    gold: payload.gold,
    bullets: payload.bullets,
    deckCount: payload.deckCount,
    relicCount: payload.relicCount,
    seed: payload.seed,
  };
}

/**
 * 依据《杀戮尖塔》房间边界矩阵，判定状态跃迁是否需要写盘或清档。
 * - 必存：RUN_START / ENTER_ROOM / POST_COMBAT / LEAVE_ROOM
 * - 必删并归档：victory / defeat
 * - 严格不存：战斗内出牌与回合切换、商店内买卖删牌、篝火休整/强化、事件选分支、战利品单次领取
 */
export function decideSaveTransition(
  prev: RunState | null,
  next: RunState | null,
): SaveTransitionDecision {
  if (!next || next === prev) {
    return { kind: 'none' };
  }

  if (prev === null) {
    if (next.screen === 'map') {
      return { kind: 'save', saveType: 'RUN_START' };
    }
    return { kind: 'none' };
  }

  if (next.screen === 'victory' && prev.screen !== 'victory') {
    return { kind: 'end', outcome: 'victory' };
  }

  if (next.screen === 'defeat' && prev.screen !== 'defeat') {
    return { kind: 'end', outcome: 'defeat' };
  }

  if (prev.screen === 'map' && isActiveRunScreen(next.screen) && next.screen !== 'map') {
    return { kind: 'save', saveType: 'ENTER_ROOM' };
  }

  if (prev.screen === 'combat' && next.screen === 'reward') {
    return { kind: 'save', saveType: 'POST_COMBAT' };
  }

  if (
    prev.screen !== 'map' &&
    prev.screen !== 'title' &&
    prev.screen !== 'victory' &&
    prev.screen !== 'defeat' &&
    next.screen === 'map'
  ) {
    return { kind: 'save', saveType: 'LEAVE_ROOM' };
  }

  return { kind: 'none' };
}

/**
 * 将当前进行中的 RunState 序列化为版本化 SaveFileV1（纯 JSON，无函数与冗余战斗过程对象）
 */
export function serializeRun(
  run: RunState,
  saveType: SaveType,
  options?: { gameVersion?: string; savedAt?: number },
): SaveFileV1 {
  if (!isActiveRunScreen(run.screen)) {
    throw new Error(`Cannot serialize run in non-active screen: ${run.screen}`);
  }

  if (run.screen === 'combat' && !run.combatEntry) {
    throw new Error('Cannot serialize combat screen without combatEntry metadata.');
  }

  const savedAt = options?.savedAt ?? Date.now();
  const gameVersion = options?.gameVersion ?? DEFAULT_GAME_VERSION;

  const deck: SerializedCardRecipe[] = run.deck.map((c) => ({
    uid: c.uid,
    id: c.id,
    upgraded: Boolean(c.upgraded),
  }));

  const relicIds = run.relics.map((r) => r.id);

  const combatEntry: CombatEntryMeta | null =
    run.screen === 'combat' && run.combatEntry
      ? {
          encounterTier: run.combatEntry.encounterTier,
          encounterName: run.combatEntry.encounterName,
          enemyTemplateIds: [...run.combatEntry.enemyTemplateIds],
          combatSeed: run.combatEntry.combatSeed,
        }
      : null;

  const reward: SerializedRewardState | null =
    run.screen === 'reward' && run.reward
      ? {
          sourceTier: run.reward.sourceTier,
          gold: run.reward.gold,
          goldClaimed: run.reward.goldClaimed,
          cardOffers: run.reward.cardOffers.map((offer) => ({
            id: offer.id,
            claimed: offer.claimed,
            cardIds: offer.cards.map((card) => card.id),
          })),
          relicOfferId: run.reward.relicOffer ? run.reward.relicOffer.id : null,
          relicClaimed: run.reward.relicClaimed,
        }
      : null;

  const shop: SerializedShopState | null =
    run.screen === 'shop' && run.shop
      ? {
          bulletPrice: run.shop.bulletPrice,
          bulletStock: run.shop.bulletStock,
          bulletMaxStock: run.shop.bulletMaxStock,
          cards: run.shop.cards.map((item) => ({
            id: item.id,
            cardId: item.card.id,
            price: item.price,
            sold: item.sold,
          })),
          relics: run.shop.relics.map((item) => ({
            id: item.id,
            relicId: item.relic.id,
            price: item.price,
            sold: item.sold,
          })),
          removeCost: run.shop.removeCost,
          removeUsed: run.shop.removeUsed,
        }
      : null;

  const activeEventId = run.screen === 'event' && run.activeEvent ? run.activeEvent.id : null;
  const eventOutcome = run.screen === 'event' ? run.eventOutcome : null;
  const campfireDone = run.screen === 'campfire' ? run.campfireDone : false;

  const payload: SerializedRunPayload = {
    seed: run.seed,
    rngCalls: run.rngCalls,
    screen: run.screen,

    heroName: run.heroName,
    dogName: run.dogName,
    hp: run.hp,
    maxHp: run.maxHp,
    dogHp: run.dogHp,
    dogMaxHp: run.dogMaxHp,
    gold: run.gold,
    bullets: run.bullets,

    deck,
    relicIds,
    cardRemoveCount: run.cardRemoveCount,

    map: cloneGameMap(run.map),
    currentNodeId: run.currentNodeId,
    currentFloor: run.currentFloor,

    combatEntry,
    reward,
    shop,
    activeEventId,
    eventOutcome,
    campfireDone,

    stats: { ...run.stats },
  };

  const summary = buildSaveSummary(
    {
      ...payload,
      deckCount: deck.length,
      relicCount: relicIds.length,
    },
    saveType,
    savedAt,
  );

  return {
    schemaVersion: SAVE_SCHEMA_VERSION,
    gameVersion,
    savedAt,
    saveType,
    summary,
    run: payload,
  };
}

function validateMapStructure(rawMap: unknown): rawMap is GameMap {
  if (!isPlainObject(rawMap)) return false;
  if (!isFiniteNumber(rawMap.seed)) return false;
  if (!isPlainObject(rawMap.nodes)) return false;
  if (!Array.isArray(rawMap.floors) || rawMap.floors.length === 0) return false;
  if (!isPlainObject(rawMap.stats) || !isPlainObject(rawMap.stats.countsByType)) return false;
  return true;
}

function isValidSaveType(value: unknown): value is SaveType {
  return (
    value === 'RUN_START' ||
    value === 'ENTER_ROOM' ||
    value === 'POST_COMBAT' ||
    value === 'LEAVE_ROOM'
  );
}

/**
 * 校验并迁移原始 JSON 到当前 SaveFileV1 结构（预留未来 v2/v3 升级入口）
 */
export function migrateSave(raw: unknown): MigrateSaveResult {
  const warnings: string[] = [];

  if (!isPlainObject(raw)) {
    return { ok: false, warnings, error: '存档文件内容不是有效的 JSON 对象' };
  }

  const version = raw.schemaVersion;
  if (!isFiniteNumber(version) || !Number.isInteger(version) || version < 1) {
    return { ok: false, warnings, error: '存档缺少有效的 schemaVersion 字段' };
  }

  if (version > SAVE_SCHEMA_VERSION) {
    return {
      ok: false,
      warnings,
      error: `存档格式版本（v${version}）高于当前游戏支持版本（v${SAVE_SCHEMA_VERSION}）`,
    };
  }

  const rawRun = raw.run;
  if (!isPlainObject(rawRun)) {
    return { ok: false, warnings, error: '存档缺少核心对局数据（run）' };
  }

  const screen = rawRun.screen;
  if (typeof screen !== 'string' || !isActiveRunScreen(screen)) {
    return { ok: false, warnings, error: `存档场景状态无效：${String(screen)}` };
  }

  if (
    !isFiniteNumber(rawRun.seed) ||
    !isFiniteNumber(rawRun.rngCalls) ||
    !isFiniteNumber(rawRun.hp) ||
    !isFiniteNumber(rawRun.maxHp) ||
    rawRun.maxHp <= 0 ||
    !isFiniteNumber(rawRun.dogHp) ||
    !isFiniteNumber(rawRun.dogMaxHp) ||
    rawRun.dogMaxHp <= 0 ||
    !isFiniteNumber(rawRun.gold) ||
    !isFiniteNumber(rawRun.bullets) ||
    !isFiniteNumber(rawRun.currentFloor)
  ) {
    return { ok: false, warnings, error: '存档核心数值字段缺失或已损坏' };
  }

  if (!Array.isArray(rawRun.deck) || !Array.isArray(rawRun.relicIds)) {
    return { ok: false, warnings, error: '存档牌库或遗物列表结构损坏' };
  }

  if (!validateMapStructure(rawRun.map)) {
    return { ok: false, warnings, error: '存档大地图拓扑结构损坏' };
  }

  const deck: SerializedCardRecipe[] = [];
  for (let i = 0; i < rawRun.deck.length; i++) {
    const item = rawRun.deck[i];
    if (!isPlainObject(item) || typeof item.id !== 'string' || !item.id.trim()) {
      warnings.push(`牌库第 ${i + 1} 条配方格式异常，已跳过`);
      continue;
    }
    deck.push({
      uid: typeof item.uid === 'string' && item.uid.trim() ? item.uid : `${item.id}_restored_${i + 1}`,
      id: item.id,
      upgraded: Boolean(item.upgraded),
    });
  }

  const relicIds = rawRun.relicIds.filter((id): id is string => typeof id === 'string' && id.trim().length > 0);
  const rawStats = isPlainObject(rawRun.stats) ? rawRun.stats : {};
  const stats: RunState['stats'] = {
    combatsWon: isFiniteNumber(rawStats.combatsWon) ? rawStats.combatsWon : 0,
    elitesDefeated: isFiniteNumber(rawStats.elitesDefeated) ? rawStats.elitesDefeated : 0,
    bulletsFired: isFiniteNumber(rawStats.bulletsFired) ? rawStats.bulletsFired : 0,
    dogStunCount: isFiniteNumber(rawStats.dogStunCount) ? rawStats.dogStunCount : 0,
    overflowDamageNegated: isFiniteNumber(rawStats.overflowDamageNegated)
      ? rawStats.overflowDamageNegated
      : 0,
  };

  let combatEntry: CombatEntryMeta | null = null;
  if (isPlainObject(rawRun.combatEntry)) {
    const ce = rawRun.combatEntry;
    if (
      (ce.encounterTier === 'weak' ||
        ce.encounterTier === 'strong' ||
        ce.encounterTier === 'elite' ||
        ce.encounterTier === 'boss') &&
      typeof ce.encounterName === 'string' &&
      Array.isArray(ce.enemyTemplateIds) &&
      isFiniteNumber(ce.combatSeed)
    ) {
      combatEntry = {
        encounterTier: ce.encounterTier,
        encounterName: ce.encounterName,
        enemyTemplateIds: ce.enemyTemplateIds.filter((id): id is string => typeof id === 'string'),
        combatSeed: ce.combatSeed,
      };
    }
  }

  const payload: SerializedRunPayload = {
    seed: rawRun.seed,
    rngCalls: Math.max(0, Math.floor(rawRun.rngCalls)),
    screen,
    heroName: typeof rawRun.heroName === 'string' && rawRun.heroName ? rawRun.heroName : '荒原女枪手',
    dogName: typeof rawRun.dogName === 'string' && rawRun.dogName ? rawRun.dogName : '阿拉斯加',
    hp: Math.max(1, Math.min(rawRun.maxHp, rawRun.hp)),
    maxHp: rawRun.maxHp,
    dogHp: Math.max(0, Math.min(rawRun.dogMaxHp, rawRun.dogHp)),
    dogMaxHp: rawRun.dogMaxHp,
    gold: Math.max(0, rawRun.gold),
    bullets: Math.max(0, rawRun.bullets),
    deck,
    relicIds,
    cardRemoveCount: isFiniteNumber(rawRun.cardRemoveCount) ? Math.max(0, rawRun.cardRemoveCount) : 0,
    map: cloneGameMap(rawRun.map),
    currentNodeId: typeof rawRun.currentNodeId === 'string' ? rawRun.currentNodeId : null,
    currentFloor: Math.max(0, rawRun.currentFloor),
    combatEntry,
    reward: isPlainObject(rawRun.reward) ? (rawRun.reward as unknown as SerializedRewardState) : null,
    shop: isPlainObject(rawRun.shop) ? (rawRun.shop as unknown as SerializedShopState) : null,
    activeEventId: typeof rawRun.activeEventId === 'string' ? rawRun.activeEventId : null,
    eventOutcome: typeof rawRun.eventOutcome === 'string' ? rawRun.eventOutcome : null,
    campfireDone: Boolean(rawRun.campfireDone),
    stats,
  };

  const savedAt = isFiniteNumber(raw.savedAt) ? raw.savedAt : Date.now();
  const saveType: SaveType = isValidSaveType(raw.saveType) ? raw.saveType : 'ENTER_ROOM';
  const gameVersion =
    typeof raw.gameVersion === 'string' && raw.gameVersion.trim()
      ? raw.gameVersion
      : DEFAULT_GAME_VERSION;

  const summary = buildSaveSummary(
    {
      ...payload,
      deckCount: payload.deck.length,
      relicCount: payload.relicIds.length,
    },
    saveType,
    savedAt,
  );

  const migrated: SaveFileV1 = {
    schemaVersion: SAVE_SCHEMA_VERSION,
    gameVersion,
    savedAt,
    saveType,
    summary,
    run: payload,
  };

  return { ok: true, save: migrated, warnings };
}

function hydrateDeck(recipes: SerializedCardRecipe[], warnings: string[]): CardInstance[] {
  const usedUids = new Set<string>();
  const deck: CardInstance[] = [];

  for (let i = 0; i < recipes.length; i++) {
    const recipe = recipes[i];
    const base = CARD_CATALOG[recipe.id];
    if (!base) {
      warnings.push(`牌库中存在已下线或未知卡牌「${recipe.id}」，已自动忽略`);
      continue;
    }

    let uid = recipe.uid || `${recipe.id}_loaded_${i + 1}`;
    while (usedUids.has(uid)) {
      uid = `${uid}_${i + 1}`;
    }
    usedUids.add(uid);

    const inst: CardInstance = {
      ...base,
      uid,
    };
    deck.push(recipe.upgraded ? upgradeCard(inst) : inst);
  }

  return deck;
}

function hydrateRelics(relicIds: string[], warnings: string[]): RelicDefinition[] {
  const seen = new Set<string>();
  const relics: RelicDefinition[] = [];

  for (const id of relicIds) {
    if (seen.has(id)) continue;
    const found = RELIC_BY_ID.get(id);
    if (!found) {
      warnings.push(`遗物「${id}」不存在或已下线，已自动跳过`);
      continue;
    }
    seen.add(id);
    relics.push(found);
  }

  return relics;
}

function hydrateReward(raw: SerializedRewardState, warnings: string[]): RewardState | null {
  if (!Array.isArray(raw.cardOffers) || !isFiniteNumber(raw.gold)) {
    warnings.push('战利品数据结构不完整，已安全退回大地图');
    return null;
  }

  const cardOffers: CardRewardOffer[] = [];
  for (const offer of raw.cardOffers) {
    if (!isPlainObject(offer) || typeof offer.id !== 'string' || !Array.isArray(offer.cardIds)) {
      warnings.push('某条战利品选牌数据损坏，已跳过');
      continue;
    }
    const cards: CardDefinition[] = [];
    for (const cardId of offer.cardIds) {
      const def = CARD_CATALOG[cardId];
      if (!def) {
        warnings.push(`战利品中存在已下线卡牌「${cardId}」，已自动跳过`);
        continue;
      }
      cards.push(def);
    }
    if (cards.length > 0 || offer.claimed) {
      cardOffers.push({
        id: offer.id,
        claimed: Boolean(offer.claimed),
        cards,
      });
    }
  }

  let relicOffer: RelicDefinition | null = null;
  if (raw.relicOfferId) {
    const foundRelic = RELIC_BY_ID.get(raw.relicOfferId);
    if (foundRelic) {
      relicOffer = foundRelic;
    } else {
      warnings.push(`战利品遗物「${raw.relicOfferId}」不存在，已自动跳过`);
    }
  }

  return {
    sourceTier:
      raw.sourceTier === 'weak' ||
      raw.sourceTier === 'strong' ||
      raw.sourceTier === 'elite' ||
      raw.sourceTier === 'boss'
        ? raw.sourceTier
        : 'weak',
    gold: Math.max(0, raw.gold),
    goldClaimed: Boolean(raw.goldClaimed),
    cardOffers,
    relicOffer,
    relicClaimed: Boolean(raw.relicClaimed),
  };
}

function hydrateShop(raw: SerializedShopState, warnings: string[]): ShopState | null {
  if (
    !isFiniteNumber(raw.bulletPrice) ||
    !isFiniteNumber(raw.bulletStock) ||
    !isFiniteNumber(raw.bulletMaxStock) ||
    !isFiniteNumber(raw.removeCost) ||
    !Array.isArray(raw.cards) ||
    !Array.isArray(raw.relics)
  ) {
    warnings.push('小贩商店货架数据不完整，已安全退回大地图');
    return null;
  }

  const cards: ShopCardItem[] = [];
  for (const item of raw.cards) {
    if (!isPlainObject(item) || typeof item.cardId !== 'string' || !isFiniteNumber(item.price)) {
      continue;
    }
    const def = CARD_CATALOG[item.cardId];
    if (!def) {
      warnings.push(`商店商品卡牌「${item.cardId}」已下线，已从货架移除`);
      continue;
    }
    cards.push({
      id: typeof item.id === 'string' ? item.id : `shop_card_${cards.length}_${def.id}`,
      card: def,
      price: Math.max(0, item.price),
      sold: Boolean(item.sold),
    });
  }

  const relics: ShopRelicItem[] = [];
  for (const item of raw.relics) {
    if (!isPlainObject(item) || typeof item.relicId !== 'string' || !isFiniteNumber(item.price)) {
      continue;
    }
    const def = RELIC_BY_ID.get(item.relicId);
    if (!def) {
      warnings.push(`商店商品遗物「${item.relicId}」已下线，已从货架移除`);
      continue;
    }
    relics.push({
      id: typeof item.id === 'string' ? item.id : `shop_relic_${relics.length}_${def.id}`,
      relic: def,
      price: Math.max(0, item.price),
      sold: Boolean(item.sold),
    });
  }

  return {
    bulletPrice: Math.max(1, raw.bulletPrice),
    bulletStock: Math.max(0, raw.bulletStock),
    bulletMaxStock: Math.max(raw.bulletStock, raw.bulletMaxStock),
    cards,
    relics,
    removeCost: Math.max(0, raw.removeCost),
    removeUsed: Boolean(raw.removeUsed),
  };
}

/**
 * 将 SaveFileV1（或任意原始反序列化对象）水合还原为可立即运行的 RunState
 */
export function hydrateRun(raw: unknown): HydrateRunResult {
  const migrated = migrateSave(raw);
  if (!migrated.ok || !migrated.save) {
    return {
      ok: false,
      warnings: migrated.warnings,
      error: migrated.error ?? '存档解析失败',
    };
  }

  const warnings = [...migrated.warnings];
  const save = migrated.save;
  const payload = save.run;

  const deck = hydrateDeck(payload.deck, warnings);
  const relics = hydrateRelics(payload.relicIds, warnings);
  const map = cloneGameMap(payload.map);

  let currentNodeId = payload.currentNodeId;
  if (currentNodeId !== null && !map.nodes[currentNodeId]) {
    warnings.push(`当前地图节点「${currentNodeId}」不存在，已重置节点指针`);
    currentNodeId = null;
  }

  let screen: ActiveRunScreen = payload.screen;
  let combat: CombatState | null = null;
  let combatEntry: CombatEntryMeta | null = null;
  let reward: RewardState | null = null;
  let shop: ShopState | null = null;
  let activeEvent: WastelandEvent | null = null;
  let eventOutcome: string | null = null;
  let campfireDone = false;

  if (screen === 'combat') {
    if (!payload.combatEntry) {
      warnings.push('战斗存档缺少入口元数据，已安全回退至大地图');
      screen = 'map';
    } else {
      const validEnemyIds = payload.combatEntry.enemyTemplateIds.filter((id) => {
        if (ENEMY_TEMPLATES[id]) return true;
        warnings.push(`敌人模板「${id}」已下线，已自动跳过`);
        return false;
      });

      if (validEnemyIds.length === 0) {
        warnings.push('本场战斗敌人模板全部失效，已安全回退至大地图');
        screen = 'map';
      } else {
        combatEntry = {
          encounterTier: payload.combatEntry.encounterTier,
          encounterName: payload.combatEntry.encounterName,
          enemyTemplateIds: validEnemyIds,
          combatSeed: payload.combatEntry.combatSeed,
        };
        combat = createCombatState({
          encounterTier: combatEntry.encounterTier,
          encounterName: combatEntry.encounterName,
          enemyTemplateIds: combatEntry.enemyTemplateIds,
          playerHp: payload.hp,
          playerMaxHp: payload.maxHp,
          dogHp: payload.dogMaxHp, // 与 enterMapNode 一致：每场战斗开始阿拉斯加满血上阵
          dogMaxHp: payload.dogMaxHp,
          bullets: payload.bullets,
          deck,
          relicIds: relics.map((r) => r.id),
          seed: combatEntry.combatSeed,
        });
      }
    }
  } else if (screen === 'reward') {
    if (!payload.reward) {
      warnings.push('缺少战利品存档数据，已安全回退至大地图');
      screen = 'map';
    } else {
      reward = hydrateReward(payload.reward, warnings);
      if (!reward) {
        screen = 'map';
      }
    }
  } else if (screen === 'shop') {
    if (!payload.shop) {
      warnings.push('缺少小贩货架存档数据，已安全回退至大地图');
      screen = 'map';
    } else {
      shop = hydrateShop(payload.shop, warnings);
      if (!shop) {
        screen = 'map';
      }
    }
  } else if (screen === 'campfire') {
    campfireDone = payload.campfireDone;
  } else if (screen === 'event') {
    if (!payload.activeEventId) {
      warnings.push('缺少事件 ID，已安全回退至大地图');
      screen = 'map';
    } else {
      const foundEvent = EVENT_BY_ID.get(payload.activeEventId);
      if (!foundEvent) {
        warnings.push(`随机事件「${payload.activeEventId}」已下线，已安全回退至大地图`);
        screen = 'map';
      } else {
        activeEvent = foundEvent;
        eventOutcome = payload.eventOutcome;
      }
    }
  }

  const run: RunState = {
    seed: payload.seed,
    rngCalls: payload.rngCalls,
    screen,

    heroName: payload.heroName,
    dogName: payload.dogName,
    hp: payload.hp,
    maxHp: payload.maxHp,
    dogHp: payload.dogHp,
    dogMaxHp: payload.dogMaxHp,
    gold: payload.gold,
    bullets: payload.bullets,

    deck,
    relics,
    cardRemoveCount: payload.cardRemoveCount,

    map,
    currentNodeId,
    currentFloor: payload.currentFloor,

    combat,
    combatEntry,
    reward,
    shop,
    activeEvent,
    eventOutcome,
    campfireDone,

    stats: { ...payload.stats },
  };

  return {
    ok: true,
    run,
    save,
    warnings,
  };
}

/**
 * 结束一局（通关 / 阵亡 / 放弃）时生成标准化历史战绩条目（供 run-history.json 与未来 Steam 统计复用）
 */
export function createRunRecord(
  run: RunState,
  outcome: RunOutcome,
  options?: { accountId?: string; gameVersion?: string; endedAt?: number },
): RunRecord {
  const endedAt = options?.endedAt ?? Date.now();
  const accountId = options?.accountId ?? 'local';
  const gameVersion = options?.gameVersion ?? DEFAULT_GAME_VERSION;

  return {
    id: `run_${endedAt}_${run.seed}_${outcome}`,
    gameVersion,
    accountId,
    endedAt,
    outcome,
    seed: run.seed,
    floorReached: run.currentFloor,
    deckCardIds: run.deck.map((c) => c.id),
    relicIds: run.relics.map((r) => r.id),
    goldEnd: run.gold,
    bulletsEnd: run.bullets,
    stats: { ...run.stats },
  };
}
