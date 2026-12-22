import { createCardInstance, createStarterDeck, REWARDABLE_CARDS, upgradeCard } from '../data/cards';
import { GAME_CONSTANTS } from '../data/constants';
import { ENCOUNTERS } from '../data/enemies';
import { WASTELAND_EVENTS } from '../data/events';
import { RELIC_CATALOG } from '../data/relics';
import { createCombatState, endPlayerTurn, playCard } from './combatEngine';
import { generateGameMap } from './mapGenerator';
import { SeededRNG } from './rng';
import { generateShopState } from './shopEngine';
import type {
  CardRewardOffer,
  EnemyTier,
  RelicDefinition,
  RewardState,
  RunState,
} from './types';

function nextSeed(run: RunState): { rng: SeededRNG; seed: number; nextCalls: number } {
  const nextCalls = run.rngCalls + 1;
  const derived = ((run.seed ^ Math.imul(nextCalls, 0x9e3779b1)) >>> 0) || 1;
  return { rng: new SeededRNG(derived), seed: derived, nextCalls };
}

export function createNewRun(seed?: number): RunState {
  const actualSeed = seed ?? Math.floor(Math.random() * 899999 + 100000);
  const map = generateGameMap(actualSeed);

  return {
    seed: actualSeed,
    rngCalls: 1,
    screen: 'map',

    heroName: '荒原女枪手',
    dogName: '阿拉斯加',
    hp: GAME_CONSTANTS.HERO_MAX_HP,
    maxHp: GAME_CONSTANTS.HERO_MAX_HP,
    dogHp: GAME_CONSTANTS.DOG_MAX_HP,
    dogMaxHp: GAME_CONSTANTS.DOG_MAX_HP,
    gold: GAME_CONSTANTS.STARTING_GOLD,
    bullets: GAME_CONSTANTS.STARTING_BULLETS,

    deck: createStarterDeck(),
    relics: [],
    cardRemoveCount: 0,

    map,
    currentNodeId: null,
    currentFloor: 0,

    combat: null,
    combatEntry: null,
    reward: null,
    shop: null,
    activeEvent: null,
    eventOutcome: null,
    campfireDone: false,

    stats: {
      combatsWon: 0,
      elitesDefeated: 0,
      bulletsFired: 0,
      dogStunCount: 0,
      overflowDamageNegated: 0,
    },
  };
}

/**
 * 获取当前地图上允许点击前往的下一批节点 ID
 */
export function getAvailableNextNodeIds(run: RunState): string[] {
  if (run.currentNodeId === null) {
    return run.map.floors[0] ?? [];
  }
  const current = run.map.nodes[run.currentNodeId];
  return current ? current.nextIds : [];
}

function buildCardOffers(count: number, rng: SeededRNG): CardRewardOffer[] {
  const offers: CardRewardOffer[] = [];
  for (let i = 0; i < count; i++) {
    const cards = rng.shuffle(REWARDABLE_CARDS).slice(0, 3);
    offers.push({
      id: `offer_${i + 1}_${cards.map((c) => c.id).join('_')}`,
      claimed: false,
      cards,
    });
  }
  return offers;
}

function pickUnownedRelic(ownedIds: string[], rng: SeededRNG): RelicDefinition | null {
  const pool = RELIC_CATALOG.filter((r) => !ownedIds.includes(r.id));
  if (pool.length === 0) return null;
  return rng.pick(pool);
}

function applyRelicPickup(run: RunState, relic: RelicDefinition): RunState {
  if (run.relics.some((r) => r.id === relic.id)) return run;
  let nextDogMax = run.dogMaxHp;
  let nextDogHp = run.dogHp;
  if (relic.effect.kind === 'dog_max_hp_bonus') {
    nextDogMax += relic.effect.amount;
    nextDogHp += relic.effect.amount;
  }
  return {
    ...run,
    dogMaxHp: nextDogMax,
    dogHp: nextDogHp,
    relics: [...run.relics, relic],
  };
}

/**
 * 点击大地图节点并进入对应场景
 */
export function enterMapNode(run: RunState, nodeId: string): RunState {
  const available = getAvailableNextNodeIds(run);
  if (!available.includes(nodeId)) return run;

  const target = run.map.nodes[nodeId];
  if (!target) return run;

  const updatedNodes = {
    ...run.map.nodes,
    [nodeId]: { ...target, visited: true },
  };
  const updatedMap = { ...run.map, nodes: updatedNodes };

  const { rng, seed, nextCalls } = nextSeed(run);
  const baseRun: RunState = {
    ...run,
    rngCalls: nextCalls,
    map: updatedMap,
    currentNodeId: nodeId,
    currentFloor: target.floor,
    combat: null,
    combatEntry: null,
    reward: null,
    shop: null,
    activeEvent: null,
    eventOutcome: null,
    campfireDone: false,
  };

  if (
    target.type === 'weak_enemy' ||
    target.type === 'strong_enemy' ||
    target.type === 'elite' ||
    target.type === 'boss'
  ) {
    const tier: EnemyTier =
      target.type === 'weak_enemy'
        ? 'weak'
        : target.type === 'strong_enemy'
          ? 'strong'
          : target.type === 'elite'
            ? 'elite'
            : 'boss';
    const encounter = rng.pick(ENCOUNTERS[tier]);

    const combat = createCombatState({
      encounterTier: tier,
      encounterName: encounter.name,
      enemyTemplateIds: encounter.enemyIds,
      playerHp: baseRun.hp,
      playerMaxHp: baseRun.maxHp,
      dogHp: baseRun.dogMaxHp, // 每场战斗开始阿拉斯加处于满血状态
      dogMaxHp: baseRun.dogMaxHp,
      bullets: baseRun.bullets,
      deck: baseRun.deck,
      relicIds: baseRun.relics.map((r) => r.id),
      seed,
    });

    const combatEntry = {
      encounterTier: tier,
      encounterName: encounter.name,
      enemyTemplateIds: [...encounter.enemyIds],
      combatSeed: seed,
    };

    return {
      ...baseRun,
      screen: 'combat',
      combat,
      combatEntry,
    };
  }

  if (target.type === 'merchant') {
    const shop = generateShopState(
      seed,
      baseRun.relics.map((r) => r.id),
      baseRun.cardRemoveCount,
    );
    return {
      ...baseRun,
      screen: 'shop',
      shop,
    };
  }

  if (target.type === 'campfire') {
    return {
      ...baseRun,
      screen: 'campfire',
      campfireDone: false,
    };
  }

  // 随机事件 (?)
  const event = rng.pick(WASTELAND_EVENTS);
  return {
    ...baseRun,
    screen: 'event',
    activeEvent: event,
    eventOutcome: null,
  };
}

function finalizeCombatVictory(run: RunState): RunState {
  if (!run.combat) return run;

  const tier = run.combat.encounterTier;
  const { rng, nextCalls } = nextSeed(run);

  // 战后同步生命、子弹，且狗恢复至满血（30 或遗物加成后上限）
  let postHp = run.combat.playerHp;
  for (const r of run.relics) {
    if (r.effect.kind === 'post_combat_heal') {
      postHp = Math.min(run.maxHp, postHp + r.effect.amount);
    }
  }

  const nextStats = {
    ...run.stats,
    combatsWon: run.stats.combatsWon + 1,
    elitesDefeated: run.stats.elitesDefeated + (tier === 'elite' ? 1 : 0),
  };

  // 第 20 层 BOSS 击败 -> 胜利结算
  if (tier === 'boss') {
    return {
      ...run,
      rngCalls: nextCalls,
      hp: postHp,
      dogHp: run.dogMaxHp,
      bullets: run.combat.bullets,
      combat: null,
      combatEntry: null,
      screen: 'victory',
      stats: nextStats,
    };
  }

  // 根据策划规则生成战利品：
  // 弱怪池 = 1 次卡牌奖励；强怪池 = 2 次卡牌奖励；精英 = 2 次卡牌奖励 + 1 个遗物
  const cardOfferCount =
    tier === 'weak'
      ? GAME_CONSTANTS.WEAK_ENEMY_CARD_REWARDS
      : tier === 'strong'
        ? GAME_CONSTANTS.STRONG_ENEMY_CARD_REWARDS
        : GAME_CONSTANTS.ELITE_CARD_REWARDS;

  const goldBase =
    tier === 'weak'
      ? rng.int(16, 26)
      : tier === 'strong'
        ? rng.int(28, 42)
        : rng.int(44, 62);
  const goldBonusPercent = run.relics.reduce(
    (acc, r) => acc + (r.effect.kind === 'gold_reward_bonus' ? r.effect.percent : 0),
    0,
  );
  const gold = Math.round(goldBase * (1 + goldBonusPercent / 100));

  const relicOffer =
    tier === 'elite'
      ? pickUnownedRelic(
          run.relics.map((r) => r.id),
          rng,
        )
      : null;

  const reward: RewardState = {
    sourceTier: tier,
    gold,
    goldClaimed: false,
    cardOffers: buildCardOffers(cardOfferCount, rng),
    relicOffer,
    relicClaimed: false,
  };

  return {
    ...run,
    rngCalls: nextCalls,
    hp: postHp,
    dogHp: run.dogMaxHp, // 规则 2：狗是被【击昏】的，战斗后恢复至 30 生命值
    bullets: run.combat.bullets,
    combat: null,
    combatEntry: null,
    reward,
    screen: 'reward',
    stats: nextStats,
  };
}

export function playCombatCard(
  run: RunState,
  cardUid: string,
  targetEnemyUid: string | null,
): RunState {
  if (!run.combat) return run;
  const { seed, nextCalls } = nextSeed(run);
  const { state: nextCombat, bulletsUsed } = playCard(run.combat, cardUid, targetEnemyUid, seed);
  if (nextCombat === run.combat) return run;

  const updated: RunState = {
    ...run,
    rngCalls: nextCalls,
    hp: nextCombat.playerHp,
    dogHp: nextCombat.dogHp,
    bullets: nextCombat.bullets,
    combat: nextCombat,
    stats: {
      ...run.stats,
      bulletsFired: run.stats.bulletsFired + bulletsUsed,
    },
  };

  if (nextCombat.phase === 'victory') {
    return finalizeCombatVictory(updated);
  }
  return updated;
}

export function endCombatTurn(run: RunState): RunState {
  if (!run.combat) return run;
  const { seed, nextCalls } = nextSeed(run);
  const { state: nextCombat, dogStunEvents, overflowNegated } = endPlayerTurn(run.combat, seed);

  const updated: RunState = {
    ...run,
    rngCalls: nextCalls,
    hp: nextCombat.playerHp,
    dogHp: nextCombat.dogHp,
    bullets: nextCombat.bullets,
    combat: nextCombat,
    stats: {
      ...run.stats,
      dogStunCount: run.stats.dogStunCount + dogStunEvents,
      overflowDamageNegated: run.stats.overflowDamageNegated + overflowNegated,
    },
  };

  if (nextCombat.phase === 'defeat') {
    return {
      ...updated,
      combatEntry: null,
      screen: 'defeat',
    };
  }
  return updated;
}

// === 战利品交互 ===

export function claimRewardGold(run: RunState): RunState {
  if (!run.reward || run.reward.goldClaimed) return run;
  return {
    ...run,
    gold: run.gold + run.reward.gold,
    reward: { ...run.reward, goldClaimed: true },
  };
}

export function claimRewardRelic(run: RunState): RunState {
  if (!run.reward || !run.reward.relicOffer || run.reward.relicClaimed) return run;
  const withRelic = applyRelicPickup(run, run.reward.relicOffer);
  return {
    ...withRelic,
    reward: { ...run.reward, relicClaimed: true },
  };
}

export function pickRewardCard(run: RunState, offerId: string, cardId: string | null): RunState {
  if (!run.reward) return run;
  const offer = run.reward.cardOffers.find((o) => o.id === offerId);
  if (!offer || offer.claimed) return run;

  const nextDeck = cardId ? [...run.deck, createCardInstance(cardId)] : run.deck;
  const nextOffers = run.reward.cardOffers.map((o) =>
    o.id === offerId ? { ...o, claimed: true } : o,
  );
  return {
    ...run,
    deck: nextDeck,
    reward: { ...run.reward, cardOffers: nextOffers },
  };
}

export function leaveRewardToMap(run: RunState): RunState {
  return {
    ...run,
    reward: null,
    screen: 'map',
  };
}

// === 小贩商店交互 ===

export function buyShopBullets(run: RunState, quantity: number): RunState {
  if (!run.shop || quantity <= 0) return run;
  const actualQty = Math.min(quantity, run.shop.bulletStock);
  const totalCost = actualQty * run.shop.bulletPrice;
  if (actualQty <= 0 || run.gold < totalCost) return run;

  return {
    ...run,
    gold: run.gold - totalCost,
    bullets: run.bullets + actualQty,
    shop: {
      ...run.shop,
      bulletStock: run.shop.bulletStock - actualQty,
    },
  };
}

export function buyShopCard(run: RunState, shopItemId: string): RunState {
  if (!run.shop) return run;
  const item = run.shop.cards.find((c) => c.id === shopItemId);
  if (!item || item.sold || run.gold < item.price) return run;

  return {
    ...run,
    gold: run.gold - item.price,
    deck: [...run.deck, createCardInstance(item.card.id)],
    shop: {
      ...run.shop,
      cards: run.shop.cards.map((c) => (c.id === shopItemId ? { ...c, sold: true } : c)),
    },
  };
}

export function buyShopRelic(run: RunState, shopItemId: string): RunState {
  if (!run.shop) return run;
  const item = run.shop.relics.find((r) => r.id === shopItemId);
  if (!item || item.sold || run.gold < item.price) return run;

  const withRelic = applyRelicPickup(run, item.relic);
  return {
    ...withRelic,
    gold: run.gold - item.price,
    shop: {
      ...run.shop,
      relics: run.shop.relics.map((r) => (r.id === shopItemId ? { ...r, sold: true } : r)),
    },
  };
}

export function removeCardAtShop(run: RunState, cardUid: string): RunState {
  if (!run.shop || run.shop.removeUsed || run.gold < run.shop.removeCost) return run;
  if (!run.deck.some((c) => c.uid === cardUid)) return run;

  return {
    ...run,
    gold: run.gold - run.shop.removeCost,
    cardRemoveCount: run.cardRemoveCount + 1,
    deck: run.deck.filter((c) => c.uid !== cardUid),
    shop: {
      ...run.shop,
      removeUsed: true,
    },
  };
}

export function leaveShopToMap(run: RunState): RunState {
  return {
    ...run,
    shop: null,
    screen: 'map',
  };
}

// === 篝火交互 ===

export function restAtCampfire(run: RunState): RunState {
  if (run.campfireDone) return run;
  const healAmt = Math.round(run.maxHp * GAME_CONSTANTS.CAMPFIRE_HEAL_RATIO);
  return {
    ...run,
    hp: Math.min(run.maxHp, run.hp + healAmt),
    campfireDone: true,
  };
}

export function upgradeCardAtCampfire(run: RunState, cardUid: string): RunState {
  if (run.campfireDone) return run;
  const exists = run.deck.find((c) => c.uid === cardUid && !c.upgraded && c.upgradeDelta);
  if (!exists) return run;

  return {
    ...run,
    deck: run.deck.map((c) => (c.uid === cardUid ? upgradeCard(c) : c)),
    campfireDone: true,
  };
}

export function leaveCampfireToMap(run: RunState): RunState {
  return {
    ...run,
    campfireDone: false,
    screen: 'map',
  };
}

// === 随机事件交互 ===

export function chooseEventOption(run: RunState, choiceId: string): RunState {
  if (!run.activeEvent || run.eventOutcome) return run;
  const choice = run.activeEvent.choices.find((c) => c.id === choiceId);
  if (!choice) return run;
  if (choice.disabledReason && choice.disabledReason(run)) return run;

  const { run: nextRun, outcomeText } = choice.resolve(run);
  return {
    ...nextRun,
    eventOutcome: outcomeText,
  };
}

export function leaveEventToMap(run: RunState): RunState {
  return {
    ...run,
    activeEvent: null,
    eventOutcome: null,
    screen: 'map',
  };
}
