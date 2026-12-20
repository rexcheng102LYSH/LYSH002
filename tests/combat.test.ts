import { describe, expect, it } from 'vitest';
import { createStarterDeck } from '../src/data/cards';
import { GAME_CONSTANTS } from '../src/data/constants';
import {
  createCombatState,
  endPlayerTurn,
  getCardPlayability,
  playCard,
  resolveIncomingEnemyHit,
} from '../src/engine/combatEngine';
import { createNewRun, endCombatTurn, enterMapNode, playCombatCard } from '../src/engine/runEngine';
import type { CombatEvent } from '../src/engine/types';

describe('初始牌库与资源规则校验', () => {
  it('初始角色 100HP, 狗 30HP, 100$, 6发子弹, 10张初始牌库', () => {
    const run = createNewRun(424242);
    expect(run.hp).toBe(100);
    expect(run.maxHp).toBe(100);
    expect(run.dogHp).toBe(30);
    expect(run.dogMaxHp).toBe(30);
    expect(run.gold).toBe(100);
    expect(run.bullets).toBe(6);

    expect(run.deck).toHaveLength(10);
    expect(run.deck.filter((c) => c.id === 'buttstock_strike')).toHaveLength(4);
    expect(run.deck.filter((c) => c.id === 'elbow_block')).toHaveLength(4);
    expect(run.deck.filter((c) => c.id === 'fire_shot')).toHaveLength(1);
    expect(run.deck.filter((c) => c.id === 'hound_bite')).toHaveLength(1);

    const strike = run.deck.find((c) => c.id === 'buttstock_strike')!;
    expect(strike.cost).toBe(1);
    expect(strike.damage).toBe(10);

    const block = run.deck.find((c) => c.id === 'elbow_block')!;
    expect(block.cost).toBe(1);
    expect(block.block).toBe(5);

    const fire = run.deck.find((c) => c.id === 'fire_shot')!;
    expect(fire.cost).toBe(1);
    expect(fire.damage).toBe(66);
    expect(fire.innate).toBe(true);
    expect(fire.retain).toBe(true);
    expect(fire.bulletCost).toBe(1);

    const bite = run.deck.find((c) => c.id === 'hound_bite')!;
    expect(bite.cost).toBe(0);
    expect(bite.damage).toBe(10);
    expect(bite.applyVulnerable).toBe(1);
    expect(bite.requiresDogAlive).toBe(true);
  });

  it('每回合摸牌 5 张，【开枪】固有首回合必到手，且回合结束保留', () => {
    const combat = createCombatState({
      encounterTier: 'weak',
      encounterName: '测试遭遇',
      enemyTemplateIds: ['rust_scavenger'],
      playerHp: 100,
      playerMaxHp: 100,
      dogHp: 30,
      dogMaxHp: 30,
      bullets: 6,
      deck: createStarterDeck(),
      relicIds: [],
      seed: 12345,
    });

    expect(combat.hand).toHaveLength(GAME_CONSTANTS.BASE_DRAW_PER_TURN);
    expect(combat.hand.some((c) => c.id === 'fire_shot')).toBe(true);

    // 结束回合不打【开枪】，它必须保留到第 2 回合手牌中，且再抽 5 张 -> 共 6 张手牌
    const { state: turn2 } = endPlayerTurn(combat, 999);
    expect(turn2.hand.some((c) => c.id === 'fire_shot')).toBe(true);
    expect(turn2.hand).toHaveLength(6);
  });

  it('手牌严格遵守上限 10 张，不可超抽', () => {
    const bigDeck = [...createStarterDeck(), ...createStarterDeck()];
    let combat = createCombatState({
      encounterTier: 'weak',
      encounterName: '手牌上限测试',
      enemyTemplateIds: ['diesel_brute'],
      playerHp: 100,
      playerMaxHp: 100,
      dogHp: 30,
      dogMaxHp: 30,
      bullets: 6,
      deck: bigDeck,
      relicIds: [],
      seed: 777,
    });
    // 强行将当前手牌塞满 9 张并再抽 5 张
    while (combat.hand.length < 9 && combat.drawPile.length > 0) {
      combat.hand.push(combat.drawPile.pop()!);
    }
    // 给全部牌加 retain 后结束回合测试上限封顶 10
    combat.hand = combat.hand.map((c) => ({ ...c, retain: true }));
    const { state: next } = endPlayerTurn(combat, 888);
    expect(next.hand.length).toBeLessThanOrEqual(GAME_CONSTANTS.MAX_HAND_SIZE);
    expect(next.hand.length).toBe(10);
  });
});

describe('核心人犬承伤、格挡代挡、击昏溢出保护与子弹规则', () => {
  function makeBaseCombat(overrides: Partial<ReturnType<typeof createCombatState>> = {}) {
    const base = createCombatState({
      encounterTier: 'strong',
      encounterName: '承伤测试',
      enemyTemplateIds: ['diesel_brute'],
      playerHp: 100,
      playerMaxHp: 100,
      dogHp: 30,
      dogMaxHp: 30,
      bullets: 6,
      deck: createStarterDeck(),
      relicIds: [],
      seed: 101,
    });
    return { ...base, ...overrides };
  }

  it('无格挡时，狗承受全部来自怪物的伤害，玩家不受伤', () => {
    const state = makeBaseCombat({ playerBlock: 0, dogHp: 30, playerHp: 100 });
    const events: CombatEvent[] = [];
    resolveIncomingEnemyHit(state, 12, '测试怪', events);

    expect(state.dogHp).toBe(18);
    expect(state.dogStunned).toBe(false);
    expect(state.playerHp).toBe(100);
    expect(events[0].type).toBe('dog_damaged');
  });

  it('伤害 <= 格挡时，攻击玩家格挡，扣除格挡，人狗均 0 伤害', () => {
    const state = makeBaseCombat({ playerBlock: 10, dogHp: 30, playerHp: 100 });
    const events: CombatEvent[] = [];
    resolveIncomingEnemyHit(state, 8, '测试怪', events);

    expect(state.playerBlock).toBe(2);
    expect(state.dogHp).toBe(30);
    expect(state.playerHp).toBe(100);
    expect(events[0].type).toBe('block_absorb');
  });

  it('伤害 > 格挡时，玩家格挡等于帮狗格挡，超出部分由狗承受', () => {
    const state = makeBaseCombat({ playerBlock: 5, dogHp: 30, playerHp: 100 });
    const events: CombatEvent[] = [];
    resolveIncomingEnemyHit(state, 14, '测试怪', events);

    expect(state.playerBlock).toBe(0);
    expect(state.dogHp).toBe(21); // 30 - (14 - 5) = 21
    expect(state.playerHp).toBe(100);
    expect(events[0].type).toBe('dog_damaged');
  });

  it('导致狗被【击昏】的攻击，所有溢出伤害完全作废，不由玩家承担', () => {
    const state = makeBaseCombat({ playerBlock: 5, dogHp: 10, playerHp: 100 });
    const events: CombatEvent[] = [];
    const res = resolveIncomingEnemyHit(state, 60, '焚炉军阀', events);

    expect(state.playerBlock).toBe(0);
    expect(state.dogHp).toBe(0);
    expect(state.dogStunned).toBe(true);
    expect(state.playerHp).toBe(100); // 溢出 45 点伤害 100% 免伤！
    expect(res.dogStunnedThisHit).toBe(true);
    expect(res.overflowNegated).toBe(45);
    expect(events[0].type).toBe('dog_stunned');
  });

  it('狗被【击昏】后，后续攻击直击玩家，且【犬咬】无法打出', () => {
    const state = makeBaseCombat({ playerBlock: 0, dogHp: 0, dogStunned: true, playerHp: 100 });
    const biteCard = createStarterDeck().find((c) => c.id === 'hound_bite')!;
    const check = getCardPlayability(state, biteCard);
    expect(check.playable).toBe(false);

    const events: CombatEvent[] = [];
    resolveIncomingEnemyHit(state, 15, '测试怪', events);
    expect(state.playerHp).toBe(85);
    expect(events[0].type).toBe('player_damaged');
  });

  it('【开枪】消耗 1 发子弹造成 66 伤（易伤时 99 伤），无子弹时不可打出', () => {
    const state = makeBaseCombat({ bullets: 1 });
    const fire = state.hand.find((c) => c.id === 'fire_shot')!;
    const target = state.enemies[0];
    target.vulnerable = 1;

    const { state: afterFire, bulletsUsed } = playCard(state, fire.uid, target.uid, 333);
    expect(bulletsUsed).toBe(1);
    expect(afterFire.bullets).toBe(0);
    // 66 * 1.5 = 99 伤害，直接击杀 74HP 强怪！
    expect(afterFire.enemies[0].hp).toBe(0);
    expect(afterFire.phase).toBe('victory');

    // 子弹为 0 时不可再打出开枪
    const noAmmoState = makeBaseCombat({ bullets: 0 });
    const fireNoAmmo = noAmmoState.hand.find((c) => c.id === 'fire_shot')!;
    expect(getCardPlayability(noAmmoState, fireNoAmmo).playable).toBe(false);
  });

  it('狗在战斗中被击昏，战斗胜利后自动恢复至 30 生命值，且消耗的子弹跨战斗持久扣除', () => {
    let run = createNewRun(55555);
    const firstNodeId = run.map.floors[0][0];
    run = enterMapNode(run, firstNodeId);
    expect(run.screen).toBe('combat');

    // 模拟狗被击昏，随后打出一发【开枪】清掉所有敌人（简化血量以便单发击杀）
    if (run.combat) {
      run.combat.dogHp = 0;
      run.combat.dogStunned = true;
      run.combat.enemies = [run.combat.enemies[0]];
      run.combat.enemies[0].hp = 40;
    }

    const fireCard = run.combat!.hand.find((c) => c.id === 'fire_shot')!;
    run = playCombatCard(run, fireCard.uid, run.combat!.enemies[0].uid);

    expect(run.screen).toBe('reward');
    expect(run.dogHp).toBe(30); // 战后狗恢复至 30 HP！
    expect(run.bullets).toBe(5); // 初始 6 发，消耗 1 发剩 5 发！
    // 弱怪池奖励严格为 1 次卡牌奖励
    expect(run.reward?.cardOffers).toHaveLength(1);
  });

  it('结束回合函数在 RunState 中正确累计狗击昏与溢出挡伤统计', () => {
    let run = createNewRun(98765);
    run = enterMapNode(run, run.map.floors[0][0]);
    if (run.combat) {
      run.combat.dogHp = 5;
      run.combat.enemies = [run.combat.enemies[0]];
      run.combat.enemies[0].intent = { type: 'attack', label: '重击', damage: 25 };
    }
    run = endCombatTurn(run);
    expect(run.stats.dogStunCount).toBe(1);
    expect(run.stats.overflowDamageNegated).toBe(20);
    expect(run.hp).toBe(100);
  });
});
