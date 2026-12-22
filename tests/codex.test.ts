import { describe, expect, it } from 'vitest';
import { CARD_CATALOG } from '../src/data/cards';
import { ENEMY_TEMPLATES } from '../src/data/enemies';
import { WASTELAND_EVENTS } from '../src/data/events';
import { RELIC_CATALOG } from '../src/data/relics';
import {
  buildCodexIndex,
  formatIntentSummary,
  recommendCounterCards,
} from '../src/codex/codexIndex';
import { auditCodex } from '../src/codex/codexStore';
import { getGlossary } from '../src/codex/glossary';
import { ART_STYLE_OPTIONS, settingsStore } from '../src/services/settings';

describe('废土图鉴实时数据绑定与一致性体检', () => {
  it('自动完整收录 src/data 中全部卡牌、敌人、遗物与事件，零遗漏且零断链', () => {
    const codex = buildCodexIndex();
    const audit = auditCodex(codex);

    expect(codex.cards.length).toBe(Object.keys(CARD_CATALOG).length);
    expect(codex.enemies.length).toBe(Object.keys(ENEMY_TEMPLATES).length);
    expect(codex.relics.length).toBe(RELIC_CATALOG.length);
    expect(codex.events.length).toBe(WASTELAND_EVENTS.length);

    expect(audit.missingArtIds).toEqual([]);
    expect(audit.brokenEncounterEnemyIds).toEqual([]);
    expect(audit.brokenEventCardIds).toEqual([]);
  });

  it('卡牌交叉引用正确：初始牌库数量、升级预览、联动遗物与事件来源自动推导', () => {
    const codex = buildCodexIndex();

    const fireShot = codex.cardById['fire_shot'];
    expect(fireShot).toBeDefined();
    expect(fireShot.starterCount).toBe(1);
    expect(fireShot.upgraded?.damage).toBe(82);
    expect(fireShot.relatedRelicIds).toContain('silver_cylinder');

    const deadeye = codex.cardById['deadeye_execution'];
    expect(deadeye.sources.some((s) => s.kind === 'event' && s.refId === 'drifting_gunsmith')).toBe(
      true,
    );
  });

  it('事件沙盒探针可自动解析真实数值变化与赠送卡牌，不依赖硬编码副本', () => {
    const codex = buildCodexIndex();

    const armory = codex.eventById['abandoned_armory'];
    expect(armory).toBeDefined();
    const pry = armory.choices.find((c) => c.id === 'pry_carefully');
    expect(pry?.deltas).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ key: 'hp', delta: -10 }),
        expect.objectContaining({ key: 'bullets', delta: 4 }),
        expect.objectContaining({ key: 'gold', delta: 35 }),
      ]),
    );

    const gunsmith = codex.eventById['drifting_gunsmith'];
    const deadeyeChoice = gunsmith.choices.find((c) => c.id === 'learn_deadeye');
    expect(deadeyeChoice?.addedCardIds).toContain('deadeye_execution');
    expect(deadeyeChoice?.condition).toContain('65');
  });

  it('敌人图鉴可推导遭遇组合、克制卡牌与意图文本，术语表实时读取常量', () => {
    const codex = buildCodexIndex();
    const boss = codex.enemyById['furnace_warlord'];
    expect(boss).toBeDefined();
    expect(boss.maxHit).toBe(46);
    expect(boss.encounters.length).toBeGreaterThan(0);
    expect(formatIntentSummary(boss.def.pattern[1])).toContain('9 × 3');

    const counters = recommendCounterCards(boss, codex.cards);
    expect(counters.length).toBeGreaterThan(0);

    const glossary = getGlossary();
    expect(glossary.some((g) => g.id === 'bullet' && g.text.includes('12–18$'))).toBe(true);
  });

  it('三套美术方案与声音设置可正常切换并通知订阅者', () => {
    expect(ART_STYLE_OPTIONS.map((o) => o.id)).toEqual(['dossier', 'terminal', 'journal']);

    let notified = 0;
    const unsub = settingsStore.subscribe(() => {
      notified += 1;
    });

    settingsStore.update({ artStyle: 'terminal', soundEnabled: false });
    expect(settingsStore.get().artStyle).toBe('terminal');
    expect(settingsStore.get().soundEnabled).toBe(false);
    expect(notified).toBe(1);

    settingsStore.update({ artStyle: 'journal', soundEnabled: true });
    expect(settingsStore.get().artStyle).toBe('journal');
    expect(settingsStore.get().soundEnabled).toBe(true);

    // 还原默认状态
    settingsStore.update({ artStyle: 'dossier', soundEnabled: true, reduceMotion: false });
    unsub();
  });
});
