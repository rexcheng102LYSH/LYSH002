import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { afterEach, describe, expect, it } from 'vitest';
import { saveClient } from '../src/services/saveClient';
import {
  buyShopBullets,
  buyShopCard,
  chooseEventOption,
  claimRewardGold,
  createNewRun,
  endCombatTurn,
  enterMapNode,
  getAvailableNextNodeIds,
  leaveCampfireToMap,
  leaveEventToMap,
  leaveRewardToMap,
  leaveShopToMap,
  pickRewardCard,
  playCombatCard,
  removeCardAtShop,
  restAtCampfire,
  upgradeCardAtCampfire,
} from '../src/engine/runEngine';
import {
  createRunRecord,
  decideSaveTransition,
  hydrateRun,
  migrateSave,
  SAVE_SCHEMA_VERSION,
  serializeRun,
} from '../src/engine/saveCodec';
import type { MapNodeType, RunState } from '../src/engine/types';

const require = createRequire(import.meta.url);
const { SaveService, assertValidAccountId } = require('../electron/save-service.cjs') as {
  SaveService: new (opts: { baseDir: string; accountId?: string; maxHistory?: number }) => {
    accountId: string;
    saveDir: string;
    currentRunPath: string;
    currentRunBakPath: string;
    currentRunTmpPath: string;
    historyPath: string;
    getStorageInfo: () => {
      backend: string;
      accountId: string;
      saveDir: string;
      currentRunPath: string;
      historyPath: string;
    };
    loadCurrentRun: () => {
      ok: boolean;
      exists: boolean;
      save: unknown;
      recoveredFromBackup: boolean;
      corrupted: boolean;
      error?: string;
    };
    saveCurrentRun: (saveData: unknown) => { ok: boolean; error?: string };
    clearCurrentRun: () => { ok: boolean; error?: string };
    loadRunHistory: (limit?: number) => Array<{ id: string; outcome: string; floorReached: number }>;
    appendRunHistory: (record: unknown) => { ok: boolean; count?: number; error?: string };
  };
  assertValidAccountId: (accountId?: string) => string;
};

const tempDirs: string[] = [];

function createTempSaveBaseDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wasteland-save-test-'));
  tempDirs.push(dir);
  return dir;
}

/**
 * 构造一个将某层首节点临时改写为指定类型的可进入节点，方便精准测试各类房间边界（不改正式数值）
 */
function prepareRunEnteringNodeType(seed: number, nodeType: MapNodeType): {
  onMap: RunState;
  entered: RunState;
  nodeId: string;
} {
  const base = createNewRun(seed);
  const nodeId = getAvailableNextNodeIds(base)[0];
  const patched: RunState = {
    ...base,
    map: {
      ...base.map,
      nodes: {
        ...base.map.nodes,
        [nodeId]: {
          ...base.map.nodes[nodeId],
          type: nodeType,
        },
      },
    },
  };
  const entered = enterMapNode(patched, nodeId);
  return { onMap: patched, entered, nodeId };
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('《杀戮尖塔》房间边界自动存档矩阵（存 vs 不存）', () => {
  it('必存节点精确触发：RUN_START / ENTER_ROOM / POST_COMBAT / LEAVE_ROOM', () => {
    const newRun = createNewRun(202612);
    expect(decideSaveTransition(null, newRun)).toEqual({ kind: 'save', saveType: 'RUN_START' });

    // 进入战斗房间 -> ENTER_ROOM
    const firstNode = getAvailableNextNodeIds(newRun)[0];
    const inCombat = enterMapNode(newRun, firstNode);
    expect(inCombat.screen).toBe('combat');
    expect(decideSaveTransition(newRun, inCombat)).toEqual({
      kind: 'save',
      saveType: 'ENTER_ROOM',
    });

    // 战斗胜利进战利品 -> POST_COMBAT
    const combatReadyToWin: RunState = {
      ...inCombat,
      combat: {
        ...inCombat.combat!,
        enemies: [{ ...inCombat.combat!.enemies[0], hp: 10 }],
      },
    };
    const fire = combatReadyToWin.combat!.hand.find((c) => c.id === 'fire_shot')!;
    const afterWin = playCombatCard(combatReadyToWin, fire.uid, combatReadyToWin.combat!.enemies[0].uid);
    expect(afterWin.screen).toBe('reward');
    expect(decideSaveTransition(combatReadyToWin, afterWin)).toEqual({
      kind: 'save',
      saveType: 'POST_COMBAT',
    });

    // 离开战利品回到大地图 -> LEAVE_ROOM
    const backMap = leaveRewardToMap(afterWin);
    expect(backMap.screen).toBe('map');
    expect(decideSaveTransition(afterWin, backMap)).toEqual({
      kind: 'save',
      saveType: 'LEAVE_ROOM',
    });
  });

  it('严格不存操作全部返回 none：战斗内出牌/回合、商店买卖删牌、篝火休整/强化、事件选分支、战利品单次领取', () => {
    // 1. 战斗中出牌与结束回合（未决出胜负）-> 不存
    const combatRun = prepareRunEnteringNodeType(314159, 'strong_enemy').entered;
    const blockCard = combatRun.combat!.hand.find((c) => c.id === 'elbow_block');
    if (blockCard) {
      const afterPlay = playCombatCard(combatRun, blockCard.uid, null);
      expect(afterPlay.screen).toBe('combat');
      expect(decideSaveTransition(combatRun, afterPlay)).toEqual({ kind: 'none' });
    }
    const afterTurn = endCombatTurn(combatRun);
    expect(afterTurn.screen).toBe('combat');
    expect(decideSaveTransition(combatRun, afterTurn)).toEqual({ kind: 'none' });

    // 2. 小贩商店内买卖与删牌（未离开）-> 不存；离开才存 LEAVE_ROOM
    const { onMap: mapBeforeShop, entered: inShop } = prepareRunEnteringNodeType(271828, 'merchant');
    expect(decideSaveTransition(mapBeforeShop, inShop)).toEqual({
      kind: 'save',
      saveType: 'ENTER_ROOM',
    });
    const afterBullet = buyShopBullets(inShop, 2);
    expect(decideSaveTransition(inShop, afterBullet)).toEqual({ kind: 'none' });
    const afterCard = buyShopCard(afterBullet, afterBullet.shop!.cards[0].id);
    expect(decideSaveTransition(afterBullet, afterCard)).toEqual({ kind: 'none' });
    const richShop: RunState = { ...afterCard, gold: 300 };
    const afterRemove = removeCardAtShop(richShop, richShop.deck[0].uid);
    expect(decideSaveTransition(richShop, afterRemove)).toEqual({ kind: 'none' });
    const leftShop = leaveShopToMap(afterRemove);
    expect(decideSaveTransition(afterRemove, leftShop)).toEqual({
      kind: 'save',
      saveType: 'LEAVE_ROOM',
    });

    // 3. 篝火休整/强化（未离开）-> 不存；离开才存 LEAVE_ROOM
    const { entered: inCampfire } = prepareRunEnteringNodeType(161803, 'campfire');
    const woundedCampfire: RunState = { ...inCampfire, hp: 60 };
    const afterRest = restAtCampfire(woundedCampfire);
    expect(decideSaveTransition(woundedCampfire, afterRest)).toEqual({ kind: 'none' });
    const afterUpgrade = upgradeCardAtCampfire(inCampfire, inCampfire.deck[0].uid);
    expect(decideSaveTransition(inCampfire, afterUpgrade)).toEqual({ kind: 'none' });
    expect(decideSaveTransition(afterUpgrade, leaveCampfireToMap(afterUpgrade))).toEqual({
      kind: 'save',
      saveType: 'LEAVE_ROOM',
    });

    // 4. 事件选分支（未离开）-> 不存；离开才存 LEAVE_ROOM
    const { entered: inEvent } = prepareRunEnteringNodeType(141421, 'event');
    const firstChoice = inEvent.activeEvent!.choices[inEvent.activeEvent!.choices.length - 1];
    const afterChoice = chooseEventOption(inEvent, firstChoice.id);
    expect(afterChoice.eventOutcome).toBeTruthy();
    expect(decideSaveTransition(inEvent, afterChoice)).toEqual({ kind: 'none' });
    expect(decideSaveTransition(afterChoice, leaveEventToMap(afterChoice))).toEqual({
      kind: 'save',
      saveType: 'LEAVE_ROOM',
    });

    // 5. 战利品页领取金币/选牌（未离开）-> 不存；离开才存 LEAVE_ROOM
    const weakRun = prepareRunEnteringNodeType(112233, 'weak_enemy').entered;
    const oneShotRun: RunState = {
      ...weakRun,
      combat: {
        ...weakRun.combat!,
        enemies: [{ ...weakRun.combat!.enemies[0], hp: 10 }],
      },
    };
    const fire = oneShotRun.combat!.hand.find((c) => c.id === 'fire_shot')!;
    const inReward = playCombatCard(oneShotRun, fire.uid, oneShotRun.combat!.enemies[0].uid);
    const afterGold = claimRewardGold(inReward);
    expect(decideSaveTransition(inReward, afterGold)).toEqual({ kind: 'none' });
    const offer = afterGold.reward!.cardOffers[0];
    const afterPick = pickRewardCard(afterGold, offer.id, offer.cards[0].id);
    expect(decideSaveTransition(afterGold, afterPick)).toEqual({ kind: 'none' });
    expect(decideSaveTransition(afterPick, leaveRewardToMap(afterPick))).toEqual({
      kind: 'save',
      saveType: 'LEAVE_ROOM',
    });
  });
});

describe('saveCodec 序列化、水合、战斗第 1 回合确定性复现与容错', () => {
  it('战斗中途退出再读档：精准回到第 1 回合开局，敌人、起手手牌、抽牌堆与资源 100% 确定性一致', () => {
    const { entered: combatEntryRun } = prepareRunEnteringNodeType(778899, 'weak_enemy');
    expect(combatEntryRun.screen).toBe('combat');
    expect(combatEntryRun.combatEntry).not.toBeNull();

    // 在 ENTER_ROOM 时机序列化落盘（纯 JSON 往返模拟写盘与重启）
    const saveFile = serializeRun(combatEntryRun, 'ENTER_ROOM', { savedAt: 1700000000000 });
    const rawJson = JSON.stringify(saveFile);

    // 确认不会把庞大 CombatState 写进 JSON
    expect((saveFile.run as unknown as Record<string, unknown>).combat).toBeUndefined();

    // 玩家在战斗中打掉【开枪】消耗子弹、推进回合并受伤（但战斗中不存盘）
    const fire = combatEntryRun.combat!.hand.find((c) => c.id === 'fire_shot')!;
    let midCombat = playCombatCard(combatEntryRun, fire.uid, combatEntryRun.combat!.enemies[0].uid);
    if (midCombat.screen === 'combat') {
      midCombat = endCombatTurn(midCombat);
    }
    expect(midCombat.bullets).toBe(5);

    // 强退重开：从 ENTER_ROOM 的 JSON 水合恢复
    const hydrated = hydrateRun(JSON.parse(rawJson));
    expect(hydrated.ok).toBe(true);
    expect(hydrated.warnings).toEqual([]);
    const restored = hydrated.run!;

    expect(restored.screen).toBe('combat');
    expect(restored.hp).toBe(combatEntryRun.hp);
    expect(restored.bullets).toBe(6); // 子弹回到战前 6 发！
    expect(restored.combat!.turn).toBe(1);
    expect(restored.combat!.hand.map((c) => c.uid)).toEqual(
      combatEntryRun.combat!.hand.map((c) => c.uid),
    );
    expect(restored.combat!.drawPile.map((c) => c.uid)).toEqual(
      combatEntryRun.combat!.drawPile.map((c) => c.uid),
    );
    expect(restored.combat!.enemies.map((e) => ({ id: e.templateId, hp: e.hp, intent: e.intent }))).toEqual(
      combatEntryRun.combat!.enemies.map((e) => ({ id: e.templateId, hp: e.hp, intent: e.intent })),
    );
    expect(restored.combatEntry?.combatSeed).toBe(combatEntryRun.combatEntry?.combatSeed);
  });

  it('商店 / 篝火 / 事件 / 战利品房间边界读档还原：函数正确水合、升级牌按最新配方重算', () => {
    // 1. 事件房间：JSON 化后不含 resolve 函数，读档后 resolve 与 disabledReason 完全恢复可用
    const { entered: inEvent } = prepareRunEnteringNodeType(445566, 'event');
    const eventSaveJson = JSON.stringify(serializeRun(inEvent, 'ENTER_ROOM'));
    const restoredEvent = hydrateRun(JSON.parse(eventSaveJson)).run!;
    expect(restoredEvent.screen).toBe('event');
    expect(restoredEvent.activeEvent?.id).toBe(inEvent.activeEvent?.id);
    expect(typeof restoredEvent.activeEvent?.choices[0].resolve).toBe('function');

    const chosen = chooseEventOption(restoredEvent, restoredEvent.activeEvent!.choices[0].id);
    expect(chosen.eventOutcome).toBeTruthy();

    // 2. 篝火强化离开回地图后存档：读档后卡牌保留 upgraded=true 且数值正确（10 -> 14）
    const { entered: inCampfire } = prepareRunEnteringNodeType(667788, 'campfire');
    const strikeUid = inCampfire.deck.find((c) => c.id === 'buttstock_strike')!.uid;
    const upgraded = upgradeCardAtCampfire(inCampfire, strikeUid);
    const backMap = leaveCampfireToMap(upgraded);
    const campSaveJson = JSON.stringify(serializeRun(backMap, 'LEAVE_ROOM'));
    const restoredMap = hydrateRun(JSON.parse(campSaveJson)).run!;
    const restoredStrike = restoredMap.deck.find((c) => c.uid === strikeUid)!;
    expect(restoredStrike.upgraded).toBe(true);
    expect(restoredStrike.damage).toBe(14);
    expect(restoredStrike.name).toBe('枪托打击+');

    // 3. 商店进入边界存档：货架价格、子弹库存 100% 还原
    const { entered: inShop } = prepareRunEnteringNodeType(990011, 'merchant');
    const shopSaveJson = JSON.stringify(serializeRun(inShop, 'ENTER_ROOM'));
    const restoredShop = hydrateRun(JSON.parse(shopSaveJson)).run!;
    expect(restoredShop.screen).toBe('shop');
    expect(restoredShop.shop?.bulletPrice).toBe(inShop.shop?.bulletPrice);
    expect(restoredShop.shop?.bulletStock).toBe(inShop.shop?.bulletStock);
    expect(restoredShop.shop?.cards.map((c) => ({ id: c.card.id, price: c.price }))).toEqual(
      inShop.shop?.cards.map((c) => ({ id: c.card.id, price: c.price })),
    );
  });

  it('缺 ID 容错与不兼容 schemaVersion 安全处理（零崩溃）', () => {
    const { entered: inEvent } = prepareRunEnteringNodeType(13579, 'event');
    const save = serializeRun(inEvent, 'ENTER_ROOM');

    // 注入已下线的卡牌、遗物与事件 ID
    const mutated = JSON.parse(JSON.stringify(save));
    mutated.run.deck.push({ uid: 'ghost_1', id: 'deleted_legacy_card', upgraded: false });
    mutated.run.relicIds.push('deleted_legacy_relic');
    mutated.run.activeEventId = 'deleted_legacy_event';

    const hydrated = hydrateRun(mutated);
    expect(hydrated.ok).toBe(true);
    expect(hydrated.warnings.length).toBeGreaterThanOrEqual(3);
    // 已下线事件安全回退到大地图而不白屏崩溃
    expect(hydrated.run?.screen).toBe('map');
    expect(hydrated.run?.activeEvent).toBeNull();
    expect(hydrated.run?.deck.every((c) => c.id !== 'deleted_legacy_card')).toBe(true);

    // 未来高版本 schemaVersion 拒绝读取并给出清晰错误提示
    const futureSave = { ...mutated, schemaVersion: SAVE_SCHEMA_VERSION + 10 };
    const futureRes = migrateSave(futureSave);
    expect(futureRes.ok).toBe(false);
    expect(futureRes.error).toContain('高于当前游戏');
  });
});

describe('Electron SaveService 原子写入、.bak 坏档恢复、路径穿越防护与通关/阵亡删档', () => {
  it('严格拦截非法 accountId 路径穿越，允许合法 local / steam_<id>', () => {
    expect(assertValidAccountId(undefined)).toBe('local');
    expect(assertValidAccountId('local')).toBe('local');
    expect(assertValidAccountId('steam_76561198012345678')).toBe('steam_76561198012345678');

    const baseDir = createTempSaveBaseDir();
    for (const badId of ['../escape', '..\\escape', 'a/b', 'a\\b', '..', 'bad slot', 'x:y']) {
      expect(() => assertValidAccountId(badId)).toThrow();
      expect(() => new SaveService({ baseDir, accountId: badId })).toThrow();
    }
  });

  it('原子写入轮换 .bak，模拟 current-run.json 半截损坏时自动从 .bak 无损恢复', () => {
    const baseDir = createTempSaveBaseDir();
    const svc = new SaveService({ baseDir, accountId: 'local' });

    // 首次写入：RUN_START
    const run1 = createNewRun(884801);
    const save1 = serializeRun(run1, 'RUN_START', { savedAt: 1700000001000 });
    expect(svc.saveCurrentRun(save1).ok).toBe(true);
    expect(fs.existsSync(svc.currentRunPath)).toBe(true);
    expect(fs.existsSync(svc.currentRunTmpPath)).toBe(false);

    // 第二次写入：ENTER_ROOM -> 旧档轮换为 .bak
    const run2 = enterMapNode(run1, getAvailableNextNodeIds(run1)[0]);
    const save2 = serializeRun(run2, 'ENTER_ROOM', { savedAt: 1700000002000 });
    expect(svc.saveCurrentRun(save2).ok).toBe(true);
    expect(fs.existsSync(svc.currentRunBakPath)).toBe(true);

    // 模拟断电/强杀导致 current-run.json 写入半截损坏 JSON
    fs.writeFileSync(svc.currentRunPath, '{ "schemaVersion": 1, "run": { "broken": ', 'utf8');

    // 读取时自动回退 .bak（即 save1）并自愈主文件
    const recovered = svc.loadCurrentRun();
    expect(recovered.ok).toBe(true);
    expect(recovered.exists).toBe(true);
    expect(recovered.recoveredFromBackup).toBe(true);
    expect(recovered.corrupted).toBe(false);

    const hydrated = hydrateRun(recovered.save);
    expect(hydrated.ok).toBe(true);
    expect(hydrated.run?.seed).toBe(884801);
    expect(hydrated.run?.screen).toBe('map');

    // 自愈后再次读取不再触发 recoveredFromBackup
    const secondRead = svc.loadCurrentRun();
    expect(secondRead.ok).toBe(true);
    expect(secondRead.recoveredFromBackup).toBe(false);

    // 若主档与 .bak 同时损坏，安全返回 corrupted=true 且不抛异常
    fs.writeFileSync(svc.currentRunPath, 'NOT_JSON', 'utf8');
    fs.writeFileSync(svc.currentRunBakPath, 'ALSO_BROKEN', 'utf8');
    const bothBroken = svc.loadCurrentRun();
    expect(bothBroken.ok).toBe(false);
    expect(bothBroken.corrupted).toBe(true);
  });

  it('通关 / 阵亡 / 放弃本局立即删档（含 .bak）并写入标准化 run-history.json（支持上限裁剪）', () => {
    const baseDir = createTempSaveBaseDir();
    const svc = new SaveService({ baseDir, accountId: 'steam_10086', maxHistory: 5 });

    // 1. 模拟开局并打到阵亡
    const { entered: combatRun } = prepareRunEnteringNodeType(556677, 'boss');
    const save = serializeRun(combatRun, 'ENTER_ROOM');
    svc.saveCurrentRun(save);
    svc.saveCurrentRun(save); // 确保 .bak 也存在
    expect(fs.existsSync(svc.currentRunPath)).toBe(true);
    expect(fs.existsSync(svc.currentRunBakPath)).toBe(true);

    // 阵亡判定
    const lethalCombat: RunState = {
      ...combatRun,
      combat: {
        ...combatRun.combat!,
        playerHp: 1,
        playerBlock: 0,
        dogHp: 0,
        dogStunned: true,
        enemies: [
          {
            ...combatRun.combat!.enemies[0],
            intent: { type: 'attack', label: '处决', damage: 50 },
          },
        ],
      },
    };
    const defeated = endCombatTurn(lethalCombat);
    expect(defeated.screen).toBe('defeat');
    expect(decideSaveTransition(lethalCombat, defeated)).toEqual({
      kind: 'end',
      outcome: 'defeat',
    });

    // 立即清档并写入 run-history.json
    expect(svc.clearCurrentRun().ok).toBe(true);
    expect(fs.existsSync(svc.currentRunPath)).toBe(false);
    expect(fs.existsSync(svc.currentRunBakPath)).toBe(false);
    expect(svc.loadCurrentRun().exists).toBe(false);

    const defeatRecord = createRunRecord(defeated, 'defeat', {
      accountId: svc.accountId,
      endedAt: 1700000100000,
    });
    expect(svc.appendRunHistory(defeatRecord).ok).toBe(true);

    // 2. 验证历史上限裁剪（写入 7 条到上限 5 的服务，仅保留最新 5 条）
    for (let i = 1; i <= 6; i++) {
      const rec = createRunRecord(createNewRun(1000 + i), i % 2 === 0 ? 'victory' : 'abandoned', {
        accountId: svc.accountId,
        endedAt: 1700000100000 + i * 1000,
      });
      svc.appendRunHistory(rec);
    }

    const history = svc.loadRunHistory();
    expect(history).toHaveLength(5);
    expect(history[0].id).toContain('_1006_victory');
  });

  it('第 20 层 BOSS 战击败触发 victory 删档归档，且浏览器 localStorage 降级通道支持 .bak 回退与战绩记录', async () => {
    // 1. 验证 BOSS 击败判定为 end/victory
    const { entered: bossRun } = prepareRunEnteringNodeType(998877, 'boss');
    const finishableBoss: RunState = {
      ...bossRun,
      combat: {
        ...bossRun.combat!,
        enemies: [{ ...bossRun.combat!.enemies[0], hp: 10 }],
      },
    };
    const fire = finishableBoss.combat!.hand.find((c) => c.id === 'fire_shot')!;
    const victoryRun = playCombatCard(
      finishableBoss,
      fire.uid,
      finishableBoss.combat!.enemies[0].uid,
    );
    expect(victoryRun.screen).toBe('victory');
    expect(decideSaveTransition(finishableBoss, victoryRun)).toEqual({
      kind: 'end',
      outcome: 'victory',
    });

    // 2. 模拟浏览器无 window.electronSave 环境下的 localStorage 透明降级 + .bak 恢复
    const store = new Map<string, string>();
    const fakeStorage = {
      getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
      setItem: (k: string, v: string) => {
        store.set(k, String(v));
      },
      removeItem: (k: string) => {
        store.delete(k);
      },
      clear: () => store.clear(),
      key: (i: number) => Array.from(store.keys())[i] ?? null,
      get length() {
        return store.size;
      },
    } as Storage;

    const prevLocalStorage = (globalThis as { localStorage?: Storage }).localStorage;
    Object.defineProperty(globalThis, 'localStorage', {
      value: fakeStorage,
      configurable: true,
      writable: true,
    });

    try {
      const s1 = serializeRun(createNewRun(123123), 'RUN_START', { savedAt: 1700000200000 });
      const s2 = serializeRun(bossRun, 'ENTER_ROOM', { savedAt: 1700000205000 });
      expect((await saveClient.saveCurrentRun(s1)).ok).toBe(true);
      expect((await saveClient.saveCurrentRun(s2)).ok).toBe(true);

      // 破坏主槽，验证 localStorage 同样自动回退到 .bak（s1）
      const info = await saveClient.getStorageInfo();
      expect(info.backend).toBe('localStorage');
      store.set(info.currentRunPath, '{BROKEN_JSON');

      const loaded = await saveClient.loadCurrentRun();
      expect(loaded.ok).toBe(true);
      expect(loaded.recoveredFromBackup).toBe(true);
      expect(loaded.save?.run.seed).toBe(123123);

      // 归档通关战绩并清档
      await saveClient.clearCurrentRun();
      expect((await saveClient.loadCurrentRun()).exists).toBe(false);
      await saveClient.appendRunHistory(createRunRecord(victoryRun, 'victory'));
      const hist = await saveClient.loadRunHistory();
      expect(hist).toHaveLength(1);
      expect(hist[0].outcome).toBe('victory');
    } finally {
      if (prevLocalStorage === undefined) {
        delete (globalThis as { localStorage?: Storage }).localStorage;
      } else {
        Object.defineProperty(globalThis, 'localStorage', {
          value: prevLocalStorage,
          configurable: true,
          writable: true,
        });
      }
    }
  });
});
