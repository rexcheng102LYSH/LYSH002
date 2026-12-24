/**
 * 《废土图鉴》索引构建器（纯 TypeScript，零 React / DOM 依赖）
 *
 * 核心原则：图鉴不保存任何内容副本。所有条目都在运行时从 src/data/* 推导，
 * 策划修改卡牌 / 敌人 / 遗物 / 事件 / 常量后，图鉴自动同步（开发模式下随 Vite HMR 即时刷新）。
 */
import { CARD_CATALOG, createStarterDeck, REWARDABLE_CARDS, upgradeCard } from '../data/cards';
import { GAME_CONSTANTS as K } from '../data/constants';
import { ENCOUNTERS, ENEMY_TEMPLATES, type EncounterDefinition } from '../data/enemies';
import { WASTELAND_EVENTS } from '../data/events';
import { RELIC_CATALOG } from '../data/relics';
import { createNewRun } from '../engine/runEngine';
import type {
  CardDefinition,
  EnemyIntent,
  EnemyTemplate,
  EnemyTier,
  RelicDefinition,
  RunState,
  WastelandEvent,
} from '../engine/types';

export type CodexTab = 'cards' | 'enemies' | 'relics' | 'events' | 'rules';

export interface CodexSource {
  kind: 'starter' | 'reward' | 'shop' | 'event' | 'elite';
  label: string;
  refId?: string;
}

export interface CardEntry {
  id: string;
  def: CardDefinition;
  upgraded: CardDefinition | null;
  starterCount: number;
  sources: CodexSource[];
  keywords: string[];
  relatedRelicIds: string[];
  searchText: string;
}

export interface EncounterRef {
  id: string;
  name: string;
  tier: EnemyTier;
  enemyIds: string[];
  goldMin: number;
  goldMax: number;
}

export interface EnemyEntry {
  id: string;
  def: EnemyTemplate;
  encounters: EncounterRef[];
  appearance: string;
  reward: string;
  maxHit: number;
  cycleDamage: number;
  cycleLength: number;
  hasStrengthGain: boolean;
  searchText: string;
}

export interface RelicEntry {
  id: string;
  def: RelicDefinition;
  trigger: string;
  relatedCardIds: string[];
  sources: CodexSource[];
  searchText: string;
}

export interface StatDelta {
  key: 'hp' | 'maxHp' | 'dogHp' | 'dogMaxHp' | 'gold' | 'bullets';
  label: string;
  delta: number;
}

export interface EventChoiceEntry {
  id: string;
  label: string;
  hint: string;
  condition: string | null;
  deltas: StatDelta[];
  addedCardIds: string[];
  removedCardCount: number;
  addedRelicIds: string[];
  outcomeText: string | null;
}

export interface EventEntry {
  id: string;
  def: WastelandEvent;
  choices: EventChoiceEntry[];
  linkedCardIds: string[];
  linkedRelicIds: string[];
  searchText: string;
}

export interface CodexIndex {
  cards: CardEntry[];
  enemies: EnemyEntry[];
  relics: RelicEntry[];
  events: EventEntry[];
  cardById: Record<string, CardEntry>;
  enemyById: Record<string, EnemyEntry>;
  relicById: Record<string, RelicEntry>;
  eventById: Record<string, EventEntry>;
  builtAt: number;
}

export const CARD_TYPE_LABEL: Record<CardDefinition['type'], string> = {
  attack: '攻击',
  skill: '技能',
  power: '能力',
};

export const CARD_RARITY_LABEL: Record<CardDefinition['rarity'], string> = {
  starter: '初始',
  common: '普通',
  uncommon: '罕见',
  rare: '稀有',
};

export const CARD_TARGET_LABEL: Record<CardDefinition['target'], string> = {
  single_enemy: '单体敌人',
  all_enemies: '全体敌人',
  self: '自身',
};

export const ENEMY_TIER_LABEL: Record<EnemyTier, string> = {
  weak: '弱怪',
  strong: '强怪',
  elite: '精英',
  boss: '首领',
};

export const RELIC_RARITY_LABEL: Record<RelicDefinition['rarity'], string> = {
  starter: '初始',
  common: '普通',
  uncommon: '罕见',
  rare: '稀有',
  boss: '首领',
};

export const INTENT_LABEL: Record<EnemyIntent['type'], string> = {
  attack: '攻击',
  multi_attack: '连击',
  defend: '防御',
  attack_defend: '攻防',
  buff: '强化',
  debuff: '削弱',
};

const RARITY_ORDER: Record<CardDefinition['rarity'], number> = { starter: 0, common: 1, uncommon: 2, rare: 3 };
const TIER_ORDER: Record<EnemyTier, number> = { weak: 0, strong: 1, elite: 2, boss: 3 };

/** 卡牌数值字段（供图鉴展示与升级对比） */
export const CARD_STAT_FIELDS: { key: keyof CardDefinition; label: string }[] = [
  { key: 'cost', label: '费用' },
  { key: 'damage', label: '伤害' },
  { key: 'hits', label: '段数' },
  { key: 'block', label: '格挡' },
  { key: 'draw', label: '抽牌' },
  { key: 'gainEnergy', label: '回复费用' },
  { key: 'gainBullets', label: '获得子弹' },
  { key: 'bulletCost', label: '消耗子弹' },
  { key: 'healDog', label: '狗回复' },
  { key: 'applyVulnerable', label: '施加易伤' },
  { key: 'applyWeak', label: '施加虚弱' },
  { key: 'gainStrength', label: '获得力量' },
  { key: 'bonusDamageIfDogAlive', label: '狗存活追加' },
  { key: 'returnToHand', label: '打出回手' },
];

export function getUpgradedCard(def: CardDefinition): CardDefinition | null {
  if (!def.upgradeDelta) return null;
  const { uid: _uid, ...rest } = upgradeCard({ ...def, uid: 'codex-preview' });
  void _uid;
  return rest;
}

/** 格式化单条敌人意图为简明文本 */
export function formatIntentSummary(intent: EnemyIntent): string {
  const parts: string[] = [];
  if (intent.damage !== undefined) {
    parts.push(intent.hits && intent.hits > 1 ? `攻击 ${intent.damage} × ${intent.hits}` : `攻击 ${intent.damage}`);
  }
  if (intent.block) parts.push(`格挡 +${intent.block}`);
  if (intent.strengthGain) parts.push(`力量 +${intent.strengthGain}`);
  if (intent.applyVulnerable) parts.push(`施加 ${intent.applyVulnerable} 层易伤`);
  if (intent.applyWeak) parts.push(`施加 ${intent.applyWeak} 层虚弱`);
  return parts.join(' · ') || intent.label;
}

/** 根据敌人真实面板与遭遇特征自动推荐克制卡牌（纯推导，无硬编码） */
export function recommendCounterCards(enemy: EnemyEntry, cards: CardEntry[]): CardEntry[] {
  const hasMultiEnemy = enemy.encounters.some((e) => e.enemyIds.length > 1);
  const scored = cards.map((card) => {
    let score = 0;
    const d = card.def;
    const totalDmg = (d.damage ?? 0) * (d.hits ?? 1) + (d.bonusDamageIfDogAlive ?? 0);
    if (enemy.def.maxHp >= 90 && totalDmg >= 50) score += 5;
    if (enemy.maxHit >= 24 && (d.block ?? 0) >= 12) score += 4;
    if (enemy.maxHit >= 20 && (d.applyWeak ?? 0) > 0) score += 4;
    if (hasMultiEnemy && d.target === 'all_enemies') score += 4;
    if (enemy.hasStrengthGain && totalDmg >= 60) score += 3;
    if (d.applyVulnerable && enemy.def.maxHp >= 60) score += 2;
    if (d.healDog && enemy.maxHit >= 14) score += 2;
    return { card, score };
  });
  return scored
    .filter((s) => s.score > 0)
    .sort((a, b) => b.score - a.score || (b.card.def.damage ?? 0) - (a.card.def.damage ?? 0))
    .slice(0, 3)
    .map((s) => s.card);
}

function cardKeywords(c: CardDefinition): string[] {
  const out: string[] = [];
  if (c.innate) out.push('innate');
  if (c.retain) out.push('retain');
  if (c.returnToHand || c.upgradeDelta?.returnToHand) out.push('return_to_hand');
  if (c.exhaust) out.push('exhaust');
  if (c.bulletCost) out.push('bullet');
  if (c.requiresDogAlive || c.bonusDamageIfDogAlive) out.push('dog');
  if (c.applyVulnerable) out.push('vulnerable');
  if (c.applyWeak) out.push('weak');
  if (c.gainStrength) out.push('strength');
  if (c.block) out.push('block');
  return out;
}

function relicTrigger(r: RelicDefinition): string {
  switch (r.effect.kind) {
    case 'combat_start_block':
    case 'combat_start_strength':
    case 'combat_start_draw':
    case 'combat_start_bullets':
      return '战斗开始时';
    case 'post_combat_heal':
      return '战斗胜利后';
    case 'dog_max_hp_bonus':
      return '拾取时永久生效';
    case 'bullet_damage_bonus':
    case 'dog_bite_bonus':
      return '打出对应卡牌时';
    case 'gold_reward_bonus':
      return '结算战斗奖励时';
    default:
      return '被动';
  }
}

function relicRelatedCards(r: RelicDefinition): string[] {
  const all = Object.values(CARD_CATALOG);
  switch (r.effect.kind) {
    case 'bullet_damage_bonus':
      return all.filter((c) => (c.bulletCost ?? 0) > 0 && c.damage !== undefined).map((c) => c.id);
    case 'dog_bite_bonus':
      return all.filter((c) => c.requiresDogAlive && c.damage !== undefined).map((c) => c.id);
    case 'combat_start_bullets':
      return all.filter((c) => (c.bulletCost ?? 0) > 0).map((c) => c.id);
    case 'dog_max_hp_bonus':
      return all.filter((c) => c.requiresDogAlive || c.healDog).map((c) => c.id);
    case 'combat_start_strength':
      return all.filter((c) => (c.hits ?? 1) > 1).map((c) => c.id);
    default:
      return [];
  }
}

function enemyAppearance(tier: EnemyTier): string {
  const unlockFloor = K.MAP_WEAK_ONLY_UNTIL_FLOOR + 1;
  switch (tier) {
    case 'weak':
      return `第 1–${K.MAP_PATH_FLOORS} 层 · 前 ${K.MAP_WEAK_ONLY_UNTIL_FLOOR} 层小怪全部来自弱怪池`;
    case 'strong': {
      const step = Math.round(K.MAP_STRONG_RATE_INCREMENT_PER_FLOOR * 100);
      let lastFloor = unlockFloor;
      while (lastFloor < K.MAP_PATH_FLOORS && (lastFloor - K.MAP_WEAK_ONLY_UNTIL_FLOOR) * step < 100) lastFloor++;
      const lastRate = Math.min(100, (lastFloor - K.MAP_WEAK_ONLY_UNTIL_FLOOR) * step);
      return `第 ${unlockFloor} 层起 · 每层 +${step}% 转为强怪池（F${unlockFloor} ${step}% → F${lastFloor} ${lastRate}%）`;
    }
    case 'elite':
      return `第 ${unlockFloor} 层起 · 精英节点刷新率 ${Math.round(K.MAP_ELITE_RATE * 100)}%`;
    case 'boss':
      return `第 ${K.MAP_TOTAL_FLOORS} 层 · 第一幕最终首领`;
  }
}

function enemyReward(tier: EnemyTier): string {
  switch (tier) {
    case 'weak':
      return `卡牌奖励 ×${K.WEAK_ENEMY_CARD_REWARDS}`;
    case 'strong':
      return `卡牌奖励 ×${K.STRONG_ENEMY_CARD_REWARDS}`;
    case 'elite':
      return `卡牌奖励 ×${K.ELITE_CARD_REWARDS} · 遗物 ×${K.ELITE_RELIC_REWARDS}`;
    case 'boss':
      return '击败即通关第一幕';
  }
}

function intentTotal(i: EnemyIntent): number {
  return (i.damage ?? 0) * (i.hits ?? 1);
}

// ---------- 事件探针：用沙盒存档实际执行选项，读出真实效果（不改任何事件代码） ----------

const STAT_LABEL: Record<StatDelta['key'], string> = {
  hp: '生命',
  maxHp: '生命上限',
  dogHp: '狗生命',
  dogMaxHp: '狗生命上限',
  gold: '现金',
  bullets: '子弹',
};

function makeProbeRuns(): { rich: RunState; poor: RunState } {
  const base = createNewRun(20261222);
  const rich: RunState = {
    ...base,
    hp: Math.round(base.maxHp / 2),
    gold: 9999,
    bullets: 50,
    deck: createStarterDeck(),
    relics: [],
  };
  const poor: RunState = { ...base, hp: 1, gold: 0, bullets: 0, deck: [], relics: [] };
  return { rich, poor };
}

function probeEvent(ev: WastelandEvent, rich: RunState, poor: RunState): EventChoiceEntry[] {
  return ev.choices.map((choice) => {
    let condition: string | null = null;
    try {
      condition = choice.disabledReason?.(poor) ?? null;
    } catch {
      condition = null;
    }

    const entry: EventChoiceEntry = {
      id: choice.id,
      label: choice.label,
      hint: choice.hint,
      condition,
      deltas: [],
      addedCardIds: [],
      removedCardCount: 0,
      addedRelicIds: [],
      outcomeText: null,
    };

    try {
      if (choice.disabledReason?.(rich)) return entry;
      const { run: after, outcomeText } = choice.resolve(rich);
      entry.outcomeText = outcomeText;
      (Object.keys(STAT_LABEL) as StatDelta['key'][]).forEach((key) => {
        const delta = (after[key] as number) - (rich[key] as number);
        if (delta !== 0) entry.deltas.push({ key, label: STAT_LABEL[key], delta });
      });
      const beforeUids = new Set(rich.deck.map((c) => c.uid));
      const afterUids = new Set(after.deck.map((c) => c.uid));
      entry.addedCardIds = after.deck.filter((c) => !beforeUids.has(c.uid)).map((c) => c.id);
      entry.removedCardCount = rich.deck.filter((c) => !afterUids.has(c.uid)).length;
      const beforeRelics = new Set(rich.relics.map((r) => r.id));
      entry.addedRelicIds = after.relics.filter((r) => !beforeRelics.has(r.id)).map((r) => r.id);
    } catch {
      // 探针失败时保留策划写的 hint 文案
    }
    return entry;
  });
}

// ---------- 主构建函数 ----------

export function buildCodexIndex(): CodexIndex {
  const { rich, poor } = makeProbeRuns();

  const events: EventEntry[] = WASTELAND_EVENTS.map((ev) => {
    const choices = probeEvent(ev, rich, poor);
    const linkedCardIds = [...new Set(choices.flatMap((c) => c.addedCardIds))];
    const linkedRelicIds = [...new Set(choices.flatMap((c) => c.addedRelicIds))];
    return {
      id: ev.id,
      def: ev,
      choices,
      linkedCardIds,
      linkedRelicIds,
      searchText: [ev.title, ev.subtitle, ev.narrative, ...ev.choices.map((c) => `${c.label} ${c.hint}`)]
        .join(' ')
        .toLowerCase(),
    };
  });

  const starterCounts = createStarterDeck().reduce<Record<string, number>>((acc, c) => {
    acc[c.id] = (acc[c.id] ?? 0) + 1;
    return acc;
  }, {});
  const rewardable = new Set(REWARDABLE_CARDS.map((c) => c.id));

  const relicsRaw = [...RELIC_CATALOG];

  const cards: CardEntry[] = Object.values(CARD_CATALOG)
    .map((def) => {
      const sources: CodexSource[] = [];
      if (starterCounts[def.id]) sources.push({ kind: 'starter', label: `初始牌库 ×${starterCounts[def.id]}` });
      if (rewardable.has(def.id)) {
        sources.push({ kind: 'reward', label: '战斗卡牌奖励' });
        sources.push({ kind: 'shop', label: '废土小贩' });
      }
      events
        .filter((e) => e.linkedCardIds.includes(def.id))
        .forEach((e) => sources.push({ kind: 'event', label: `事件「${e.def.title}」`, refId: e.id }));
      return {
        id: def.id,
        def,
        upgraded: getUpgradedCard(def),
        starterCount: starterCounts[def.id] ?? 0,
        sources,
        keywords: cardKeywords(def),
        relatedRelicIds: relicsRaw.filter((r) => relicRelatedCards(r).includes(def.id)).map((r) => r.id),
        searchText: [def.id, def.name, def.englishName, def.description, CARD_TYPE_LABEL[def.type], CARD_RARITY_LABEL[def.rarity]]
          .join(' ')
          .toLowerCase(),
      };
    })
    .sort((a, b) => RARITY_ORDER[a.def.rarity] - RARITY_ORDER[b.def.rarity] || a.def.cost - b.def.cost);

  const allEncounters: EncounterDefinition[] = Object.values(ENCOUNTERS).flat();

  const enemies: EnemyEntry[] = Object.values(ENEMY_TEMPLATES)
    .map((def) => {
      const totals = def.pattern.map(intentTotal);
      return {
        id: def.id,
        def,
        encounters: allEncounters
          .filter((e) => e.enemyIds.includes(def.id))
          .map((e) => ({ id: e.id, name: e.name, tier: e.tier, enemyIds: e.enemyIds, goldMin: e.goldMin, goldMax: e.goldMax })),
        appearance: enemyAppearance(def.tier),
        reward: enemyReward(def.tier),
        maxHit: Math.max(0, ...def.pattern.map((i) => i.damage ?? 0)),
        cycleDamage: totals.reduce((a, b) => a + b, 0),
        cycleLength: def.pattern.length,
        hasStrengthGain: def.pattern.some((i) => (i.strengthGain ?? 0) > 0),
        searchText: [def.id, def.name, def.title, ENEMY_TIER_LABEL[def.tier], ...def.pattern.map((p) => p.label)]
          .join(' ')
          .toLowerCase(),
      };
    })
    .sort((a, b) => TIER_ORDER[a.def.tier] - TIER_ORDER[b.def.tier] || a.def.maxHp - b.def.maxHp);

  const relics: RelicEntry[] = relicsRaw.map((def) => {
    const sources: CodexSource[] = [
      { kind: 'elite', label: '精英战斗奖励' },
      { kind: 'shop', label: '废土小贩' },
    ];
    events
      .filter((e) => e.linkedRelicIds.includes(def.id))
      .forEach((e) => sources.push({ kind: 'event', label: `事件「${e.def.title}」`, refId: e.id }));
    return {
      id: def.id,
      def,
      trigger: relicTrigger(def),
      relatedCardIds: relicRelatedCards(def),
      sources,
      searchText: [def.id, def.name, def.description, RELIC_RARITY_LABEL[def.rarity]].join(' ').toLowerCase(),
    };
  });

  const byId = <T extends { id: string }>(list: T[]) =>
    list.reduce<Record<string, T>>((acc, item) => {
      acc[item.id] = item;
      return acc;
    }, {});

  return {
    cards,
    enemies,
    relics,
    events,
    cardById: byId(cards),
    enemyById: byId(enemies),
    relicById: byId(relics),
    eventById: byId(events),
    builtAt: Date.now(),
  };
}
