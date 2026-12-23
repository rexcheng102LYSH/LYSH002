/**
 * 战斗视觉事件并发桥接器（StageEventBridge）
 *
 * 严格遵守《杀戮尖塔》极速节奏铁律：
 * - 玩家回合出牌事件：0ms 同帧并发派发，绝不排队等待、绝不锁输入；
 * - 敌方回合行动事件：按敌人顺序做 StS 同款干脆轻跳步进（默认 160ms/敌，快速模式 75ms/敌）；
 * - 任意时刻支持 flushImmediate() 瞬间结算剩余敌方演出，绝不拖延玩家下回合出牌。
 *
 * 本模块零 DOM / 零 Three.js 依赖，可直接由 Vitest 做完整时序与并发验证。
 */
import type { CombatEvent } from '../engine/types';

export const ENEMY_STEP_MS_NORMAL = 160;
export const ENEMY_STEP_MS_FAST = 75;
export const MULTI_HIT_SUBSTEP_MS_NORMAL = 45;
export const MULTI_HIT_SUBSTEP_MS_FAST = 24;
export const VICTORY_HOLD_MS_NORMAL = 240;
export const VICTORY_HOLD_MS_FAST = 120;

export interface StageDispatchBatch {
  /** 相对本次批次派发的延迟（毫秒）；玩家回合恒为 0 */
  delayMs: number;
  /** 归属敌方单位 ID（用于敌方回合轻跳步进） */
  actorEnemyUid?: string;
  events: CombatEvent[];
}

export interface StageDispatchPlan {
  mode: 'player_instant' | 'enemy_turn_steps';
  stepIntervalMs: number;
  totalDurationMs: number;
  batches: StageDispatchBatch[];
}

export interface StageDispatchOptions {
  fastCombatMode: boolean;
}

function getEventEnemyGroupKey(ev: CombatEvent): string | null {
  switch (ev.type) {
    case 'enemy_action':
      return ev.enemyUid;
    case 'block_absorb':
    case 'dog_damaged':
    case 'dog_stunned':
    case 'player_damaged':
      return ev.enemyUid ?? ev.enemyName;
    default:
      return null;
  }
}

/**
 * 将引擎输出的 CombatEvent[] 规划为舞台派发计划：
 * - 包含 card_played -> 玩家出牌，0ms 单批全并发派发；
 * - 否则 -> 敌方回合，按敌人行动顺序分组并分配 160ms / 75ms 干脆轻跳间隔。
 */
export function planStageDispatch(
  events: CombatEvent[],
  options: StageDispatchOptions,
): StageDispatchPlan {
  if (events.length === 0) {
    return {
      mode: 'player_instant',
      stepIntervalMs: 0,
      totalDurationMs: 0,
      batches: [],
    };
  }

  const isPlayerAction = events.some((e) => e.type === 'card_played' || e.type === 'enemy_damaged');
  if (isPlayerAction) {
    return {
      mode: 'player_instant',
      stepIntervalMs: 0,
      totalDurationMs: 0,
      batches: [{ delayMs: 0, events: [...events] }],
    };
  }

  const stepMs = options.fastCombatMode ? ENEMY_STEP_MS_FAST : ENEMY_STEP_MS_NORMAL;
  const subStepMs = options.fastCombatMode ? MULTI_HIT_SUBSTEP_MS_FAST : MULTI_HIT_SUBSTEP_MS_NORMAL;

  // 按连续的敌人行动顺序分块（保证同模板两名敌人各自有独立轻跳节拍）
  const enemyGroups: Array<{ key: string; events: CombatEvent[] }> = [];
  for (const ev of events) {
    const key = getEventEnemyGroupKey(ev) ?? 'enemy_misc';
    const last = enemyGroups[enemyGroups.length - 1];
    // 新的 enemy_action 始终开启新敌人步进，避免同 UID 或同名敌人被错误合并
    if (!last || ev.type === 'enemy_action' || last.key !== key) {
      enemyGroups.push({ key, events: [ev] });
    } else {
      last.events.push(ev);
    }
  }

  const batches: StageDispatchBatch[] = [];
  let cursorMs = 0;

  for (const group of enemyGroups) {
    const actionEvs = group.events.filter((e) => e.type === 'enemy_action');
    const hitEvs = group.events.filter((e) => e.type !== 'enemy_action');
    const actorEnemyUid =
      actionEvs[0]?.type === 'enemy_action'
        ? actionEvs[0].enemyUid
        : hitEvs[0] && 'enemyUid' in hitEvs[0]
          ? hitEvs[0].enemyUid
          : undefined;

    if (hitEvs.length <= 1) {
      batches.push({
        delayMs: cursorMs,
        actorEnemyUid,
        events: [...group.events],
      });
      cursorMs += stepMs;
    } else {
      // 多段攻击：第 1 段连同 enemy_action 立即落锤，后续段做极短促微错拍（45ms / 24ms）
      batches.push({
        delayMs: cursorMs,
        actorEnemyUid,
        events: [...actionEvs, hitEvs[0]],
      });
      for (let h = 1; h < hitEvs.length; h++) {
        batches.push({
          delayMs: cursorMs + h * subStepMs,
          actorEnemyUid,
          events: [hitEvs[h]],
        });
      }
      cursorMs += stepMs + (hitEvs.length - 1) * subStepMs;
    }
  }

  const lastDelay = batches.length > 0 ? batches[batches.length - 1].delayMs : 0;
  return {
    mode: 'enemy_turn_steps',
    stepIntervalMs: stepMs,
    totalDurationMs: lastDelay,
    batches,
  };
}

interface PendingBatch {
  dueMs: number;
  batch: StageDispatchBatch;
}

/**
 * 可确定性步进的轻量调度器（支持真实帧时钟驱动 + Vitest 虚拟时间驱动 + 任意点击瞬跳）
 */
export class StageEventScheduler {
  private nowMs = 0;
  private pending: PendingBatch[] = [];
  private readonly onExecuteBatch: (batch: StageDispatchBatch) => void;

  constructor(onExecuteBatch: (batch: StageDispatchBatch) => void) {
    this.onExecuteBatch = onExecuteBatch;
  }

  enqueue(plan: StageDispatchPlan): void {
    // 玩家回合新操作到达前，若有未播完的敌方残余轻跳则立即瞬结，永不阻塞玩家
    if (plan.mode === 'player_instant' && this.pending.length > 0) {
      this.flushImmediate();
    }

    for (const batch of plan.batches) {
      if (batch.delayMs <= 0) {
        this.onExecuteBatch(batch);
      } else {
        this.pending.push({
          dueMs: this.nowMs + batch.delayMs,
          batch,
        });
      }
    }
  }

  tick(dtMs: number): void {
    if (dtMs <= 0) return;
    this.nowMs += dtMs;
    if (this.pending.length === 0) return;

    let idx = 0;
    while (idx < this.pending.length) {
      if (this.pending[idx].dueMs <= this.nowMs) {
        const item = this.pending.splice(idx, 1)[0];
        this.onExecuteBatch(item.batch);
      } else {
        idx++;
      }
    }
  }

  flushImmediate(): void {
    if (this.pending.length === 0) return;
    const copy = this.pending.splice(0, this.pending.length);
    for (const item of copy) {
      this.onExecuteBatch(item.batch);
    }
  }

  hasPending(): boolean {
    return this.pending.length > 0;
  }

  clear(): void {
    this.pending.length = 0;
  }
}
