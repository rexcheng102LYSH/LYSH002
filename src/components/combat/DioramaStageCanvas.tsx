import React, { useEffect, useRef, useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import type { CombatState } from '../../engine/types';
import {
  DioramaStageController,
  type ProjectedActorAnchor,
  type StagePopupSignal,
} from '../../stage3d/DioramaStageController';

interface DioramaStageCanvasProps {
  combat: CombatState;
  selectedTargetUid: string | null;
  hoveredEnemyUid: string | null;
  aimingActive: boolean;
  fastCombatMode: boolean;
  reduceMotion: boolean;
  controllerRef: React.MutableRefObject<DioramaStageController | null>;
  onProjectedAnchors: (anchors: Map<string, ProjectedActorAnchor>) => void;
  onSpawnPopup: (signal: StagePopupSignal) => void;
  onHoverEnemyChange: (enemyUid: string | null) => void;
  onEnemyClick: (enemyUid: string) => void;
  onEnemyRightClick: (templateId: string) => void;
  onStageEmptyClick: () => void;
}

export const DioramaStageCanvas: React.FC<DioramaStageCanvasProps> = ({
  combat,
  selectedTargetUid,
  hoveredEnemyUid,
  aimingActive,
  fastCombatMode,
  reduceMotion,
  controllerRef,
  onProjectedAnchors,
  onSpawnPopup,
  onHoverEnemyChange,
  onEnemyClick,
  onEnemyRightClick,
  onStageEmptyClick,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [webglError, setWebglError] = useState<string | null>(null);
  const [contextLost, setContextLost] = useState(false);

  // 稳定保存最新回调引用，防止重建 Three.js WebGL 上下文
  const callbacksRef = useRef({
    onProjectedAnchors,
    onSpawnPopup,
    onHoverEnemyChange,
    onEnemyClick,
    onEnemyRightClick,
    onStageEmptyClick,
  });
  callbacksRef.current = {
    onProjectedAnchors,
    onSpawnPopup,
    onHoverEnemyChange,
    onEnemyClick,
    onEnemyRightClick,
    onStageEmptyClick,
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const ctrl = new DioramaStageController(canvas, {
      onProjectedAnchors: (map) => callbacksRef.current.onProjectedAnchors(map),
      onSpawnPopup: (sig) => callbacksRef.current.onSpawnPopup(sig),
      onHoverEnemyChange: (uid) => callbacksRef.current.onHoverEnemyChange(uid),
      onWebglError: (msg) => setWebglError(msg),
      onContextLostChange: (lost) => setContextLost(lost),
    });

    controllerRef.current = ctrl;
    ctrl.resize(container.clientWidth, container.clientHeight);

    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const { width, height } = entry.contentRect;
        ctrl.resize(width, height);
      }
    });
    ro.observe(container);

    return () => {
      ro.disconnect();
      ctrl.dispose();
      if (controllerRef.current === ctrl) {
        controllerRef.current = null;
      }
    };
  }, [controllerRef]);

  useEffect(() => {
    controllerRef.current?.setOptions({ fastCombatMode, reduceMotion });
  }, [controllerRef, fastCombatMode, reduceMotion]);

  useEffect(() => {
    controllerRef.current?.syncCombatState(combat);
  }, [controllerRef, combat]);

  useEffect(() => {
    controllerRef.current?.setTargetingVisuals({
      selectedTargetUid,
      hoveredEnemyUid,
      aimingActive,
    });
  }, [controllerRef, selectedTargetUid, hoveredEnemyUid, aimingActive]);

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    controllerRef.current?.handlePointerMove(e.clientX, e.clientY);
  };

  const handlePointerLeave = () => {
    callbacksRef.current.onHoverEnemyChange(null);
  };

  const handleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const ctrl = controllerRef.current;
    if (!ctrl) return;
    // 若正在播放最后几十毫秒敌方轻跳，点击画布立即瞬跳
    if (ctrl.hasPendingSteps()) {
      ctrl.flushPendingSteps();
    }
    const picked = ctrl.pickEnemyAtClientPoint(e.clientX, e.clientY);
    if (picked?.enemyUid) {
      callbacksRef.current.onEnemyClick(picked.enemyUid);
    } else {
      callbacksRef.current.onStageEmptyClick();
    }
  };

  const handleContextMenu = (e: React.MouseEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const ctrl = controllerRef.current;
    if (!ctrl) return;
    if (aimingActive) {
      callbacksRef.current.onStageEmptyClick();
      return;
    }
    const picked = ctrl.pickEnemyAtClientPoint(e.clientX, e.clientY);
    if (picked?.templateId) {
      callbacksRef.current.onEnemyRightClick(picked.templateId);
    }
  };

  return (
    <div ref={containerRef} className="wl-diorama-wrap">
      <canvas
        ref={canvasRef}
        className={`wl-diorama-canvas ${hoveredEnemyUid ? 'is-enemy-hover' : ''}`}
        onPointerMove={handlePointerMove}
        onPointerLeave={handlePointerLeave}
        onClick={handleClick}
        onContextMenu={handleContextMenu}
      />

      {contextLost && (
        <div className="wl-diorama-fallback">
          <AlertTriangle size={18} />
          <span>显卡渲染上下文短暂重置中，正在自动恢复 2.5D 沙盘…</span>
        </div>
      )}

      {webglError && (
        <div className="wl-diorama-fallback">
          <AlertTriangle size={18} />
          <span>{webglError}</span>
        </div>
      )}
    </div>
  );
};
