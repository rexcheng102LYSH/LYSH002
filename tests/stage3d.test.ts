import { describe, expect, it } from 'vitest';
import { createStarterDeck } from '../src/data/cards';
import { ENEMY_TEMPLATES } from '../src/data/enemies';
import {
  ALLY_SLOTS,
  getEnemyFormationSlots,
  STANDEE_MANIFEST,
} from '../src/data/standeeManifest';
import {
  createCombatState,
  endPlayerTurn,
  playCard,
  resolveIncomingEnemyHit,
} from '../src/engine/combatEngine';
import type { CombatEvent } from '../src/engine/types';
import {
  buildStandeeExtrudeGeometry,
  extractAlphaContour,
} from '../src/stage3d/standeeGeometry';
import { StandeeImpulse } from '../src/stage3d/standeeImpulse';
import {
  HIT_FLASH_DURATION,
  MAX_BULLET_HOLES,
  MAX_CLAW_MARKS,
  StandeeDamageState,
} from '../src/stage3d/standeeMaterial';
import {
  ENEMY_STEP_MS_FAST,
  ENEMY_STEP_MS_NORMAL,
  planStageDispatch,
  StageEventScheduler,
} from '../src/stage3d/stageEventBridge';

function makeSyntheticRgba(
  width: number,
  height: number,
  alphaFn: (x: number, y: number) => number,
): Uint8ClampedArray {
  const buf = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      buf[idx] = 200;
      buf[idx + 1] = 140;
      buf[idx + 2] = 90;
      buf[idx + 3] = alphaFn(x, y);
    }
  }
  return buf;
}

describe('StandeeImpulse 高刚度发后即忘弹簧物理验证', () => {
  it('单次攻击前倾与受击回弹在 250ms 内快速收敛，无慢动作拖沓', () => {
    const imp = new StandeeImpulse();
    imp.triggerAttackLunge(1, 1);

    // 首帧即有可见偏移与倾角
    const peak = imp.step(0.032);
    expect(Math.abs(peak.offsetX)).toBeGreaterThan(0.08);

    // 推进至 280ms 应基本收敛静止
    for (let i = 0; i < 16; i++) {
      imp.step(0.016);
    }
    expect(imp.isSettled(0.04)).toBe(true);
  });

  it('1 秒内连续高频叠加 10 次重击脉冲绝不发散、不产生 NaN 且受安全限幅约束', () => {
    const imp = new StandeeImpulse();
    for (let i = 0; i < 10; i++) {
      imp.triggerHit(1, true);
      for (let f = 0; f < 4; f++) {
        const pose = imp.step(0.016);
        expect(Number.isFinite(pose.offsetX)).toBe(true);
        expect(Number.isFinite(pose.offsetY)).toBe(true);
        expect(Number.isFinite(pose.tiltX)).toBe(true);
        expect(Number.isFinite(pose.tiltZ)).toBe(true);
        expect(Math.abs(pose.offsetX)).toBeLessThanOrEqual(0.86);
        expect(pose.offsetY).toBeGreaterThanOrEqual(0);
        expect(pose.offsetY).toBeLessThanOrEqual(0.86);
        expect(Math.abs(pose.tiltX)).toBeLessThanOrEqual(1.6);
      }
    }

    // 停止连打后 0.45 秒完全收敛回正
    for (let f = 0; f < 28; f++) {
      imp.step(0.016);
    }
    expect(imp.isSettled(0.03)).toBe(true);
  });

  it('击昏（-1.38 rad 前拍倒）与敌人阵亡（+1.45 rad 向后砸倒）精准收敛至目标倾角', () => {
    const dogImp = new StandeeImpulse();
    dogImp.setPosture('stunned');
    for (let f = 0; f < 45; f++) dogImp.step(0.016);
    expect(dogImp.getPose().tiltX).toBeCloseTo(-1.38, 1);

    const enemyImp = new StandeeImpulse();
    enemyImp.setPosture('dead');
    for (let f = 0; f < 45; f++) enemyImp.step(0.016);
    expect(enemyImp.getPose().tiltX).toBeCloseTo(1.45, 1);
  });
});

describe('Alpha 轮廓提取与 3D 立体立牌几何体构建', () => {
  it('透明底人物剪影自动识别为不规则透明立牌，并生成归一化 [0,1] UV 的 3D 厚度几何体', () => {
    const w = 64;
    const h = 80;
    // 绘制中间倒 T 字 / 人形透明剪影
    const rgba = makeSyntheticRgba(w, h, (x, y) => {
      const inHead = x >= 24 && x <= 40 && y >= 10 && y <= 28;
      const inTorso = x >= 16 && x <= 48 && y >= 28 && y <= 72;
      return inHead || inTorso ? 255 : 0;
    });

    const contour = extractAlphaContour(rgba, w, h);
    expect(contour.isTransparentCutout).toBe(true);
    expect(contour.points.length).toBeGreaterThanOrEqual(6);
    expect(contour.opaqueRatio).toBeGreaterThan(0.15);
    expect(contour.opaqueRatio).toBeLessThan(0.85);

    const built = buildStandeeExtrudeGeometry(contour, 1.8, 2.3);
    expect(built.isRivetedPlaque).toBe(false);
    expect(built.vertexCount).toBeGreaterThan(24);

    const uv = built.geometry.attributes.uv;
    for (let i = 0; i < uv.count; i++) {
      expect(uv.getX(i)).toBeGreaterThanOrEqual(0);
      expect(uv.getX(i)).toBeLessThanOrEqual(1);
      expect(uv.getY(i)).toBeGreaterThanOrEqual(0);
      expect(uv.getY(i)).toBeLessThanOrEqual(1);
    }
    built.geometry.dispose();
  });

  it('无透明通道占位 JPG 优雅降级为四角铆钉废土铁牌', () => {
    const w = 48;
    const h = 64;
    const opaqueRgba = makeSyntheticRgba(w, h, () => 255);

    const contour = extractAlphaContour(opaqueRgba, w, h);
    expect(contour.isTransparentCutout).toBe(false);
    expect(contour.opaqueRatio).toBe(1);

    const built = buildStandeeExtrudeGeometry(contour, 1.75, 2.35);
    expect(built.isRivetedPlaque).toBe(true);
    expect(built.vertexCount).toBeGreaterThan(20);
    built.geometry.dispose();
  });
});

describe('StandeeDamageState 穿透弹孔与爪痕数据上限及闪白衰减', () => {
  it('连续打入 20 发子弹严格封顶 12 个弹孔且采用环形覆盖，10 次犬咬严格封顶 6 组爪痕', () => {
    const dmg = new StandeeDamageState();
    for (let i = 0; i < 20; i++) {
      const h = dmg.addBulletHole(i * 0.2);
      expect(h.u).toBeGreaterThanOrEqual(0.18);
      expect(h.u).toBeLessThanOrEqual(0.82);
      expect(h.v).toBeGreaterThanOrEqual(0.2);
      expect(h.v).toBeLessThanOrEqual(0.84);
    }
    expect(dmg.bulletHoles).toHaveLength(MAX_BULLET_HOLES);
    // 最新一发弹孔时间应覆盖进缓冲区
    expect(Math.max(...dmg.bulletHoles.map((h) => h.bornTime))).toBeCloseTo(19 * 0.2, 4);

    for (let j = 0; j < 10; j++) {
      dmg.addClawMark(j * 0.25);
    }
    expect(dmg.clawMarks).toHaveLength(MAX_CLAW_MARKS);

    // 受击闪白在 110ms 后衰减归零
    dmg.triggerHitFlash(1);
    expect(dmg.hitFlash).toBeGreaterThan(0.9);
    dmg.update(HIT_FLASH_DURATION + 0.02);
    expect(dmg.hitFlash).toBe(0);
  });
});

describe('StageEventBridge 0ms 玩家并发与敌方 StS 极速步进验证', () => {
  it('玩家回合出牌恒为 0ms 并发派发，连续连拍 5 张牌零延迟不排队', () => {
    const firedBatches: number[] = [];
    const scheduler = new StageEventScheduler((batch) => {
      firedBatches.push(batch.events.length);
    });

    for (let i = 0; i < 5; i++) {
      const playerEvents: CombatEvent[] = [
        { type: 'card_played', cardName: '枪托打击', detail: '', cardId: 'buttstock_strike', cardType: 'attack' },
        {
          type: 'enemy_damaged',
          enemyUid: 'rust_scavenger_1',
          enemyName: '锈铁拾荒客',
          damage: 10,
          blocked: 0,
          killed: false,
          enemyHpAfter: 28,
        },
      ];
      const plan = planStageDispatch(playerEvents, { fastCombatMode: false });
      expect(plan.mode).toBe('player_instant');
      expect(plan.totalDurationMs).toBe(0);
      expect(plan.batches).toHaveLength(1);
      expect(plan.batches[0].delayMs).toBe(0);
      scheduler.enqueue(plan);
    }

    expect(firedBatches).toHaveLength(5);
    expect(scheduler.hasPending()).toBe(false);
  });

  it('敌方回合按敌人分步轻跳：默认 160ms/敌，快速模式 75ms/敌，支持瞬跳且新出牌自动冲刷', () => {
    const enemyTurnEvents: CombatEvent[] = [
      { type: 'enemy_action', enemyUid: 'rad_hyena_1', enemyName: '辐射鬣狗', intentType: 'attack', label: '腐骨撕咬' },
      { type: 'dog_damaged', enemyUid: 'rad_hyena_1', enemyName: '辐射鬣狗', absorbed: 0, damage: 9, dogHpAfter: 21 },
      { type: 'enemy_action', enemyUid: 'rad_hyena_2', enemyName: '辐射鬣狗', intentType: 'attack', label: '腐骨撕咬' },
      { type: 'dog_damaged', enemyUid: 'rad_hyena_2', enemyName: '辐射鬣狗', absorbed: 0, damage: 9, dogHpAfter: 12 },
    ];

    const normalPlan = planStageDispatch(enemyTurnEvents, { fastCombatMode: false });
    expect(normalPlan.mode).toBe('enemy_turn_steps');
    expect(normalPlan.stepIntervalMs).toBe(ENEMY_STEP_MS_NORMAL);
    expect(normalPlan.batches).toHaveLength(2);
    expect(normalPlan.batches[0].delayMs).toBe(0);
    expect(normalPlan.batches[1].delayMs).toBe(ENEMY_STEP_MS_NORMAL);

    const fastPlan = planStageDispatch(enemyTurnEvents, { fastCombatMode: true });
    expect(fastPlan.stepIntervalMs).toBe(ENEMY_STEP_MS_FAST);
    expect(fastPlan.batches[1].delayMs).toBe(ENEMY_STEP_MS_FAST);

    // 验证调度器在第 1 敌立即执行，第 2 敌在 flushImmediate 时瞬结
    const executedActors: Array<string | undefined> = [];
    const scheduler = new StageEventScheduler((b) => executedActors.push(b.actorEnemyUid));
    scheduler.enqueue(normalPlan);
    expect(executedActors).toEqual(['rad_hyena_1']);
    expect(scheduler.hasPending()).toBe(true);

    scheduler.flushImmediate();
    expect(executedActors).toEqual(['rad_hyena_1', 'rad_hyena_2']);
    expect(scheduler.hasPending()).toBe(false);
  });
});

describe('引擎 CombatEvent 向后兼容与立牌清单完整性校验', () => {
  it('playCard 与 endPlayerTurn 输出新增可选演出字段，同时保持 4 参 resolveIncomingEnemyHit 兼容', () => {
    const combat = createCombatState({
      encounterTier: 'weak',
      encounterName: '事件兼容测试',
      enemyTemplateIds: ['rust_scavenger', 'scrap_sniper'],
      playerHp: 100,
      playerMaxHp: 100,
      dogHp: 30,
      dogMaxHp: 30,
      bullets: 6,
      deck: createStarterDeck(),
      relicIds: [],
      seed: 2026,
    });

    const fire = combat.hand.find((c) => c.id === 'fire_shot')!;
    const target = combat.enemies[0];
    const { state: afterFire } = playCard(combat, fire.uid, target.uid, 77);

    const cardEv = afterFire.lastEvents.find((e) => e.type === 'card_played');
    expect(cardEv && cardEv.type === 'card_played' ? cardEv.isBullet : false).toBe(true);
    expect(cardEv && cardEv.type === 'card_played' ? cardEv.cardId : '').toBe('fire_shot');

    const dmgEv = afterFire.lastEvents.find((e) => e.type === 'enemy_damaged');
    expect(dmgEv && dmgEv.type === 'enemy_damaged' ? dmgEv.isBullet : false).toBe(true);
    expect(dmgEv && dmgEv.type === 'enemy_damaged' ? dmgEv.killed : false).toBe(true);
    expect(dmgEv && dmgEv.type === 'enemy_damaged' ? dmgEv.enemyHpAfter : -1).toBe(0);

    // 结束回合，存活的 2 号敌人应输出 enemy_action（带 enemyUid）
    const { state: afterTurn } = endPlayerTurn(afterFire, 88);
    expect(
      afterTurn.lastEvents.some(
        (e) => e.type === 'enemy_action' && e.enemyUid === combat.enemies[1].uid,
      ),
    ).toBe(true);

    // 4 参旧签名调用 resolveIncomingEnemyHit 仍完全兼容
    const legacyEvents: CombatEvent[] = [];
    resolveIncomingEnemyHit(afterTurn, 5, '旧接口测试怪', legacyEvents);
    expect(legacyEvents).toHaveLength(1);
    expect(legacyEvents[0].type).toBe('dog_damaged');
  });

  it('所有怪物模板均在 STANDEE_MANIFEST 中配置相对路径，且站位符合一人一狗前排规则', () => {
    for (const tplId of Object.keys(ENEMY_TEMPLATES)) {
      const spec = STANDEE_MANIFEST[tplId];
      expect(spec, `缺少敌人立牌配置: ${tplId}`).toBeDefined();
      expect(spec.standeePngUrl.startsWith('./assets/standees/')).toBe(true);
    }

    // 阿拉斯加相对女枪手前置（更靠近敌方 +X 与前排 +Z）
    expect(ALLY_SLOTS.dog.x).toBeGreaterThan(ALLY_SLOTS.hero.x);
    expect(ALLY_SLOTS.dog.z).toBeGreaterThan(ALLY_SLOTS.hero.z);

    // 1/2/3 名敌人阵位数量与空间分布正确
    expect(getEnemyFormationSlots(1)).toHaveLength(1);
    expect(getEnemyFormationSlots(2)).toHaveLength(2);
    expect(getEnemyFormationSlots(3)).toHaveLength(3);
  });
});
