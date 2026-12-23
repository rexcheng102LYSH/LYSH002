/**
 * 零 React 帧重绘 3D-to-2D 锚点投影 HUD（ActorHudOverlay）
 *
 * 性能铁律：
 * - 每帧投影位置直接写入 DOM Ref 的 `translate3d(...)`，0 次 setState，稳锁 60–144 FPS；
 * - 伤害飘字按 actorId 做自动水平/垂直错位（防连击重叠），发射后纯 CSS GPU 动画自毁；
 * - 完整保留：护盾数值、左轮弹巢圆点、阿拉斯加前排承伤/击昏状态、敌方意图与落点预测、右键敌方牌查图鉴。
 */
import React, { useImperativeHandle, useRef, useState } from 'react';
import { Shield, Swords, Sparkles, Crosshair, Dog } from 'lucide-react';
import { previewEnemyHitDamage } from '../../engine/combatEngine';
import type { CombatState } from '../../engine/types';
import type {
  FloatingPopupKind,
  ProjectedActorAnchor,
  StagePopupSignal,
} from '../../stage3d/DioramaStageController';

export interface ActorHudOverlayHandle {
  syncAnchors: (anchors: Map<string, ProjectedActorAnchor>) => void;
  spawnPopup: (signal: StagePopupSignal) => void;
}

interface FloatingPopupItem {
  id: number;
  actorId: string;
  text: string;
  subText?: string;
  kind: FloatingPopupKind;
  critical?: boolean;
  offsetX: number;
  offsetY: number;
}

interface ActorHudOverlayProps {
  combat: CombatState;
  selectedTargetUid: string | null;
  hoveredEnemyUid: string | null;
  aimingActive: boolean;
  onSelectEnemy: (enemyUid: string) => void;
  onInspectEnemy?: (templateId: string) => void;
}

const STAGGER_OFFSETS: Array<[number, number]> = [
  [0, 0],
  [-28, -16],
  [28, -10],
  [-16, -28],
  [22, -26],
  [-34, -4],
];

function computeEnemyForecast(combat: CombatState, intentDmg: number): string {
  if (!combat.dogStunned && combat.dogHp > 0) {
    if (intentDmg <= combat.playerBlock) {
      return '全额格挡（0掉血）';
    }
    const rem = intentDmg - combat.playerBlock;
    return rem >= combat.dogHp
      ? `破盾击昏狗（免溢出 ${rem - combat.dogHp}）`
      : `破盾打狗 -${rem} HP`;
  }
  return intentDmg <= combat.playerBlock
    ? '将被女枪手格挡'
    : `直击女枪手 -${intentDmg - combat.playerBlock} HP`;
}

export const ActorHudOverlay = React.forwardRef<ActorHudOverlayHandle, ActorHudOverlayProps>(
  (
    {
      combat,
      selectedTargetUid,
      hoveredEnemyUid,
      aimingActive,
      onSelectEnemy,
      onInspectEnemy,
    },
    ref,
  ) => {
    const footRefs = useRef<Map<string, HTMLDivElement>>(new Map());
    const headRefs = useRef<Map<string, HTMLDivElement>>(new Map());
    const popupAnchorRefs = useRef<Map<string, HTMLDivElement>>(new Map());
    const lastPosCache = useRef<Map<string, { x: number; y: number }>>(new Map());

    const popupIdRef = useRef(1);
    const staggerCounterRef = useRef<Map<string, number>>(new Map());
    const [popups, setPopups] = useState<FloatingPopupItem[]>([]);

    const bindMapRef =
      (map: Map<string, HTMLDivElement>, key: string) => (el: HTMLDivElement | null) => {
        if (el) {
          map.set(key, el);
        } else {
          map.delete(key);
        }
      };

    useImperativeHandle(
      ref,
      () => ({
        syncAnchors(anchors: Map<string, ProjectedActorAnchor>) {
          const applyTransform = (
            cacheKey: string,
            el: HTMLDivElement | undefined,
            x: number,
            y: number,
            visible: boolean,
          ) => {
            if (!el) return;
            const rx = Math.round(x);
            const ry = Math.round(y);
            const prev = lastPosCache.current.get(cacheKey);
            if (!prev || Math.abs(prev.x - rx) >= 1 || Math.abs(prev.y - ry) >= 1) {
              el.style.transform = `translate3d(${rx}px, ${ry}px, 0)`;
              lastPosCache.current.set(cacheKey, { x: rx, y: ry });
            }
            el.style.opacity = visible ? '1' : '0';
          };

          anchors.forEach((a, actorId) => {
            applyTransform(`f:${actorId}`, footRefs.current.get(actorId), a.footX, a.footY, a.visible);
            applyTransform(`h:${actorId}`, headRefs.current.get(actorId), a.headX, a.headY, a.visible);
            applyTransform(
              `p:${actorId}`,
              popupAnchorRefs.current.get(actorId),
              a.centerX,
              a.headY + 26,
              a.visible,
            );
          });
        },

        spawnPopup(signal: StagePopupSignal) {
          const count = staggerCounterRef.current.get(signal.actorId) ?? 0;
          staggerCounterRef.current.set(signal.actorId, (count + 1) % STAGGER_OFFSETS.length);
          const [ox, oy] = STAGGER_OFFSETS[count % STAGGER_OFFSETS.length];
          const id = popupIdRef.current++;

          const item: FloatingPopupItem = {
            id,
            actorId: signal.actorId,
            text: signal.text,
            subText: signal.subText,
            kind: signal.kind,
            critical: signal.critical,
            offsetX: ox,
            offsetY: oy,
          };

          setPopups((prev) => [...prev.slice(-24), item]);
          window.setTimeout(() => {
            setPopups((prev) => prev.filter((p) => p.id !== id));
          }, signal.kind === 'guard_overflow' ? 1250 : 840);
        },
      }),
      [],
    );

    const allActorIds = ['hero', 'dog', ...combat.enemies.map((e) => e.uid)];

    return (
      <div className="wl-hud-overlay" aria-hidden={false}>
        {/* 1. 女枪手底部锚点 HUD */}
        <div
          ref={bindMapRef(footRefs.current, 'hero')}
          className="wl-proj-plate wl-proj-plate--foot wl-proj-plate--hero"
        >
          <div className="wl-proj-title-row">
            <strong>荒原女枪手</strong>
            {combat.playerBlock > 0 && (
              <span className="wl-proj-block-pill" title="玩家格挡（狗存活时等同替狗格挡）">
                <Shield size={12} />
                <span>{combat.playerBlock}</span>
              </span>
            )}
          </div>
          <div className="wl-hp-bar wl-hp-bar--proj">
            <div
              className="wl-hp-bar__fill wl-hp-bar__fill--hero"
              style={{ width: `${(combat.playerHp / combat.playerMaxHp) * 100}%` }}
            />
            <span className="wl-hp-bar__text">
              {combat.playerHp} / {combat.playerMaxHp}
            </span>
          </div>
          <div className="wl-proj-ammo-row" title="跨战斗持久保留的【子弹】弹巢">
            <Crosshair size={11} />
            <span>×{combat.bullets}</span>
            <div className="wl-cylinder-dots">
              {Array.from({ length: Math.min(8, Math.max(6, combat.bullets)) }, (_, i) => (
                <span
                  key={i}
                  className={`wl-bullet-dot ${i < combat.bullets ? 'is-loaded' : ''}`}
                />
              ))}
            </div>
          </div>
          {(combat.playerStrength > 0 || combat.playerVulnerable > 0 || combat.playerWeak > 0) && (
            <div className="wl-status-row wl-status-row--compact">
              {combat.playerStrength > 0 && (
                <span className="wl-status-chip wl-status-chip--buff">
                  力量 +{combat.playerStrength}
                </span>
              )}
              {combat.playerVulnerable > 0 && (
                <span className="wl-status-chip wl-status-chip--debuff">
                  易伤 {combat.playerVulnerable}
                </span>
              )}
              {combat.playerWeak > 0 && (
                <span className="wl-status-chip wl-status-chip--debuff">
                  虚弱 {combat.playerWeak}
                </span>
              )}
            </div>
          )}
        </div>

        {/* 2. 凶恶阿拉斯加底部锚点 HUD */}
        <div
          ref={bindMapRef(footRefs.current, 'dog')}
          className={`wl-proj-plate wl-proj-plate--foot wl-proj-plate--dog ${
            combat.dogStunned ? 'is-stunned' : ''
          }`}
        >
          <div className="wl-proj-title-row">
            <strong>阿拉斯加</strong>
            <span className={`wl-proj-dog-badge ${combat.dogStunned ? 'is-stunned' : ''}`}>
              <Dog size={11} />
              <span>{combat.dogStunned ? '已击昏' : '前排护卫'}</span>
            </span>
          </div>
          <div className="wl-hp-bar wl-hp-bar--proj">
            <div
              className="wl-hp-bar__fill wl-hp-bar__fill--dog"
              style={{ width: `${(combat.dogHp / combat.dogMaxHp) * 100}%` }}
            />
            <span className="wl-hp-bar__text">
              {combat.dogStunned
                ? `击昏 · 战后回满 ${combat.dogMaxHp}`
                : `${combat.dogHp} / ${combat.dogMaxHp}`}
            </span>
          </div>
          <div className="wl-proj-micro-hint">
            {combat.dogStunned
              ? '伤害直击主人 · 犬牌锁定'
              : combat.playerBlock > 0
                ? `格挡 ${combat.playerBlock} 替狗挡伤 · 溢出免伤`
                : '破盾后替主人承伤 · 溢出免伤'}
          </div>
        </div>

        {/* 3. 敌方立牌顶部意图 + 底部血条状态 HUD */}
        {combat.enemies.map((enemy) => {
          const dead = enemy.hp <= 0;
          const isTargeted = selectedTargetUid === enemy.uid && !dead;
          const isHovered = hoveredEnemyUid === enemy.uid && !dead;
          const intent = enemy.intent;
          const intentDmg =
            intent.damage !== undefined
              ? previewEnemyHitDamage(combat, enemy, intent.damage)
              : null;
          const hits = intent.hits ?? 1;
          const forecast =
            !dead && intentDmg !== null ? computeEnemyForecast(combat, intentDmg) : '';

          return (
            <React.Fragment key={enemy.uid}>
              {/* 头顶意图悬浮牌 */}
              <div
                ref={bindMapRef(headRefs.current, enemy.uid)}
                className={`wl-proj-plate wl-proj-plate--head ${dead ? 'is-dead' : ''} ${
                  isHovered || (aimingActive && isTargeted) ? 'is-aimed' : ''
                }`}
              >
                {!dead && (
                  <div
                    className={`wl-intent-pill wl-intent-pill--3d ${
                      intentDmg !== null ? 'is-attack' : 'is-utility'
                    }`}
                    title={forecast || intent.label}
                  >
                    {intentDmg !== null ? (
                      <>
                        <Swords size={13} />
                        <strong>
                          {intentDmg}
                          {hits > 1 ? `×${hits}` : ''}
                        </strong>
                      </>
                    ) : intent.block ? (
                      <>
                        <Shield size={13} />
                        <strong>盾 +{intent.block}</strong>
                      </>
                    ) : (
                      <>
                        <Sparkles size={13} />
                        <strong>{intent.label}</strong>
                      </>
                    )}
                    {intent.block && intentDmg !== null && (
                      <span className="wl-intent-sub">+{intent.block}盾</span>
                    )}
                  </div>
                )}
              </div>

              {/* 脚底血条与状态牌（可点击锁敌，右键查图鉴） */}
              <div
                ref={bindMapRef(footRefs.current, enemy.uid)}
                className={[
                  'wl-proj-plate',
                  'wl-proj-plate--foot',
                  'wl-proj-plate--enemy',
                  dead ? 'is-dead' : '',
                  isTargeted ? 'is-targeted' : '',
                  isHovered ? 'is-hovered' : '',
                ]
                  .filter(Boolean)
                  .join(' ')}
                onClick={() => {
                  if (!dead) onSelectEnemy(enemy.uid);
                }}
                onContextMenu={(e) => {
                  if (onInspectEnemy) {
                    e.preventDefault();
                    onInspectEnemy(enemy.templateId);
                  }
                }}
                title={
                  dead
                    ? '已消灭'
                    : `${enemy.name}（${enemy.title}）· 右键直达废土图鉴`
                }
              >
                <div className="wl-proj-title-row">
                  <strong>{enemy.name}</strong>
                  {enemy.block > 0 && !dead && (
                    <span className="wl-proj-block-pill wl-proj-block-pill--enemy">
                      <Shield size={11} />
                      <span>{enemy.block}</span>
                    </span>
                  )}
                </div>
                <div className="wl-hp-bar wl-hp-bar--proj">
                  <div
                    className="wl-hp-bar__fill wl-hp-bar__fill--enemy"
                    style={{ width: `${(enemy.hp / enemy.maxHp) * 100}%` }}
                  />
                  <span className="wl-hp-bar__text">
                    {dead ? '已消灭' : `${enemy.hp} / ${enemy.maxHp}`}
                  </span>
                </div>
                {forecast && <div className="wl-proj-forecast">{forecast}</div>}
                {!dead && (enemy.vulnerable > 0 || enemy.weak > 0 || enemy.strength > 0) && (
                  <div className="wl-status-row wl-status-row--compact">
                    {enemy.vulnerable > 0 && (
                      <span className="wl-status-chip wl-status-chip--vuln">
                        易伤 {enemy.vulnerable}
                      </span>
                    )}
                    {enemy.weak > 0 && (
                      <span className="wl-status-chip wl-status-chip--debuff">
                        虚弱 {enemy.weak}
                      </span>
                    )}
                    {enemy.strength > 0 && (
                      <span className="wl-status-chip wl-status-chip--buff">
                        力量 +{enemy.strength}
                      </span>
                    )}
                  </div>
                )}
              </div>
            </React.Fragment>
          );
        })}

        {/* 4. 错位浮空伤害飘字锚点层（零重叠连击可读） */}
        {allActorIds.map((actorId) => {
          const actorPopups = popups.filter((p) => p.actorId === actorId);
          return (
            <div
              key={`pop-${actorId}`}
              ref={bindMapRef(popupAnchorRefs.current, actorId)}
              className="wl-proj-popup-anchor"
            >
              {actorPopups.map((p) => (
                <div
                  key={p.id}
                  className={`wl-dmg-popup wl-dmg-popup--${p.kind} ${
                    p.critical ? 'is-critical' : ''
                  }`}
                  style={
                    {
                      ['--pop-ox' as string]: `${p.offsetX}px`,
                      ['--pop-oy' as string]: `${p.offsetY}px`,
                    } as React.CSSProperties
                  }
                >
                  <span className="wl-dmg-popup__main">{p.text}</span>
                  {p.subText && <span className="wl-dmg-popup__sub">{p.subText}</span>}
                </div>
              ))}
            </div>
          );
        })}
      </div>
    );
  },
);
ActorHudOverlay.displayName = 'ActorHudOverlay';
