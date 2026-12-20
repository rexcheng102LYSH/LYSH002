import { describe, expect, it } from 'vitest';
import { GAME_CONSTANTS } from '../src/data/constants';
import { generateGameMap, validateGameMap } from '../src/engine/mapGenerator';

describe('20层 60点 废土大地图生成器（1000 随机种子严苛校验）', () => {
  it('1000 个独立种子 100% 满足全部硬性拓扑与刷新规则', () => {
    const SEEDS = 1000;
    let floor7Combats = 0;
    let floor7Strong = 0;
    let floor18Combats = 0;
    let floor18Strong = 0;

    let eligibleEliteNodes = 0;
    let actualElites = 0;
    let eligibleEventNodes = 0;
    let actualEvents = 0;

    for (let s = 1; s <= SEEDS; s++) {
      const map = generateGameMap(s * 7919);
      const validation = validateGameMap(map);
      expect(validation.valid, `Seed ${s} errors: ${validation.errors.join(', ')}`).toBe(true);

      // 除 BOSS 外节点严格固定 60 个
      expect(map.stats.nonBossCount).toBe(GAME_CONSTANTS.MAP_NON_BOSS_NODE_COUNT);
      // 总层数 20 层，第 20 层只有 1 个 BOSS
      expect(map.floors).toHaveLength(20);
      expect(map.floors[19]).toHaveLength(1);
      expect(map.nodes[map.floors[19][0]].type).toBe('boss');

      // 至少刷新 1 个小贩
      expect(map.stats.countsByType.merchant).toBeGreaterThanOrEqual(1);

      // 第 5、10、15、19 层全部为篝火
      for (const cfFloor of [5, 10, 15, 19]) {
        for (const id of map.floors[cfFloor - 1]) {
          expect(map.nodes[id].type).toBe('campfire');
        }
      }

      // 前 6 层无强怪、无精英
      for (let f = 1; f <= 6; f++) {
        for (const id of map.floors[f - 1]) {
          const t = map.nodes[id].type;
          expect(t).not.toBe('strong_enemy');
          expect(t).not.toBe('elite');
        }
      }

      // 统计 7 层与 18 层强怪比例（理论值分别为 8% 和 96%）
      for (const id of map.floors[6]) {
        const t = map.nodes[id].type;
        if (t === 'weak_enemy' || t === 'strong_enemy') {
          floor7Combats++;
          if (t === 'strong_enemy') floor7Strong++;
        }
      }
      for (const id of map.floors[17]) {
        const t = map.nodes[id].type;
        if (t === 'weak_enemy' || t === 'strong_enemy') {
          floor18Combats++;
          if (t === 'strong_enemy') floor18Strong++;
        }
      }

      // 统计精英 (8%) 与事件 (10%) 经验频率
      for (let f = 7; f <= 18; f++) {
        if ([5, 10, 15, 19].includes(f)) continue;
        for (const id of map.floors[f - 1]) {
          eligibleEliteNodes++;
          eligibleEventNodes++;
          if (map.nodes[id].type === 'elite') actualElites++;
          if (map.nodes[id].type === 'event') actualEvents++;
        }
      }
    }

    // 验证经验概率收敛至策划设定值（允许合理统计误差窗口）
    const empFloor7Strong = floor7Strong / floor7Combats;
    const empFloor18Strong = floor18Strong / floor18Combats;
    const empEliteRate = actualElites / eligibleEliteNodes;
    const empEventRate = actualEvents / eligibleEventNodes;

    expect(empFloor7Strong).toBeGreaterThan(0.05);
    expect(empFloor7Strong).toBeLessThan(0.12);
    expect(empFloor18Strong).toBeGreaterThan(0.92);
    expect(empFloor18Strong).toBeLessThan(0.99);
    expect(empEliteRate).toBeGreaterThan(0.065);
    expect(empEliteRate).toBeLessThan(0.095);
    expect(empEventRate).toBeGreaterThan(0.085);
    expect(empEventRate).toBeLessThan(0.115);
  });
});
