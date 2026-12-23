/**
 * Three.js 2.5D 微缩剧场总控（DioramaStageController）
 *
 * 职责：
 * - 管理原生 WebGLRenderer（PCFSoftShadowMap + ACESFilmicToneMapping + 限幅像素比）；
 * - 同步 CombatState 中的英雄、阿拉斯加与 1–3 名敌方立牌（稳定键复用，切场自动重建）；
 * - 通过 StageEventScheduler 实现玩家 0ms 并发反馈 + 敌方回合 StS 轻跳步进；
 * - 提供 Raycaster 屏幕拾取（悬停锁敌 / 拖拽锁敌 / 右键查图鉴），零抖动；
 * - 每帧输出 3D-to-2D 屏幕投影锚点（直接驱动 DOM transform，零 React 帧重绘）；
 * - 完整处理 WebGL Context Lost / Restored 与彻底 dispose()。
 */
import * as THREE from 'three';
import {
  ALLY_SLOTS,
  getEnemyFormationSlots,
  getStandeeSpec,
} from '../data/standeeManifest';
import type { CombatEvent, CombatState } from '../engine/types';
import { audioEngine } from '../services/audioEngine';
import { DioramaWorld } from './dioramaWorld';
import { StandeeActor } from './standeeActor';
import {
  planStageDispatch,
  StageEventScheduler,
  type StageDispatchBatch,
} from './stageEventBridge';
import { VfxSystem } from './vfxSystem';

export interface ProjectedActorAnchor {
  actorId: string;
  headX: number;
  headY: number;
  centerX: number;
  centerY: number;
  footX: number;
  footY: number;
  visible: boolean;
}

export type FloatingPopupKind =
  | 'damage'
  | 'bullet'
  | 'dog_attack'
  | 'block'
  | 'enemy_hit'
  | 'guard_overflow'
  | 'buff'
  | 'debuff';

export interface StagePopupSignal {
  actorId: string;
  text: string;
  subText?: string;
  kind: FloatingPopupKind;
  critical?: boolean;
}

export interface PickedActorInfo {
  actorId: string;
  enemyUid: string | null;
  templateId: string | null;
  role: 'hero' | 'dog' | 'enemy';
}

export interface StageControllerCallbacks {
  onProjectedAnchors?: (anchors: Map<string, ProjectedActorAnchor>) => void;
  onSpawnPopup?: (signal: StagePopupSignal) => void;
  onHoverEnemyChange?: (enemyUid: string | null) => void;
  onWebglError?: (message: string) => void;
  onContextLostChange?: (lost: boolean) => void;
}

export class DioramaStageController {
  private readonly canvas: HTMLCanvasElement;
  private readonly callbacks: StageControllerCallbacks;

  private renderer: THREE.WebGLRenderer | null = null;
  private world: DioramaWorld;
  private vfx: VfxSystem;

  private readonly actors = new Map<string, StandeeActor>();
  private readonly enemyUidToActorId = new Map<string, string>();
  private readonly hitColliders: THREE.Object3D[] = [];
  private readonly raycaster = new THREE.Raycaster();
  private readonly ndc = new THREE.Vector2();
  private readonly projectedMap = new Map<string, ProjectedActorAnchor>();
  private readonly projVec = new THREE.Vector3();

  private readonly scheduler: StageEventScheduler;

  private rafId = 0;
  private lastTimeMs = 0;
  private elapsedSec = 0;
  private width = 1200;
  private height = 520;
  private contextLost = false;
  private disposed = false;

  private hoveredEnemyUid: string | null = null;
  private selectedTargetUid: string | null = null;
  private aimingActive = false;
  private fastCombatMode = false;
  private reduceMotion = false;

  private encounterSignature = '';
  private lastDispatchedEventsRef: CombatEvent[] | null = null;
  private cachedCombat: CombatState | null = null;

  constructor(canvas: HTMLCanvasElement, callbacks: StageControllerCallbacks = {}) {
    this.canvas = canvas;
    this.callbacks = callbacks;

    this.width = Math.max(1, canvas.clientWidth || 1200);
    this.height = Math.max(1, canvas.clientHeight || 520);

    this.world = new DioramaWorld(this.width / this.height);
    this.vfx = new VfxSystem(this.world.scene);

    this.scheduler = new StageEventScheduler((batch) => this.executeEventBatch(batch));

    this.initRenderer();
    this.bindContextEvents();
    this.startLoop();
  }

  private initRenderer(): void {
    try {
      const renderer = new THREE.WebGLRenderer({
        canvas: this.canvas,
        antialias: true,
        alpha: false,
        powerPreference: 'high-performance',
      });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.setSize(this.width, this.height, false);
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.08;
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      this.renderer = renderer;
    } catch (err) {
      this.renderer = null;
      this.callbacks.onWebglError?.(
        err instanceof Error ? err.message : 'WebGL 初始化失败，已切换至平面备用展示',
      );
    }
  }

  private readonly handleContextLost = (e: Event): void => {
    e.preventDefault();
    this.contextLost = true;
    this.callbacks.onContextLostChange?.(true);
  };

  private readonly handleContextRestored = (): void => {
    this.contextLost = false;
    this.callbacks.onContextLostChange?.(false);
    if (this.renderer) {
      this.renderer.setSize(this.width, this.height, false);
    }
  };

  private bindContextEvents(): void {
    this.canvas.addEventListener('webglcontextlost', this.handleContextLost, false);
    this.canvas.addEventListener('webglcontextrestored', this.handleContextRestored, false);
  }

  resize(width: number, height: number): void {
    const w = Math.max(1, Math.floor(width));
    const h = Math.max(1, Math.floor(height));
    if (w === this.width && h === this.height) return;
    this.width = w;
    this.height = h;
    this.world.resize(w, h);
    if (this.renderer && !this.contextLost) {
      this.renderer.setSize(w, h, false);
    }
    this.emitProjectedAnchors();
  }

  setOptions(opts: { fastCombatMode?: boolean; reduceMotion?: boolean }): void {
    if (opts.fastCombatMode !== undefined) {
      this.fastCombatMode = opts.fastCombatMode;
    }
    if (opts.reduceMotion !== undefined) {
      this.reduceMotion = opts.reduceMotion;
      this.world.setReduceMotion(opts.reduceMotion);
      this.vfx.setReduceMotion(opts.reduceMotion);
      for (const actor of this.actors.values()) {
        actor.setReduceMotion(opts.reduceMotion);
      }
    }
  }

  setTargetingVisuals(opts: {
    selectedTargetUid: string | null;
    hoveredEnemyUid: string | null;
    aimingActive: boolean;
  }): void {
    this.selectedTargetUid = opts.selectedTargetUid;
    this.hoveredEnemyUid = opts.hoveredEnemyUid;
    this.aimingActive = opts.aimingActive;

    const focusUid = opts.hoveredEnemyUid ?? opts.selectedTargetUid;
    let focusActor: StandeeActor | undefined;

    for (const actor of this.actors.values()) {
      if (actor.spec.role === 'enemy' && actor.enemyUid) {
        const isHov = actor.enemyUid === opts.hoveredEnemyUid;
        const isTar = actor.enemyUid === opts.selectedTargetUid;
        actor.setHighlightState({
          hovered: isHov,
          targeted: isTar,
          aiming: opts.aimingActive && isHov,
        });
        if (actor.enemyUid === focusUid) {
          focusActor = actor;
        }
      }
    }

    // 悬停或瞄准某敌人时，女枪手与阿拉斯加底座平滑微偏朝向目标（纯视觉响应，零阻塞）
    const hero = this.actors.get('hero');
    const dog = this.actors.get('dog');
    if (focusActor && opts.aimingActive) {
      const targetZ = focusActor.slot.z;
      const heroDelta = Math.max(-0.14, Math.min(0.14, (hero ? hero.slot.z - targetZ : 0) * 0.14));
      const dogDelta = Math.max(-0.14, Math.min(0.14, (dog ? dog.slot.z - targetZ : 0) * 0.14));
      hero?.impulse.setTargetYaw(heroDelta);
      dog?.impulse.setTargetYaw(dogDelta);
    } else {
      hero?.impulse.setTargetYaw(0);
      dog?.impulse.setTargetYaw(0);
    }
  }

  /**
   * 同步 CombatState（重建或更新立牌状态，并按 0ms / 敌方轻跳派发新增战斗事件）
   */
  syncCombatState(combat: CombatState): void {
    this.cachedCombat = combat;
    const sig = `${combat.encounterName}|${combat.enemies.map((e) => e.uid).join(',')}`;
    const isFreshEncounter = sig !== this.encounterSignature;

    if (isFreshEncounter) {
      this.encounterSignature = sig;
      this.scheduler.clear();
      this.vfx.clearAll();
      this.rebuildActors(combat);
      this.lastDispatchedEventsRef = combat.lastEvents;
    }

    // 同步全部单位血量、击昏与死亡姿态（保持立牌状态与逻辑层 100% 一致）
    const hero = this.actors.get('hero');
    hero?.syncCombatVitals(combat.playerHp, combat.playerMaxHp, false, isFreshEncounter);

    const dog = this.actors.get('dog');
    dog?.syncCombatVitals(combat.dogHp, combat.dogMaxHp, combat.dogStunned, isFreshEncounter);

    for (const enemy of combat.enemies) {
      const actor = this.actors.get(enemy.uid);
      actor?.syncCombatVitals(enemy.hp, enemy.maxHp, false, isFreshEncounter);
    }

    // 若 lastEvents 引用发生变化，按 0ms 并发 / 敌方快步进派发视觉反馈
    if (!isFreshEncounter && combat.lastEvents !== this.lastDispatchedEventsRef) {
      this.lastDispatchedEventsRef = combat.lastEvents;
      if (combat.lastEvents.length > 0) {
        const plan = planStageDispatch(combat.lastEvents, {
          fastCombatMode: this.fastCombatMode,
        });
        this.scheduler.enqueue(plan);
      }
    }

    this.emitProjectedAnchors();
  }

  /**
   * 玩家点击或按键时，立即冲刷剩余的敌方轻跳队列（零拖延）
   */
  flushPendingSteps(): void {
    this.scheduler.flushImmediate();
  }

  hasPendingSteps(): boolean {
    return this.scheduler.hasPending();
  }

  /**
   * 屏幕像素坐标 -> Three.js Raycaster 拾取立牌（使用固定不晃动碰撞盒）
   */
  pickActorAtClientPoint(clientX: number, clientY: number): PickedActorInfo | null {
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;

    this.ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1;

    this.raycaster.setFromCamera(this.ndc, this.world.camera);
    const hits = this.raycaster.intersectObjects(this.hitColliders, false);
    for (const hit of hits) {
      if (!hit.object.visible) continue;
      const data = hit.object.userData as PickedActorInfo | undefined;
      if (data) return data;
    }
    return null;
  }

  pickEnemyAtClientPoint(clientX: number, clientY: number): PickedActorInfo | null {
    const picked = this.pickActorAtClientPoint(clientX, clientY);
    if (!picked || picked.role !== 'enemy' || !picked.enemyUid) return null;
    return picked;
  }

  handlePointerMove(clientX: number, clientY: number): string | null {
    const picked = this.pickEnemyAtClientPoint(clientX, clientY);
    const nextUid = picked?.enemyUid ?? null;
    if (nextUid !== this.hoveredEnemyUid) {
      this.hoveredEnemyUid = nextUid;
      this.setTargetingVisuals({
        selectedTargetUid: this.selectedTargetUid,
        hoveredEnemyUid: nextUid,
        aimingActive: this.aimingActive,
      });
      this.callbacks.onHoverEnemyChange?.(nextUid);
    }
    return nextUid;
  }

  getActorScreenCenter(actorId: string): { x: number; y: number } | null {
    const anchor = this.projectedMap.get(actorId);
    if (!anchor || !anchor.visible) return null;
    return { x: anchor.centerX, y: anchor.centerY };
  }

  private rebuildActors(combat: CombatState): void {
    for (const actor of this.actors.values()) {
      this.world.rootGroup.remove(actor.rootGroup);
      actor.dispose();
    }
    this.actors.clear();
    this.enemyUidToActorId.clear();
    this.hitColliders.length = 0;

    // 1. 女枪手
    const heroActor = new StandeeActor({
      actorId: 'hero',
      spec: getStandeeSpec('hero_gunslinger'),
      slot: ALLY_SLOTS.hero,
    });
    heroActor.setReduceMotion(this.reduceMotion);
    this.registerActor(heroActor);

    // 2. 凶恶阿拉斯加（前置站位护卫）
    const dogActor = new StandeeActor({
      actorId: 'dog',
      spec: getStandeeSpec('companion_alaskan'),
      slot: ALLY_SLOTS.dog,
    });
    dogActor.setReduceMotion(this.reduceMotion);
    this.registerActor(dogActor);

    // 3. 敌方立牌（1-3 站位）
    const slots = getEnemyFormationSlots(combat.enemies.length);
    combat.enemies.forEach((enemy, idx) => {
      const spec = getStandeeSpec(enemy.templateId, enemy.accentColor);
      const enemyActor = new StandeeActor({
        actorId: enemy.uid,
        spec,
        slot: slots[idx] ?? slots[slots.length - 1],
        enemyUid: enemy.uid,
        templateId: enemy.templateId,
      });
      enemyActor.setReduceMotion(this.reduceMotion);
      this.registerActor(enemyActor);
      this.enemyUidToActorId.set(enemy.uid, enemy.uid);
    });
  }

  private registerActor(actor: StandeeActor): void {
    this.actors.set(actor.actorId, actor);
    this.world.rootGroup.add(actor.rootGroup);
    this.hitColliders.push(actor.hitCollider);
  }

  /**
   * 真正执行一批视觉、物理、VFX、音效与飘字信号（0ms 瞬发，发后即忘）
   */
  private executeEventBatch(batch: StageDispatchBatch): void {
    const hero = this.actors.get('hero');
    const dog = this.actors.get('dog');
    const now = this.elapsedSec;

    let playedGunSfx = false;
    let playedBiteSfx = false;
    let playedMeleeSfx = false;
    let playedBlockSfx = false;
    let playedSlamSfx = false;
    let playedEnemyStepSfx = false;

    for (const ev of batch.events) {
      switch (ev.type) {
        case 'card_played': {
          if (ev.isBullet) {
            hero?.impulse.triggerGunRecoil(1);
            this.world.triggerMicroShake(0.068, 0.11);
            if (!playedGunSfx) {
              audioEngine.playGunshot();
              audioEngine.playShellCasing(0.15);
              playedGunSfx = true;
            }
          } else if (ev.isDogAttack) {
            dog?.impulse.triggerAttackLunge(1, 1.15);
            if (!playedBiteSfx) {
              audioEngine.playHoundBite();
              playedBiteSfx = true;
            }
          } else if (ev.cardType === 'attack') {
            hero?.impulse.triggerAttackLunge(1, 1.0);
            if (!playedMeleeSfx) {
              audioEngine.playMeleeHit();
              playedMeleeSfx = true;
            }
          } else {
            hero?.impulse.triggerBlockBrace();
            if (ev.blockGain && ev.blockGain > 0 && hero) {
              this.vfx.spawnBlockShield(hero.getWorldAnchors().foot, 1);
              this.callbacks.onSpawnPopup?.({
                actorId: 'hero',
                text: `+${ev.blockGain} 格挡`,
                kind: 'block',
              });
            }
            if (!playedBlockSfx) {
              audioEngine.playBlock();
              playedBlockSfx = true;
            }
          }
          break;
        }

        case 'enemy_damaged': {
          const enemyActor = this.actors.get(ev.enemyUid);
          if (!enemyActor) break;

          const impactWorld = enemyActor.applyHitFeedback(now, {
            impactDirectionX: 1,
            isBullet: ev.isBullet,
            isDogAttack: ev.isDogAttack,
            heavy: Boolean(ev.isBullet || ev.damage >= 20),
          });

          if (ev.isBullet && hero) {
            const muzzle = hero.getWorldAnchors().muzzle;
            this.vfx.spawnGunshotCombo(muzzle, impactWorld);
          } else if (ev.isDogAttack) {
            this.vfx.spawnClawBurst(impactWorld);
          } else {
            this.vfx.spawnMeleeSparks(impactWorld, '#f3d7ad');
          }

          if (ev.killed && !playedSlamSfx) {
            audioEngine.playStandeeSlam();
            playedSlamSfx = true;
          }

          const totalShown = ev.damage;
          this.callbacks.onSpawnPopup?.({
            actorId: ev.enemyUid,
            text: totalShown > 0 ? `-${totalShown}` : ev.blocked > 0 ? `格挡 ${ev.blocked}` : '0',
            subText: ev.blocked > 0 && totalShown > 0 ? `盾挡 ${ev.blocked}` : undefined,
            kind: ev.isBullet ? 'bullet' : ev.isDogAttack ? 'dog_attack' : totalShown > 0 ? 'damage' : 'block',
            critical: Boolean(ev.isBullet || totalShown >= 35),
          });
          break;
        }

        case 'enemy_action': {
          const enemyActor = this.actors.get(ev.enemyUid);
          if (!enemyActor) break;

          if (
            ev.intentType === 'attack' ||
            ev.intentType === 'multi_attack' ||
            ev.intentType === 'attack_defend'
          ) {
            enemyActor.impulse.triggerAttackLunge(-1, 1.0);
            if (!playedEnemyStepSfx) {
              audioEngine.playEnemyStep();
              playedEnemyStepSfx = true;
            }
          } else {
            enemyActor.impulse.triggerBlockBrace();
          }

          if (ev.blockGain && ev.blockGain > 0) {
            this.vfx.spawnBlockShield(enemyActor.getWorldAnchors().foot, -1);
            this.callbacks.onSpawnPopup?.({
              actorId: ev.enemyUid,
              text: `+${ev.blockGain} 盾`,
              kind: 'block',
            });
          }
          if (ev.strengthGain && ev.strengthGain > 0) {
            this.callbacks.onSpawnPopup?.({
              actorId: ev.enemyUid,
              text: `力量 +${ev.strengthGain}`,
              kind: 'buff',
            });
          }
          if (ev.appliedVulnerable && ev.appliedVulnerable > 0) {
            this.callbacks.onSpawnPopup?.({
              actorId: 'hero',
              text: `易伤 +${ev.appliedVulnerable}`,
              kind: 'debuff',
            });
          }
          if (ev.appliedWeak && ev.appliedWeak > 0) {
            this.callbacks.onSpawnPopup?.({
              actorId: 'hero',
              text: `虚弱 +${ev.appliedWeak}`,
              kind: 'debuff',
            });
          }
          break;
        }

        case 'block_absorb': {
          const attacker = ev.enemyUid ? this.actors.get(ev.enemyUid) : undefined;
          attacker?.impulse.triggerAttackLunge(-1, 0.85);
          hero?.impulse.triggerBlockBrace();
          if (hero) {
            this.vfx.spawnBlockShield(hero.getWorldAnchors().foot, 1);
          }
          audioEngine.playBlock();
          this.callbacks.onSpawnPopup?.({
            actorId: 'hero',
            text: `格挡 -${ev.absorbed}`,
            kind: 'block',
          });
          break;
        }

        case 'dog_damaged': {
          const attacker = ev.enemyUid ? this.actors.get(ev.enemyUid) : undefined;
          attacker?.impulse.triggerAttackLunge(-1, 0.9);
          if (dog) {
            const impact = dog.applyHitFeedback(now, { impactDirectionX: -1, heavy: ev.damage >= 14 });
            this.vfx.spawnMeleeSparks(impact, '#f59e0b');
          }
          if (ev.absorbed > 0 && hero) {
            this.vfx.spawnBlockShield(hero.getWorldAnchors().foot, 1);
          }
          audioEngine.playMeleeHit();
          this.callbacks.onSpawnPopup?.({
            actorId: 'dog',
            text: `-${ev.damage}`,
            subText: ev.absorbed > 0 ? `盾代挡 ${ev.absorbed}` : undefined,
            kind: 'enemy_hit',
          });
          break;
        }

        case 'dog_stunned': {
          const attacker = ev.enemyUid ? this.actors.get(ev.enemyUid) : undefined;
          attacker?.impulse.triggerAttackLunge(-1, 1.15);
          if (dog) {
            const impact = dog.applyHitFeedback(now, { impactDirectionX: -1, heavy: true });
            dog.impulse.setPosture('stunned');
            this.vfx.spawnMeleeSparks(impact, '#ef4444');
            if (ev.overflowNegated > 0) {
              this.vfx.spawnGuardOverflowRipple(dog.getWorldAnchors().foot);
              audioEngine.playGuardRipple();
            }
          }
          audioEngine.playStandeeSlam();
          this.world.triggerMicroShake(0.075, 0.12);

          this.callbacks.onSpawnPopup?.({
            actorId: 'dog',
            text: ev.overflowNegated > 0 ? `护主免溢出 -${ev.overflowNegated}` : '阿拉斯加【击昏】',
            subText: ev.damage > 0 ? `承伤 ${ev.damage} · 战后回满` : '战后自动恢复满血',
            kind: 'guard_overflow',
            critical: true,
          });
          break;
        }

        case 'player_damaged': {
          const attacker = ev.enemyUid ? this.actors.get(ev.enemyUid) : undefined;
          attacker?.impulse.triggerAttackLunge(-1, 1.0);
          if (hero) {
            const impact = hero.applyHitFeedback(now, {
              impactDirectionX: -1,
              heavy: ev.damage >= 16,
            });
            this.vfx.spawnMeleeSparks(impact, '#ef4444');
          }
          audioEngine.playMeleeHit();
          if (ev.damage >= 14) {
            this.world.triggerMicroShake(0.055, 0.1);
          }
          this.callbacks.onSpawnPopup?.({
            actorId: 'hero',
            text: ev.damage > 0 ? `-${ev.damage}` : `格挡 ${ev.absorbed}`,
            subText: ev.absorbed > 0 && ev.damage > 0 ? `盾挡 ${ev.absorbed}` : undefined,
            kind: ev.damage > 0 ? 'enemy_hit' : 'block',
            critical: ev.damage >= 20,
          });
          break;
        }

        default:
          break;
      }
    }
  }

  private projectPoint(worldPos: THREE.Vector3): { x: number; y: number; visible: boolean } {
    this.projVec.copy(worldPos).project(this.world.camera);
    const visible = this.projVec.z >= -1 && this.projVec.z <= 1;
    return {
      x: (this.projVec.x * 0.5 + 0.5) * this.width,
      y: (-this.projVec.y * 0.5 + 0.5) * this.height,
      visible,
    };
  }

  private emitProjectedAnchors(): void {
    if (!this.callbacks.onProjectedAnchors) return;
    this.world.camera.updateMatrixWorld();

    for (const actor of this.actors.values()) {
      const w = actor.getWorldAnchors();
      const head = this.projectPoint(w.head);
      const center = this.projectPoint(w.center);
      const foot = this.projectPoint(w.foot);
      this.projectedMap.set(actor.actorId, {
        actorId: actor.actorId,
        headX: head.x,
        headY: head.y,
        centerX: center.x,
        centerY: center.y,
        footX: foot.x,
        footY: foot.y,
        visible: head.visible && foot.visible,
      });
    }
    this.callbacks.onProjectedAnchors(this.projectedMap);
  }

  private startLoop(): void {
    this.lastTimeMs = typeof performance !== 'undefined' ? performance.now() : Date.now();

    const tick = (nowMs: number) => {
      if (this.disposed) return;
      this.rafId = requestAnimationFrame(tick);

      const rawDtMs = Math.min(50, Math.max(0, nowMs - this.lastTimeMs));
      this.lastTimeMs = nowMs;
      const dtSec = rawDtMs * 0.001;
      this.elapsedSec += dtSec;

      this.scheduler.tick(rawDtMs);
      this.world.update(dtSec);
      for (const actor of this.actors.values()) {
        actor.update(dtSec, this.elapsedSec);
      }
      this.vfx.update(dtSec);

      if (this.renderer && !this.contextLost) {
        this.renderer.render(this.world.scene, this.world.camera);
      }

      // 投影坐标仅通过 DOM Ref 更新，零 React 状态重绘
      this.emitProjectedAnchors();
    };

    this.rafId = requestAnimationFrame(tick);
  }

  getCachedCombat(): CombatState | null {
    return this.cachedCombat;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    cancelAnimationFrame(this.rafId);
    this.scheduler.clear();

    this.canvas.removeEventListener('webglcontextlost', this.handleContextLost, false);
    this.canvas.removeEventListener('webglcontextrestored', this.handleContextRestored, false);

    for (const actor of this.actors.values()) {
      this.world.rootGroup.remove(actor.rootGroup);
      actor.dispose();
    }
    this.actors.clear();
    this.enemyUidToActorId.clear();
    this.hitColliders.length = 0;

    this.vfx.dispose();
    this.world.dispose();

    if (this.renderer) {
      this.renderer.dispose();
      this.renderer = null;
    }
  }
}
