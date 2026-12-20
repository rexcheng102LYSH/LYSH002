import { GAME_CONSTANTS } from '../data/constants';
import { SeededRNG } from './rng';
import type { GameMap, MapNode, MapNodeType } from './types';

const FIXED_CAMPFIRE_SET = new Set<number>(GAME_CONSTANTS.MAP_FIXED_CAMPFIRE_FLOORS);

/**
 * 分配第 1~19 层各层节点数，保证总和严格等于 60，且每层在 [2, 5] 之间。
 */
function distributeFloorCounts(rng: SeededRNG): number[] {
  const floors = GAME_CONSTANTS.MAP_PATH_FLOORS; // 19
  const target = GAME_CONSTANTS.MAP_NON_BOSS_NODE_COUNT; // 60
  const counts = new Array<number>(floors).fill(3); // 19 * 3 = 57

  // 补齐剩余 3 个节点到目标 60
  let remaining = target - counts.reduce((a, b) => a + b, 0);
  while (remaining > 0) {
    const idx = rng.int(0, floors - 1);
    if (counts[idx] < 5) {
      counts[idx]++;
      remaining--;
    }
  }

  // 做零和扰动，让地图呈现类似《杀戮尖塔》的收放节奏
  for (let i = 0; i < 16; i++) {
    const from = rng.int(0, floors - 1);
    const to = rng.int(0, floors - 1);
    if (from === to) continue;
    // 第 1 层与第 19 层至少 3 个入口/汇合点，体验更好
    const minFrom = from === 0 || from === floors - 1 ? 3 : 2;
    const maxTo = to === 0 || to === floors - 1 ? 4 : 5;
    if (counts[from] > minFrom && counts[to] < maxTo) {
      counts[from]--;
      counts[to]++;
    }
  }

  return counts;
}

/**
 * 在 7 列网格中为某层的 k 个节点分配自然均衡的列坐标（升序不重复）。
 */
function pickColumnsForFloor(k: number, rng: SeededRNG): number[] {
  const cols = GAME_CONSTANTS.MAP_COLUMNS; // 7
  const pool = Array.from({ length: cols }, (_, i) => i);
  const picked = rng.shuffle(pool).slice(0, k);
  picked.sort((a, b) => a - b);
  return picked;
}

/**
 * 在相邻两层之间建立无交叉（平面单调）有向边：
 * - 上下层每个节点至少有 1 条连接
 * - 边不交叉，符合《杀戮尖塔》地图路线视觉直觉
 */
function connectFloorLayers(lower: MapNode[], upper: MapNode[], rng: SeededRNG): void {
  let i = 0;
  let j = 0;

  const link = (a: MapNode, b: MapNode) => {
    if (!a.nextIds.includes(b.id)) a.nextIds.push(b.id);
    if (!b.prevIds.includes(a.id)) b.prevIds.push(a.id);
  };

  link(lower[0], upper[0]);

  while (i < lower.length - 1 || j < upper.length - 1) {
    if (i === lower.length - 1) {
      j++;
      link(lower[i], upper[j]);
    } else if (j === upper.length - 1) {
      i++;
      link(lower[i], upper[j]);
    } else {
      const distNextBoth = Math.abs(lower[i + 1].col - upper[j + 1].col);
      const distSplit = Math.abs(lower[i].col - upper[j + 1].col);
      const distMerge = Math.abs(lower[i + 1].col - upper[j].col);

      // 优先选择列距更合理的推进方式，并加入随机分叉/汇合
      const roll = rng.next();
      if (roll < 0.42 && distNextBoth <= 3) {
        // 偶尔在并行推进前多加一条对角分叉（不破坏单调性）
        if (rng.chance(0.32)) {
          if (distSplit <= distMerge) {
            link(lower[i], upper[j + 1]);
          } else {
            link(lower[i + 1], upper[j]);
          }
        }
        i++;
        j++;
        link(lower[i], upper[j]);
      } else if (distSplit < distMerge || (distSplit === distMerge && rng.chance(0.5))) {
        j++;
        link(lower[i], upper[j]);
      } else {
        i++;
        link(lower[i], upper[j]);
      }
    }
  }
}

export interface MapValidationResult {
  valid: boolean;
  errors: string[];
}

/**
 * 强校验函数：确保每一张生成的地图 100% 满足所有策划硬性约束。
 */
export function validateGameMap(map: GameMap): MapValidationResult {
  const errors: string[] = [];
  const allNodes = Object.values(map.nodes);
  const nonBoss = allNodes.filter((n) => n.floor <= GAME_CONSTANTS.MAP_PATH_FLOORS);
  const bossNodes = allNodes.filter((n) => n.floor === GAME_CONSTANTS.MAP_TOTAL_FLOORS);

  if (nonBoss.length !== GAME_CONSTANTS.MAP_NON_BOSS_NODE_COUNT) {
    errors.push(`Non-boss node count expected ${GAME_CONSTANTS.MAP_NON_BOSS_NODE_COUNT}, got ${nonBoss.length}`);
  }
  if (bossNodes.length !== 1 || bossNodes[0].type !== 'boss') {
    errors.push(`Expected 1 boss node on floor 20, got ${bossNodes.length}`);
  }

  let merchantCount = 0;

  for (const node of allNodes) {
    if (node.type === 'merchant') merchantCount++;

    // 固定篝火层校验 (5, 10, 15, 19)
    if (FIXED_CAMPFIRE_SET.has(node.floor) && node.type !== 'campfire') {
      errors.push(`Floor ${node.floor} node ${node.id} must be campfire, got ${node.type}`);
    }

    // 前 6 层无精英、无强怪
    if (node.floor <= GAME_CONSTANTS.MAP_WEAK_ONLY_UNTIL_FLOOR) {
      if (node.type === 'elite') {
        errors.push(`Elite found on floor ${node.floor} (<= 6)`);
      }
      if (node.type === 'strong_enemy') {
        errors.push(`Strong enemy found on floor ${node.floor} (<= 6)`);
      }
    }

    // 拓扑连通性
    if (node.floor < GAME_CONSTANTS.MAP_TOTAL_FLOORS && node.nextIds.length === 0) {
      errors.push(`Dead-end node ${node.id} on floor ${node.floor}`);
    }
    if (node.floor > 1 && node.prevIds.length === 0) {
      errors.push(`Unreachable node ${node.id} on floor ${node.floor}`);
    }

    // 篝火与篝火不相邻、小贩与小贩不相邻
    for (const nextId of node.nextIds) {
      const nextNode = map.nodes[nextId];
      if (!nextNode) {
        errors.push(`Broken edge ${node.id} -> ${nextId}`);
        continue;
      }
      if (node.type === 'campfire' && nextNode.type === 'campfire') {
        errors.push(`Adjacent campfires: ${node.id} -> ${nextId}`);
      }
      if (node.type === 'merchant' && nextNode.type === 'merchant') {
        errors.push(`Adjacent merchants: ${node.id} -> ${nextId}`);
      }
    }
  }

  if (merchantCount < GAME_CONSTANTS.MAP_MIN_MERCHANTS) {
    errors.push(`Merchant count ${merchantCount} < ${GAME_CONSTANTS.MAP_MIN_MERCHANTS}`);
  }

  return { valid: errors.length === 0, errors };
}

/**
 * 根据种子生成一张完全符合主策划规则的 20 层（60 路径节点 + 1 BOSS）废土大地图。
 */
export function generateGameMap(seed: number): GameMap {
  const rng = new SeededRNG(seed);
  const floorCounts = distributeFloorCounts(rng);

  const nodes: Record<string, MapNode> = {};
  const floors: string[][] = [];

  // 1. 创建第 1~19 层共 60 个节点
  for (let f = 1; f <= GAME_CONSTANTS.MAP_PATH_FLOORS; f++) {
    const k = floorCounts[f - 1];
    const cols = pickColumnsForFloor(k, rng);
    const floorIds: string[] = [];

    for (const col of cols) {
      const id = `f${f}_c${col}`;
      nodes[id] = {
        id,
        floor: f,
        col,
        type: 'weak_enemy',
        nextIds: [],
        prevIds: [],
        visited: false,
      };
      floorIds.push(id);
    }
    floors.push(floorIds);
  }

  // 2. 创建第 20 层最终 BOSS 节点
  const bossId = 'f20_boss';
  nodes[bossId] = {
    id: bossId,
    floor: GAME_CONSTANTS.MAP_TOTAL_FLOORS,
    col: 3,
    type: 'boss',
    nextIds: [],
    prevIds: [],
    visited: false,
  };
  floors.push([bossId]);

  // 3. 建立层间无交叉连线
  for (let f = 1; f < GAME_CONSTANTS.MAP_PATH_FLOORS; f++) {
    const lower = floors[f - 1].map((id) => nodes[id]);
    const upper = floors[f].map((id) => nodes[id]);
    connectFloorLayers(lower, upper, rng);
  }

  // 第 19 层全部汇合到第 20 层 BOSS
  for (const id of floors[GAME_CONSTANTS.MAP_PATH_FLOORS - 1]) {
    nodes[id].nextIds.push(bossId);
    nodes[bossId].prevIds.push(id);
  }

  // 4. 先锁定固定篝火层 (5, 10, 15, 19) 与第 1 层弱怪开局
  for (let f = 1; f <= GAME_CONSTANTS.MAP_PATH_FLOORS; f++) {
    for (const id of floors[f - 1]) {
      if (FIXED_CAMPFIRE_SET.has(f)) {
        nodes[id].type = 'campfire';
      } else if (f === 1) {
        nodes[id].type = 'weak_enemy';
      }
    }
  }

  // 5. 逐层按严格概率与不相邻规则分配第 2~18 层节点类型
  for (let f = 2; f <= GAME_CONSTANTS.MAP_PATH_FLOORS - 1; f++) {
    if (FIXED_CAMPFIRE_SET.has(f)) continue;

    // 紧邻固定篝火层的楼层（如 4, 6, 9, 11, 14, 16, 18）绝不能再刷篝火
    const nextFloorIsFixedCampfire = FIXED_CAMPFIRE_SET.has(f + 1);
    const prevFloorIsFixedCampfire = FIXED_CAMPFIRE_SET.has(f - 1);

    for (const id of floors[f - 1]) {
      const node = nodes[id];
      const hasParentCampfire = node.prevIds.some((pid) => nodes[pid].type === 'campfire');
      const hasParentMerchant = node.prevIds.some((pid) => nodes[pid].type === 'merchant');

      const canBeCampfire = !nextFloorIsFixedCampfire && !prevFloorIsFixedCampfire && !hasParentCampfire;
      const canBeMerchant = !hasParentMerchant;
      const canBeElite = f > GAME_CONSTANTS.MAP_WEAK_ONLY_UNTIL_FLOOR;

      const pElite = canBeElite ? GAME_CONSTANTS.MAP_ELITE_RATE : 0;
      const pEvent = GAME_CONSTANTS.MAP_EVENT_RATE;
      const pMerchant = canBeMerchant ? GAME_CONSTANTS.MAP_MERCHANT_RATE : 0;
      const pCampfire = canBeCampfire ? GAME_CONSTANTS.MAP_CAMPFIRE_RATE : 0;

      const r = rng.next();
      if (r < pElite) {
        node.type = 'elite';
      } else if (r < pElite + pEvent) {
        node.type = 'event';
      } else if (r < pElite + pEvent + pMerchant) {
        node.type = 'merchant';
      } else if (r < pElite + pEvent + pMerchant + pCampfire) {
        node.type = 'campfire';
      } else {
        // 小怪池：前 6 层 100% 弱怪；6 层后每层增加 8% 强怪池概率
        if (f <= GAME_CONSTANTS.MAP_WEAK_ONLY_UNTIL_FLOOR) {
          node.type = 'weak_enemy';
        } else {
          const strongProb = Math.min(
            1,
            (f - GAME_CONSTANTS.MAP_WEAK_ONLY_UNTIL_FLOOR) *
              GAME_CONSTANTS.MAP_STRONG_RATE_INCREMENT_PER_FLOOR,
          );
          node.type = rng.chance(strongProb) ? 'strong_enemy' : 'weak_enemy';
        }
      }
    }
  }

  // 6. 保底校验：全图至少刷新 1 个小贩，且小贩不与小贩相邻
  const merchantNodes = Object.values(nodes).filter((n) => n.type === 'merchant');
  if (merchantNodes.length < GAME_CONSTANTS.MAP_MIN_MERCHANTS) {
    const candidates = Object.values(nodes).filter((n) => {
      if (n.floor <= 1 || n.floor >= GAME_CONSTANTS.MAP_TOTAL_FLOORS) return false;
      if (FIXED_CAMPFIRE_SET.has(n.floor)) return false;
      if (n.type === 'merchant' || n.type === 'campfire') return false;
      const adjMerchant =
        n.prevIds.some((pid) => nodes[pid].type === 'merchant') ||
        n.nextIds.some((nid) => nodes[nid].type === 'merchant');
      return !adjMerchant;
    });

    if (candidates.length > 0) {
      const chosen = rng.pick(candidates);
      chosen.type = 'merchant';
    }
  }

  // 7. 统计信息
  const countsByType: Record<MapNodeType, number> = {
    weak_enemy: 0,
    strong_enemy: 0,
    elite: 0,
    campfire: 0,
    merchant: 0,
    event: 0,
    boss: 0,
  };
  for (const n of Object.values(nodes)) {
    countsByType[n.type]++;
  }

  const map: GameMap = {
    seed,
    nodes,
    floors,
    stats: {
      nonBossCount: Object.values(nodes).filter((n) => n.floor <= GAME_CONSTANTS.MAP_PATH_FLOORS).length,
      countsByType,
    },
  };

  const validation = validateGameMap(map);
  if (!validation.valid) {
    throw new Error(`Generated invalid map for seed ${seed}: ${validation.errors.join('; ')}`);
  }

  return map;
}
