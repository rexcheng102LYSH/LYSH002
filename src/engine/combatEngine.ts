import { GAME_CONSTANTS } from '../data/constants';
import { ENEMY_TEMPLATES } from '../data/enemies';
import { RELIC_CATALOG } from '../data/relics';
import { SeededRNG } from './rng';
import type {
  CardInstance,
  CombatEvent,
  CombatState,
  EnemyInstance,
  EnemyTier,
  RelicDefinition,
} from './types';

function getRelics(relicIds: string[]): RelicDefinition[] {
  return relicIds
    .map((id) => RELIC_CATALOG.find((r) => r.id === id))
    .filter((r): r is RelicDefinition => Boolean(r));
}

export function createEnemyInstance(templateId: string, uidSuffix: number): EnemyInstance {
  const tpl = ENEMY_TEMPLATES[templateId];
  if (!tpl) {
    throw new Error(`Unknown enemy template: ${templateId}`);
  }
  return {
    uid: `${templateId}_${uidSuffix}`,
    templateId: tpl.id,
    name: tpl.name,
    title: tpl.title,
    tier: tpl.tier,
    hp: tpl.maxHp,
    maxHp: tpl.maxHp,
    block: 0,
    strength: 0,
    vulnerable: 0,
    weak: 0,
    artEmoji: tpl.artEmoji,
    accentColor: tpl.accentColor,
    patternIndex: 0,
    intent: tpl.pattern[0],
  };
}

/**
 * 抽牌工具函数：严格遵守【手牌上限 10 张】规则
 */
export function drawCardsInPlace(state: CombatState, count: number, rng: SeededRNG): number {
  let drawn = 0;
  for (let i = 0; i < count; i++) {
    if (state.hand.length >= GAME_CONSTANTS.MAX_HAND_SIZE) {
      state.logs.push(`手牌已达上限（${GAME_CONSTANTS.MAX_HAND_SIZE}张），无法继续摸牌。`);
      break;
    }
    if (state.drawPile.length === 0) {
      if (state.discardPile.length === 0) break;
      state.drawPile = rng.shuffle(state.discardPile);
      state.discardPile = [];
      state.logs.push('抽牌堆已空，已将弃牌堆洗入抽牌堆。');
    }
    const nextCard = state.drawPile.pop();
    if (!nextCard) break;
    state.hand.push(nextCard);
    drawn++;
  }
  return drawn;
}

export interface StartCombatParams {
  encounterTier: EnemyTier;
  encounterName: string;
  enemyTemplateIds: string[];
  playerHp: number;
  playerMaxHp: number;
  dogHp: number;
  dogMaxHp: number;
  bullets: number;
  deck: CardInstance[];
  relicIds: string[];
  seed: number;
}

export function createCombatState(params: StartCombatParams): CombatState {
  const rng = new SeededRNG(params.seed);
  const relics = getRelics(params.relicIds);

  // 复制牌库到抽牌堆
  const clonedDeck = params.deck.map((c) => ({ ...c }));
  const innateCards = clonedDeck.filter((c) => c.innate);
  const normalCards = rng.shuffle(clonedDeck.filter((c) => !c.innate));

  // pop() 从数组尾部抽牌，因此把【固有】牌放到尾部保证第 1 回合最先抽到！
  const drawPile = [...normalCards, ...rng.shuffle(innateCards)];

  let startBlock = 0;
  let startStrength = 0;
  let extraStartDraw = 0;
  let extraStartBullets = 0;

  for (const r of relics) {
    if (r.effect.kind === 'combat_start_block') startBlock += r.effect.amount;
    if (r.effect.kind === 'combat_start_strength') startStrength += r.effect.amount;
    if (r.effect.kind === 'combat_start_draw') extraStartDraw += r.effect.amount;
    if (r.effect.kind === 'combat_start_bullets') extraStartBullets += r.effect.amount;
  }

  const state: CombatState = {
    encounterTier: params.encounterTier,
    encounterName: params.encounterName,
    turn: 1,
    phase: 'player',

    playerHp: params.playerHp,
    playerMaxHp: params.playerMaxHp,
    playerBlock: startBlock,
    playerStrength: startStrength,
    playerVulnerable: 0,
    playerWeak: 0,

    dogHp: params.dogHp,
    dogMaxHp: params.dogMaxHp,
    dogStunned: params.dogHp <= 0,

    energy: GAME_CONSTANTS.BASE_ENERGY_PER_TURN,
    maxEnergy: GAME_CONSTANTS.BASE_ENERGY_PER_TURN,
    bullets: params.bullets + extraStartBullets,

    drawPile,
    hand: [],
    discardPile: [],
    exhaustPile: [],

    enemies: params.enemyTemplateIds.map((id, idx) => createEnemyInstance(id, idx + 1)),
    relicIds: [...params.relicIds],
    logs: [`遭遇战开始：${params.encounterName}！`],
    lastEvents: [],
  };

  drawCardsInPlace(state, GAME_CONSTANTS.BASE_DRAW_PER_TURN + extraStartDraw, rng);
  return state;
}

export function getCardPlayability(
  state: CombatState,
  card: CardInstance,
): { playable: boolean; reason: string | null } {
  if (state.phase !== 'player') {
    return { playable: false, reason: '战斗已结束' };
  }
  if (state.energy < card.cost) {
    return { playable: false, reason: `费用不足（需要 ${card.cost}）` };
  }
  if (card.bulletCost && state.bullets < card.bulletCost) {
    return { playable: false, reason: `【子弹】不足（需要 ${card.bulletCost} 发）` };
  }
  if (card.requiresDogAlive && (state.dogStunned || state.dogHp <= 0)) {
    return { playable: false, reason: '阿拉斯加已【击昏】，无法打出此牌' };
  }
  return { playable: true, reason: null };
}

export function previewCardDamage(
  state: CombatState,
  card: CardInstance,
  targetEnemy?: EnemyInstance,
): number {
  if (card.damage === undefined) return 0;
  const relics = getRelics(state.relicIds);
  let dmg = card.damage + state.playerStrength;

  if (card.bonusDamageIfDogAlive && !state.dogStunned && state.dogHp > 0) {
    dmg += card.bonusDamageIfDogAlive;
  }

  for (const r of relics) {
    if (r.effect.kind === 'bullet_damage_bonus' && card.bulletCost && card.bulletCost > 0) {
      dmg += r.effect.amount;
    }
    if (r.effect.kind === 'dog_bite_bonus' && card.requiresDogAlive) {
      dmg += r.effect.amount;
    }
  }

  if (state.playerWeak > 0) {
    dmg = Math.floor(dmg * 0.75);
  }
  if (targetEnemy && targetEnemy.vulnerable > 0) {
    dmg = Math.floor(dmg * 1.5);
  }
  return Math.max(0, dmg);
}

export function previewEnemyHitDamage(state: CombatState, enemy: EnemyInstance, baseDamage: number): number {
  let dmg = baseDamage + enemy.strength;
  if (enemy.weak > 0) {
    dmg = Math.floor(dmg * 0.75);
  }
  if (state.playerVulnerable > 0) {
    dmg = Math.floor(dmg * 1.5);
  }
  return Math.max(0, dmg);
}

function cloneCombat(state: CombatState): CombatState {
  return {
    ...state,
    drawPile: state.drawPile.map((c) => ({ ...c })),
    hand: state.hand.map((c) => ({ ...c })),
    discardPile: state.discardPile.map((c) => ({ ...c })),
    exhaustPile: state.exhaustPile.map((c) => ({ ...c })),
    enemies: state.enemies.map((e) => ({ ...e, intent: { ...e.intent } })),
    relicIds: [...state.relicIds],
    logs: [...state.logs],
    lastEvents: [],
  };
}

/**
 * 打出一张手牌（不可变返回新 CombatState）
 */
export function playCard(
  prevState: CombatState,
  cardUid: string,
  targetEnemyUid: string | null,
  rngSeed: number,
): { state: CombatState; bulletsUsed: number } {
  const cardIndex = prevState.hand.findIndex((c) => c.uid === cardUid);
  if (cardIndex === -1) {
    return { state: prevState, bulletsUsed: 0 };
  }
  const card = prevState.hand[cardIndex];
  const check = getCardPlayability(prevState, card);
  if (!check.playable) {
    return { state: prevState, bulletsUsed: 0 };
  }

  const state = cloneCombat(prevState);
  const rng = new SeededRNG(rngSeed);
  const events: CombatEvent[] = [];

  // 确认攻击目标
  let targets: EnemyInstance[] = [];
  if (card.target === 'single_enemy') {
    const chosen =
      state.enemies.find((e) => e.uid === targetEnemyUid && e.hp > 0) ??
      state.enemies.find((e) => e.hp > 0);
    if (!chosen) return { state: prevState, bulletsUsed: 0 };
    targets = [chosen];
  } else if (card.target === 'all_enemies') {
    targets = state.enemies.filter((e) => e.hp > 0);
  }

  // 扣除费用与子弹
  state.energy -= card.cost;
  const bulletsUsed = card.bulletCost ?? 0;
  if (bulletsUsed > 0) {
    state.bullets -= bulletsUsed;
  }

  // 从手牌移除（先移除，确保抽牌不把自身放回手牌）
  const [playedCard] = state.hand.splice(cardIndex, 1);

  const isDogAttack = Boolean(
    playedCard.type === 'attack' &&
      (playedCard.requiresDogAlive ||
        (playedCard.bonusDamageIfDogAlive && !state.dogStunned && state.dogHp > 0)),
  );

  events.push({
    type: 'card_played',
    cardName: playedCard.name,
    detail: bulletsUsed > 0 ? `消耗 ${bulletsUsed} 发子弹` : '',
    cardId: playedCard.id,
    cardType: playedCard.type,
    isBullet: bulletsUsed > 0,
    isDogAttack,
    ...(playedCard.block ? { blockGain: playedCard.block } : {}),
    targetEnemyUid: targets.length === 1 ? targets[0].uid : null,
  });

  // 结算伤害
  if (playedCard.damage !== undefined && targets.length > 0) {
    const hits = playedCard.hits ?? 1;
    for (const enemy of targets) {
      for (let h = 0; h < hits; h++) {
        if (enemy.hp <= 0) break;
        const dmg = previewCardDamage(state, playedCard, enemy);
        const blocked = Math.min(enemy.block, dmg);
        const hpLoss = dmg - blocked;
        enemy.block -= blocked;
        enemy.hp = Math.max(0, enemy.hp - hpLoss);

        events.push({
          type: 'enemy_damaged',
          enemyUid: enemy.uid,
          enemyName: enemy.name,
          damage: hpLoss,
          blocked,
          cardId: playedCard.id,
          isBullet: bulletsUsed > 0,
          isDogAttack,
          killed: enemy.hp <= 0,
          enemyHpAfter: enemy.hp,
          hitIndex: h,
        });
        state.logs.push(
          `【${playedCard.name}】命中 ${enemy.name}，造成 ${hpLoss} 伤害${blocked > 0 ? `（被格挡 ${blocked}）` : ''}。`,
        );
      }
    }
  }

  // 结算状态施加
  if (playedCard.applyVulnerable && targets.length > 0) {
    for (const enemy of targets) {
      if (enemy.hp <= 0) continue;
      enemy.vulnerable += playedCard.applyVulnerable;
      state.logs.push(`${enemy.name} 获得 ${playedCard.applyVulnerable} 层【易伤】。`);
    }
  }
  if (playedCard.applyWeak && targets.length > 0) {
    for (const enemy of targets) {
      if (enemy.hp <= 0) continue;
      enemy.weak += playedCard.applyWeak;
      state.logs.push(`${enemy.name} 获得 ${playedCard.applyWeak} 层【虚弱】。`);
    }
  }

  // 结算格挡、力量、回血、回费、回弹、抽牌
  if (playedCard.block) {
    state.playerBlock += playedCard.block;
    state.logs.push(`【${playedCard.name}】获得 ${playedCard.block} 点格挡。`);
  }
  if (playedCard.gainStrength) {
    state.playerStrength += playedCard.gainStrength;
    state.logs.push(`【${playedCard.name}】获得 ${playedCard.gainStrength} 点力量。`);
  }
  if (playedCard.gainEnergy) {
    state.energy += playedCard.gainEnergy;
  }
  if (playedCard.gainBullets) {
    state.bullets += playedCard.gainBullets;
    state.logs.push(`【${playedCard.name}】回收了 ${playedCard.gainBullets} 发【子弹】。`);
  }
  if (playedCard.healDog && !state.dogStunned && state.dogHp > 0) {
    const before = state.dogHp;
    state.dogHp = Math.min(state.dogMaxHp, state.dogHp + playedCard.healDog);
    state.logs.push(`阿拉斯加恢复了 ${state.dogHp - before} 点生命值。`);
  }
  if (playedCard.draw) {
    drawCardsInPlace(state, playedCard.draw, rng);
  }

  // 进弃牌堆、消耗堆或立刻回到手牌（能力牌默认移除本场战斗）
  if (playedCard.exhaust || playedCard.type === 'power') {
    state.exhaustPile.push(playedCard);
  } else if (playedCard.returnToHand) {
    if (state.hand.length < GAME_CONSTANTS.MAX_HAND_SIZE) {
      state.hand.push(playedCard);
      state.logs.push(`【${playedCard.name}】打出后立刻回到手牌。`);
    } else {
      state.discardPile.push(playedCard);
      state.logs.push(
        `手牌已达上限（${GAME_CONSTANTS.MAX_HAND_SIZE}张），【${playedCard.name}】无法回到手牌，已进入弃牌堆。`,
      );
    }
  } else {
    state.discardPile.push(playedCard);
  }

  // 胜负判定
  if (state.enemies.every((e) => e.hp <= 0)) {
    state.phase = 'victory';
    state.logs.push('全部敌人已被消灭！战斗胜利！');
  }

  state.lastEvents = events;
  return { state, bulletsUsed };
}

/**
 * 核心受击规则结算（单次命中）：
 * 1. 狗存活时：
 *    - 若 伤害 <= 格挡：怪物攻击玩家格挡，扣除对应格挡，人狗均不受伤。
 *    - 若 伤害 > 格挡：玩家的格挡等同替狗挡伤（先抵消全部格挡），剩余伤害直接由狗承受。
 *    - 若剩余伤害 >= 狗当前生命值：狗生命归 0 进入【击昏】，溢出的所有伤害完全作废，不由玩家承担！
 * 2. 狗已【击昏】时：
 *    - 攻击直接由玩家格挡与玩家生命值承受。
 */
export function resolveIncomingEnemyHit(
  state: CombatState,
  hitDamage: number,
  enemyName: string,
  events: CombatEvent[],
  enemyUid?: string,
): { dogStunnedThisHit: boolean; overflowNegated: number } {
  if (hitDamage <= 0) {
    return { dogStunnedThisHit: false, overflowNegated: 0 };
  }

  const uidExtra = enemyUid ? { enemyUid } : {};

  if (!state.dogStunned && state.dogHp > 0) {
    if (hitDamage <= state.playerBlock) {
      // 伤害低于等于格挡 -> 攻击玩家格挡
      state.playerBlock -= hitDamage;
      events.push({
        type: 'block_absorb',
        target: 'player',
        absorbed: hitDamage,
        enemyName,
        ...uidExtra,
      });
      state.logs.push(`${enemyName} 攻击玩家（${hitDamage} 伤害），被格挡完全吸收！`);
      return { dogStunnedThisHit: false, overflowNegated: 0 };
    }

    // 伤害高于格挡 -> 玩家格挡替狗吸收一部分，超出伤害直接击中阿拉斯加
    const absorbed = state.playerBlock;
    const remaining = hitDamage - absorbed;
    state.playerBlock = 0;

    if (remaining >= state.dogHp) {
      const actualDogDmg = state.dogHp;
      const overflow = remaining - state.dogHp;
      state.dogHp = 0;
      state.dogStunned = true;
      events.push({
        type: 'dog_stunned',
        absorbed,
        damage: actualDogDmg,
        overflowNegated: overflow,
        enemyName,
        ...uidExtra,
      });
      state.logs.push(
        `${enemyName} 突破格挡攻击阿拉斯加！阿拉斯加承受 ${actualDogDmg} 伤害并被【击昏】` +
          (overflow > 0 ? `，替主人挡下了 ${overflow} 点溢出伤害！` : '！'),
      );
      return { dogStunnedThisHit: true, overflowNegated: overflow };
    }

    state.dogHp -= remaining;
    events.push({
      type: 'dog_damaged',
      absorbed,
      damage: remaining,
      dogHpAfter: state.dogHp,
      enemyName,
      ...uidExtra,
    });
    state.logs.push(
      `${enemyName} 攻击阿拉斯加（${hitDamage} 伤害${absorbed > 0 ? `，格挡替狗抵消 ${absorbed}` : ''}），阿拉斯加受到 ${remaining} 伤害（剩余 ${state.dogHp}/${state.dogMaxHp}）。`,
    );
    return { dogStunnedThisHit: false, overflowNegated: 0 };
  }

  // 狗已击昏 -> 伤害直接作用于玩家
  const absorbed = Math.min(state.playerBlock, hitDamage);
  const hpDamage = hitDamage - absorbed;
  state.playerBlock -= absorbed;
  state.playerHp = Math.max(0, state.playerHp - hpDamage);

  events.push({
    type: 'player_damaged',
    absorbed,
    damage: hpDamage,
    playerHpAfter: state.playerHp,
    enemyName,
    ...uidExtra,
  });
  state.logs.push(
    `${enemyName} 攻击女枪手（${hitDamage} 伤害${absorbed > 0 ? `，格挡 ${absorbed}` : ''}），女枪手失去 ${hpDamage} 生命（剩余 ${state.playerHp}/${state.playerMaxHp}）。`,
  );
  return { dogStunnedThisHit: false, overflowNegated: 0 };
}

/**
 * 结束玩家回合 -> 保留【保留】牌并弃置其余手牌 -> 敌人依次行动 -> 开始下一回合
 */
export function endPlayerTurn(
  prevState: CombatState,
  rngSeed: number,
): { state: CombatState; dogStunEvents: number; overflowNegated: number } {
  if (prevState.phase !== 'player') {
    return { state: prevState, dogStunEvents: 0, overflowNegated: 0 };
  }

  const state = cloneCombat(prevState);
  const rng = new SeededRNG(rngSeed);
  const events: CombatEvent[] = [];
  let dogStunEvents = 0;
  let overflowNegated = 0;

  // 1. 回合结束弃牌：保留【保留】关键词卡牌（例如【开枪】）
  const retained: CardInstance[] = [];
  for (const card of state.hand) {
    if (card.retain) {
      retained.push(card);
    } else {
      state.discardPile.push(card);
    }
  }
  state.hand = retained;

  // 2. 敌人回合行动
  for (const enemy of state.enemies) {
    if (enemy.hp <= 0) continue;

    // 敌人自身格挡在行动前清零
    enemy.block = 0;
    const intent = enemy.intent;

    events.push({
      type: 'enemy_action',
      enemyUid: enemy.uid,
      enemyName: enemy.name,
      intentType: intent.type,
      label: intent.label,
      ...(intent.block ? { blockGain: intent.block } : {}),
      ...(intent.strengthGain ? { strengthGain: intent.strengthGain } : {}),
      ...(intent.applyVulnerable ? { appliedVulnerable: intent.applyVulnerable } : {}),
      ...(intent.applyWeak ? { appliedWeak: intent.applyWeak } : {}),
    });

    if (intent.block) {
      enemy.block += intent.block;
      state.logs.push(`${enemy.name} 使用【${intent.label}】获得 ${intent.block} 点格挡。`);
    }
    if (intent.strengthGain) {
      enemy.strength += intent.strengthGain;
      state.logs.push(`${enemy.name} 使用【${intent.label}】获得 ${intent.strengthGain} 点力量！`);
    }
    if (intent.applyVulnerable) {
      state.playerVulnerable += intent.applyVulnerable;
      state.logs.push(`${enemy.name} 施加了 ${intent.applyVulnerable} 层【易伤】。`);
    }
    if (intent.applyWeak) {
      state.playerWeak += intent.applyWeak;
      state.logs.push(`${enemy.name} 施加了 ${intent.applyWeak} 层【虚弱】。`);
    }

    if (intent.damage !== undefined) {
      const hits = intent.hits ?? 1;
      for (let h = 0; h < hits; h++) {
        if (state.playerHp <= 0) break;
        const dmg = previewEnemyHitDamage(state, enemy, intent.damage);
        const res = resolveIncomingEnemyHit(state, dmg, enemy.name, events, enemy.uid);
        if (res.dogStunnedThisHit) dogStunEvents++;
        overflowNegated += res.overflowNegated;
      }
    }

    if (state.playerHp <= 0) {
      state.phase = 'defeat';
      state.logs.push('女枪手倒在了荒野尘土之中……');
      state.lastEvents = events;
      return { state, dogStunEvents, overflowNegated };
    }

    // 推进敌人下一回合意图
    const tpl = ENEMY_TEMPLATES[enemy.templateId];
    enemy.patternIndex = (enemy.patternIndex + 1) % tpl.pattern.length;
    enemy.intent = tpl.pattern[enemy.patternIndex];
  }

  // 3. 回合末衰减易伤/虚弱
  if (state.playerVulnerable > 0) state.playerVulnerable--;
  if (state.playerWeak > 0) state.playerWeak--;
  for (const enemy of state.enemies) {
    if (enemy.vulnerable > 0) enemy.vulnerable--;
    if (enemy.weak > 0) enemy.weak--;
  }

  // 4. 开启下一个玩家回合
  state.turn += 1;
  state.playerBlock = 0;
  state.energy = state.maxEnergy;
  drawCardsInPlace(state, GAME_CONSTANTS.BASE_DRAW_PER_TURN, rng);

  state.lastEvents = events;
  return { state, dogStunEvents, overflowNegated };
}
