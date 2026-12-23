/**
 * 《wasteland》2.5D 战损立牌沙盘战斗主视图（CombatView）
 *
 * 严格贯彻《杀戮尖塔》极速手感铁律：
 * - 玩家回合 0ms 瞬时出牌、绝不锁输入，支持 1 秒连拍多张牌；
 * - 三重高效操作兼容：拖拽出牌（带分段红色贝塞尔箭链）+ 点击出牌 + 键盘快捷键（1-9/0 选打、右键/Esc 取消、E 结束回合）；
 * - 敌方回合极速轻跳步进（默认 160ms/敌，快速模式 75ms/敌），点击或按键可瞬跳；
 * - 零 React 帧重绘 3D-to-2D 锚点投影 HUD + 自动错位防重叠伤害飘字；
 * - 完整保留右键 3D 敌方立牌或血条直达【废土图鉴】。
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Skull, Flame, SkipForward, AlertTriangle, Zap } from 'lucide-react';
import { GAME_CONSTANTS } from '../data/constants';
import { getCardPlayability, previewCardDamage } from '../engine/combatEngine';
import type { CardInstance, CombatState, EnemyInstance } from '../engine/types';
import { useSettings } from '../services/settings';
import type {
  DioramaStageController,
  ProjectedActorAnchor,
  StagePopupSignal,
} from '../stage3d/DioramaStageController';
import { CardComponent } from './CardComponent';
import { DeckModal } from './DeckModal';
import { ActorHudOverlay, type ActorHudOverlayHandle } from './combat/ActorHudOverlay';
import { DioramaStageCanvas } from './combat/DioramaStageCanvas';
import {
  TargetingArrowOverlay,
  type TargetingArrowState,
} from './combat/TargetingArrowOverlay';

interface CombatViewProps {
  combat: CombatState;
  hotkeysBlocked?: boolean;
  onPlayCard: (cardUid: string, targetEnemyUid: string | null) => void;
  onEndTurn: () => void;
  onInspectCard?: (cardId: string) => void;
  onInspectEnemy?: (templateId: string) => void;
}

interface ActiveDragState {
  card: CardInstance;
  startX: number;
  startY: number;
  originX: number;
  originY: number;
  dragging: boolean;
}

const DRAG_THRESHOLD_PX = 8;

export const CombatView: React.FC<CombatViewProps> = ({
  combat,
  hotkeysBlocked = false,
  onPlayCard,
  onEndTurn,
  onInspectCard,
  onInspectEnemy,
}) => {
  const settings = useSettings();

  const [selectedCardUid, setSelectedCardUid] = useState<string | null>(null);
  const [selectedTargetUid, setSelectedTargetUid] = useState<string | null>(null);
  const [hoveredEnemyUid, setHoveredEnemyUid] = useState<string | null>(null);
  const [draggingCardUid, setDraggingCardUid] = useState<string | null>(null);
  const [arrowState, setArrowState] = useState<TargetingArrowState | null>(null);
  const [inspectPile, setInspectPile] = useState<'draw' | 'discard' | 'exhaust' | null>(null);
  const [flashBanner, setFlashBanner] = useState<string | null>(null);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const dockRef = useRef<HTMLDivElement | null>(null);
  const controllerRef = useRef<DioramaStageController | null>(null);
  const hudRef = useRef<ActorHudOverlayHandle | null>(null);
  const cardBtnRefs = useRef<Map<string, HTMLButtonElement>>(new Map());

  const dragRef = useRef<ActiveDragState | null>(null);
  const suppressClickRef = useRef(false);
  const pointerPosRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });

  const livingEnemies = combat.enemies.filter((e) => e.hp > 0);
  const activeTarget: EnemyInstance | undefined =
    livingEnemies.find((e) => e.uid === hoveredEnemyUid) ??
    livingEnemies.find((e) => e.uid === selectedTargetUid) ??
    livingEnemies[0];

  const selectedCard = selectedCardUid
    ? combat.hand.find((c) => c.uid === selectedCardUid) ?? null
    : null;
  const draggingCard = draggingCardUid
    ? combat.hand.find((c) => c.uid === draggingCardUid) ?? null
    : null;
  const aimingCard = draggingCard ?? selectedCard;
  const aimingActive = Boolean(aimingCard);

  // 若选中牌已离开手牌，自动清理选中态与箭链
  useEffect(() => {
    if (selectedCardUid && !combat.hand.some((c) => c.uid === selectedCardUid)) {
      setSelectedCardUid(null);
      if (!dragRef.current?.dragging) {
        setArrowState(null);
      }
    }
  }, [combat.hand, selectedCardUid]);

  // 阿拉斯加【击昏】高亮横幅（非阻塞，2.2s 自动淡出）
  useEffect(() => {
    if (combat.lastEvents.length === 0) return;
    const stunEv = combat.lastEvents.find((e) => e.type === 'dog_stunned');
    if (stunEv && stunEv.type === 'dog_stunned') {
      setFlashBanner(
        `阿拉斯加被【击昏】！${
          stunEv.overflowNegated > 0
            ? `替主人完美挡下 ${stunEv.overflowNegated} 点溢出伤害！`
            : '战后将自动恢复满血！'
        }`,
      );
      const timer = window.setTimeout(() => setFlashBanner(null), 2300);
      return () => window.clearTimeout(timer);
    }
  }, [combat.lastEvents]);

  const cancelTargeting = useCallback(() => {
    setSelectedCardUid(null);
    setDraggingCardUid(null);
    setArrowState(null);
    dragRef.current = null;
  }, []);

  /**
   * 0ms 瞬时出牌入口：绝不加锁、绝不阻塞！
   * 若敌方回合最后几十毫秒仍有未播完的轻跳，先瞬结再立即出牌。
   */
  const fireCardImmediate = useCallback(
    (card: CardInstance, targetUid: string | null) => {
      if (combat.phase !== 'player') return;
      const check = getCardPlayability(combat, card);
      if (!check.playable) return;

      controllerRef.current?.flushPendingSteps();
      cancelTargeting();
      onPlayCard(card.uid, targetUid);
    },
    [combat, cancelTargeting, onPlayCard],
  );

  const triggerEndTurn = useCallback(() => {
    if (combat.phase !== 'player') return;
    controllerRef.current?.flushPendingSteps();
    cancelTargeting();
    onEndTurn();
  }, [combat.phase, cancelTargeting, onEndTurn]);

  // 辅助：获取某张手牌在屏幕中的顶部中心点（贝塞尔箭链起点）
  const getCardOriginPoint = useCallback((cardUid: string): { x: number; y: number } => {
    const btn = cardBtnRefs.current.get(cardUid);
    if (btn) {
      const rect = btn.getBoundingClientRect();
      return { x: rect.left + rect.width * 0.5, y: rect.top + 14 };
    }
    return { x: window.innerWidth * 0.5, y: window.innerHeight - 160 };
  }, []);

  // 点击选牌进入瞄准态时，实时让红色贝塞尔箭链跟随鼠标指针
  useEffect(() => {
    if (!selectedCard || draggingCardUid) return;

    const updateAimArrow = (clientX: number, clientY: number) => {
      pointerPosRef.current = { x: clientX, y: clientY };
      const origin = getCardOriginPoint(selectedCard.uid);
      const ctrl = controllerRef.current;
      const picked = ctrl?.pickEnemyAtClientPoint(clientX, clientY) ?? null;

      let endX = clientX;
      let endY = clientY;
      let locked = false;

      if (picked?.enemyUid && ctrl && stageRef.current) {
        const center = ctrl.getActorScreenCenter(picked.enemyUid);
        if (center) {
          const stageRect = stageRef.current.getBoundingClientRect();
          endX = stageRect.left + center.x;
          endY = stageRect.top + center.y;
          locked = true;
        }
      }

      setArrowState({
        startX: origin.x,
        startY: origin.y,
        endX,
        endY,
        locked,
        mode: selectedCard.target === 'single_enemy' ? 'attack' : 'self',
      });
    };

    const onMove = (e: PointerEvent) => updateAimArrow(e.clientX, e.clientY);
    const onContext = (e: MouseEvent) => {
      e.preventDefault();
      cancelTargeting();
    };

    // 初始先指向当前鼠标位置或默认目标中心
    if (pointerPosRef.current.x > 0 || pointerPosRef.current.y > 0) {
      updateAimArrow(pointerPosRef.current.x, pointerPosRef.current.y);
    } else if (activeTarget && controllerRef.current && stageRef.current) {
      const center = controllerRef.current.getActorScreenCenter(activeTarget.uid);
      const stageRect = stageRef.current.getBoundingClientRect();
      if (center) {
        updateAimArrow(stageRect.left + center.x, stageRect.top + center.y);
      }
    }

    window.addEventListener('pointermove', onMove);
    window.addEventListener('contextmenu', onContext);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('contextmenu', onContext);
    };
  }, [selectedCard, draggingCardUid, activeTarget, getCardOriginPoint, cancelTargeting]);

  // 拖拽出牌（PointerDown -> Move > 8px -> Raycaster 锁敌 / 越线释放）
  const handleCardPointerDown = (
    card: CardInstance,
    e: React.PointerEvent<HTMLButtonElement>,
  ) => {
    if (e.button !== 0) return;
    if (combat.phase !== 'player') return;
    const check = getCardPlayability(combat, card);
    if (!check.playable) return;

    controllerRef.current?.flushPendingSteps();

    const origin = getCardOriginPoint(card.uid);
    dragRef.current = {
      card,
      startX: e.clientX,
      startY: e.clientY,
      originX: origin.x,
      originY: origin.y,
      dragging: false,
    };

    const onMove = (ev: PointerEvent) => {
      const draft = dragRef.current;
      if (!draft) return;
      pointerPosRef.current = { x: ev.clientX, y: ev.clientY };

      const dist = Math.hypot(ev.clientX - draft.startX, ev.clientY - draft.startY);
      if (!draft.dragging && dist >= DRAG_THRESHOLD_PX) {
        draft.dragging = true;
        setDraggingCardUid(draft.card.uid);
        setSelectedCardUid(null);
      }

      if (!draft.dragging) return;

      const ctrl = controllerRef.current;
      const isSingleEnemy = draft.card.target === 'single_enemy';

      if (isSingleEnemy) {
        const hovered = ctrl?.handlePointerMove(ev.clientX, ev.clientY) ?? null;
        let endX = ev.clientX;
        let endY = ev.clientY;
        let locked = false;

        if (hovered && ctrl && stageRef.current) {
          const center = ctrl.getActorScreenCenter(hovered);
          if (center) {
            const stageRect = stageRef.current.getBoundingClientRect();
            endX = stageRect.left + center.x;
            endY = stageRect.top + center.y;
            locked = true;
          }
        }

        setArrowState({
          startX: draft.originX,
          startY: draft.originY,
          endX,
          endY,
          locked,
          mode: 'attack',
        });
      } else {
        const dockTop = dockRef.current?.getBoundingClientRect().top ?? window.innerHeight - 250;
        const readyToCast = ev.clientY < dockTop - 16;
        setArrowState({
          startX: draft.originX,
          startY: draft.originY,
          endX: ev.clientX,
          endY: ev.clientY,
          locked: readyToCast,
          mode: 'self',
        });
      }
    };

    const cleanup = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
      window.removeEventListener('contextmenu', onRightCancel);
    };

    const onRightCancel = (ev: MouseEvent) => {
      if (dragRef.current?.dragging) {
        ev.preventDefault();
        suppressClickRef.current = true;
        cleanup();
        cancelTargeting();
      }
    };

    const onCancel = () => {
      cleanup();
      cancelTargeting();
    };

    const onUp = (ev: PointerEvent) => {
      const draft = dragRef.current;
      cleanup();
      dragRef.current = null;
      if (!draft) return;

      if (!draft.dragging) {
        // 未达到拖拽阈值，交由 onClick 执行极速点击出牌
        return;
      }

      suppressClickRef.current = true;
      window.setTimeout(() => {
        suppressClickRef.current = false;
      }, 0);

      if (draft.card.target === 'single_enemy') {
        const picked = controllerRef.current?.pickEnemyAtClientPoint(ev.clientX, ev.clientY);
        if (picked?.enemyUid) {
          setSelectedTargetUid(picked.enemyUid);
          fireCardImmediate(draft.card, picked.enemyUid);
        } else {
          cancelTargeting();
        }
      } else {
        const dockTop = dockRef.current?.getBoundingClientRect().top ?? window.innerHeight - 250;
        if (ev.clientY < dockTop - 16) {
          fireCardImmediate(draft.card, null);
        } else {
          cancelTargeting();
        }
      }
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
    window.addEventListener('contextmenu', onRightCancel);
  };

  // 点击手牌（极速 StS 规则：单敌直打 / 多敌选牌后点敌或双击直打）
  const handleCardClick = (card: CardInstance) => {
    if (suppressClickRef.current) {
      suppressClickRef.current = false;
      return;
    }
    const check = getCardPlayability(combat, card);
    if (!check.playable) return;

    if (card.target === 'single_enemy') {
      if (livingEnemies.length === 1) {
        fireCardImmediate(card, livingEnemies[0].uid);
      } else if (selectedCardUid === card.uid && activeTarget) {
        fireCardImmediate(card, activeTarget.uid);
      } else {
        setSelectedCardUid(card.uid);
      }
      return;
    }

    fireCardImmediate(card, null);
  };

  // 点击 3D 敌方立牌或投影血条牌
  const handleEnemyClick = useCallback(
    (enemyUid: string) => {
      const target = combat.enemies.find((e) => e.uid === enemyUid && e.hp > 0);
      if (!target) return;
      setSelectedTargetUid(target.uid);
      if (selectedCardUid) {
        const card = combat.hand.find((c) => c.uid === selectedCardUid);
        if (card && card.target === 'single_enemy') {
          fireCardImmediate(card, target.uid);
        }
      }
    },
    [combat.enemies, combat.hand, selectedCardUid, fireCardImmediate],
  );

  // StS 键盘快捷键：1-9/0 选打手牌、Tab 切换锁定目标、Esc 取消、E 结束回合
  useEffect(() => {
    if (hotkeysBlocked || inspectPile !== null) return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      // 敌方回合快速步进期间按任意有效键立即瞬结
      if (controllerRef.current?.hasPendingSteps()) {
        controllerRef.current.flushPendingSteps();
      }

      if (e.key === 'Escape') {
        if (selectedCardUid || draggingCardUid) {
          e.preventDefault();
          cancelTargeting();
        }
        return;
      }

      if (e.key === 'e' || e.key === 'E') {
        e.preventDefault();
        triggerEndTurn();
        return;
      }

      if (e.key === 'Tab' && livingEnemies.length > 1) {
        e.preventDefault();
        const curIdx = livingEnemies.findIndex((en) => en.uid === activeTarget?.uid);
        const nextEnemy = livingEnemies[(curIdx + 1) % livingEnemies.length];
        if (nextEnemy) setSelectedTargetUid(nextEnemy.uid);
        return;
      }

      // 1..9 -> 索引 0..8；0 -> 索引 9
      if (e.key >= '0' && e.key <= '9') {
        const idx = e.key === '0' ? 9 : Number(e.key) - 1;
        const card = combat.hand[idx];
        if (!card) return;
        e.preventDefault();

        const check = getCardPlayability(combat, card);
        if (!check.playable) return;

        if (card.target === 'single_enemy') {
          if (livingEnemies.length === 1) {
            fireCardImmediate(card, livingEnemies[0].uid);
          } else if (selectedCardUid === card.uid && activeTarget) {
            fireCardImmediate(card, activeTarget.uid);
          } else {
            setSelectedCardUid(card.uid);
          }
        } else {
          fireCardImmediate(card, null);
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    hotkeysBlocked,
    inspectPile,
    combat,
    livingEnemies,
    activeTarget,
    selectedCardUid,
    draggingCardUid,
    cancelTargeting,
    fireCardImmediate,
    triggerEndTurn,
  ]);

  const handleProjectedAnchors = useCallback((anchors: Map<string, ProjectedActorAnchor>) => {
    hudRef.current?.syncAnchors(anchors);
  }, []);

  const handleSpawnPopup = useCallback((signal: StagePopupSignal) => {
    hudRef.current?.spawnPopup(signal);
  }, []);

  const tierBadge =
    combat.encounterTier === 'weak'
      ? '弱怪池 · 1次卡牌奖励'
      : combat.encounterTier === 'strong'
        ? '强怪池 · 2次卡牌奖励'
        : combat.encounterTier === 'elite'
          ? '精英遭遇 · 2次卡牌 + 1遗物'
          : '第20层 · 最终首领战';

  return (
    <div className="wl-combat-root">
      {/* 2.5D 废土立体微缩剧场 / 战损立牌沙盘 */}
      <div ref={stageRef} className="wl-combat-stage wl-combat-stage--3d">
        <DioramaStageCanvas
          combat={combat}
          selectedTargetUid={activeTarget?.uid ?? null}
          hoveredEnemyUid={hoveredEnemyUid}
          aimingActive={aimingActive}
          fastCombatMode={settings.fastCombatMode}
          reduceMotion={settings.reduceMotion}
          controllerRef={controllerRef}
          onProjectedAnchors={handleProjectedAnchors}
          onSpawnPopup={handleSpawnPopup}
          onHoverEnemyChange={setHoveredEnemyUid}
          onEnemyClick={handleEnemyClick}
          onEnemyRightClick={(templateId) => onInspectEnemy?.(templateId)}
          onStageEmptyClick={cancelTargeting}
        />

        {/* 零 React 帧重绘 3D-to-2D 锚点投影 HUD + 错位伤害飘字 */}
        <ActorHudOverlay
          ref={hudRef}
          combat={combat}
          selectedTargetUid={activeTarget?.uid ?? null}
          hoveredEnemyUid={hoveredEnemyUid}
          aimingActive={aimingActive}
          onSelectEnemy={handleEnemyClick}
          onInspectEnemy={onInspectEnemy}
        />

        {/* 顶部遭遇战轻量标签栏 */}
        <div className="wl-combat-banner wl-combat-banner--3d">
          <div className="wl-combat-banner__left">
            <span className={`wl-tier-pill wl-tier-pill--${combat.encounterTier}`}>
              {tierBadge}
            </span>
            <span className="wl-encounter-title-chip">{combat.encounterName}</span>
          </div>
          <div className="wl-combat-banner__right">
            {settings.fastCombatMode && (
              <span className="wl-fast-mode-chip" title="设置内已开启快速战斗模式（75ms/敌）">
                <Zap size={12} />
                <span>极速</span>
              </span>
            )}
            <span className="wl-turn-chip">第 {combat.turn} 回合</span>
          </div>
        </div>

        {/* 阿拉斯加击昏 / 护主免溢出顶栏高亮播报 */}
        {flashBanner && (
          <div className="wl-flash-banner">
            <AlertTriangle size={16} />
            <span>{flashBanner}</span>
          </div>
        )}

        {/* 底部微型战报栏（贴近沙盘右上/右下边缘，零遮挡立牌） */}
        <div className="wl-combat-log wl-combat-log--3d">
          {combat.logs.slice(-3).map((line, i) => (
            <div key={i} className="wl-combat-log__line">
              ▸ {line}
            </div>
          ))}
        </div>
      </div>

      {/* 底部手牌区与能量控制台 */}
      <div ref={dockRef} className="wl-hand-dock">
        <div className="wl-dock-left">
          <div className="wl-energy-orb" title="本回合剩余费用">
            <Flame size={16} />
            <strong>
              {combat.energy}/{combat.maxEnergy}
            </strong>
            <span>费用</span>
          </div>

          <button
            type="button"
            className="wl-pile-btn"
            onClick={() => setInspectPile('draw')}
          >
            <span>抽牌堆</span>
            <strong>{combat.drawPile.length}</strong>
          </button>
        </div>

        <div className="wl-hand-center">
          <div className="wl-hand-header">
            <span>
              手牌 {combat.hand.length} / {GAME_CONSTANTS.MAX_HAND_SIZE}
            </span>
            {aimingCard ? (
              <span className="wl-aim-tip">
                {aimingCard.target === 'single_enemy'
                  ? '指向敌方 3D 立牌释放 · 右键/Esc 取消'
                  : '拖至上方沙盘释放 · 右键/Esc 取消'}
              </span>
            ) : (
              <span className="wl-aim-tip">
                拖拽或点击出牌 · 数字键 1-9/0 速打 · E 结束回合 · 右键敌方立牌查图鉴
              </span>
            )}
          </div>

          <div className="wl-hand-fan">
            {combat.hand.map((card, index) => {
              const check = getCardPlayability(combat, card);
              const dmg =
                card.damage !== undefined
                  ? previewCardDamage(combat, card, activeTarget)
                  : undefined;
              const hotkeyLabel = index < 9 ? String(index + 1) : index === 9 ? '0' : undefined;

              return (
                <div
                  key={card.uid}
                  className="wl-hand-card-slot"
                  ref={(el) => {
                    const btn = el?.querySelector('button') ?? null;
                    if (btn) cardBtnRefs.current.set(card.uid, btn);
                    else cardBtnRefs.current.delete(card.uid);
                  }}
                >
                  <CardComponent
                    card={card}
                    displayDamage={dmg}
                    selected={selectedCardUid === card.uid}
                    dragging={draggingCardUid === card.uid}
                    shortcutKey={hotkeyLabel}
                    disabled={!check.playable}
                    disabledReason={check.reason}
                    onClick={() => handleCardClick(card)}
                    onPointerDown={(e) => handleCardPointerDown(card, e)}
                    onInspect={
                      onInspectCard
                        ? () => {
                            if (selectedCardUid || draggingCardUid) {
                              cancelTargeting();
                            } else {
                              onInspectCard(card.id);
                            }
                          }
                        : undefined
                    }
                  />
                </div>
              );
            })}
          </div>
        </div>

        <div className="wl-dock-right">
          <button
            type="button"
            className="wl-end-turn-btn"
            disabled={combat.phase !== 'player'}
            onClick={triggerEndTurn}
            title="结束当前回合（快捷键 E）"
          >
            <SkipForward size={18} />
            <span>结束回合 (E)</span>
          </button>

          <div className="wl-pile-row">
            <button
              type="button"
              className="wl-pile-btn"
              onClick={() => setInspectPile('discard')}
            >
              <span>弃牌堆</span>
              <strong>{combat.discardPile.length}</strong>
            </button>
            {combat.exhaustPile.length > 0 && (
              <button
                type="button"
                className="wl-pile-btn wl-pile-btn--sm"
                onClick={() => setInspectPile('exhaust')}
              >
                <Skull size={12} />
                <strong>{combat.exhaustPile.length}</strong>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* 全屏分段红色贝塞尔瞄准箭链（pointer-events: none） */}
      <TargetingArrowOverlay arrow={arrowState} />

      {inspectPile && (
        <DeckModal
          title={
            inspectPile === 'draw'
              ? '抽牌堆（无序预览）'
              : inspectPile === 'discard'
                ? '弃牌堆'
                : '消耗堆'
          }
          cards={
            inspectPile === 'draw'
              ? combat.drawPile
              : inspectPile === 'discard'
                ? combat.discardPile
                : combat.exhaustPile
          }
          onInspectCard={
            onInspectCard
              ? (cardId) => {
                  setInspectPile(null);
                  onInspectCard(cardId);
                }
              : undefined
          }
          onClose={() => setInspectPile(null)}
        />
      )}
    </div>
  );
};
