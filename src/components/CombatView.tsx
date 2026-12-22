import React, { useEffect, useRef, useState } from 'react';
import {
  Shield,
  Swords,
  Crosshair,
  Dog,
  Skull,
  Sparkles,
  Flame,
  SkipForward,
  AlertTriangle,
} from 'lucide-react';
import { getArtUrl } from '../data/artManifest';
import { GAME_CONSTANTS } from '../data/constants';
import {
  getCardPlayability,
  previewCardDamage,
  previewEnemyHitDamage,
} from '../engine/combatEngine';
import type { CardInstance, CombatState, EnemyInstance } from '../engine/types';
import { audioEngine } from '../services/audioEngine';
import { CardComponent } from './CardComponent';
import { DeckModal } from './DeckModal';

interface CombatViewProps {
  combat: CombatState;
  onPlayCard: (cardUid: string, targetEnemyUid: string | null) => void;
  onEndTurn: () => void;
  onInspectCard?: (cardId: string) => void;
  onInspectEnemy?: (templateId: string) => void;
}

interface DustParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  alpha: number;
  color: string;
  life?: number;
}

export const CombatView: React.FC<CombatViewProps> = ({
  combat,
  onPlayCard,
  onEndTurn,
  onInspectCard,
  onInspectEnemy,
}) => {
  const [selectedCardUid, setSelectedCardUid] = useState<string | null>(null);
  const [selectedTargetUid, setSelectedTargetUid] = useState<string | null>(null);
  const [inspectPile, setInspectPile] = useState<'draw' | 'discard' | 'exhaust' | null>(null);
  const [shakeClass, setShakeClass] = useState<string>('');
  const [flashBanner, setFlashBanner] = useState<string | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const burstRef = useRef<DustParticle[]>([]);

  const livingEnemies = combat.enemies.filter((e) => e.hp > 0);
  const activeTarget: EnemyInstance | undefined =
    livingEnemies.find((e) => e.uid === selectedTargetUid) ?? livingEnemies[0];

  // 实时废土沙尘与枪焰粒子 Canvas 层
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animId = 0;
    const dust: DustParticle[] = Array.from({ length: 42 }, () => ({
      x: Math.random() * 1400,
      y: Math.random() * 520,
      vx: 0.35 + Math.random() * 1.1,
      vy: -0.15 + Math.random() * 0.3,
      r: 1 + Math.random() * 2.2,
      alpha: 0.12 + Math.random() * 0.25,
      color: Math.random() > 0.7 ? '#f59e0b' : '#d6b48a',
    }));

    const resize = () => {
      canvas.width = canvas.clientWidth || 1200;
      canvas.height = canvas.clientHeight || 480;
    };
    resize();
    window.addEventListener('resize', resize);

    const loop = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      for (const p of dust) {
        p.x += p.vx;
        p.y += p.vy;
        if (p.x > canvas.width + 10) p.x = -10;
        if (p.y < -10) p.y = canvas.height + 10;
        if (p.y > canvas.height + 10) p.y = -10;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fillStyle = p.color;
        ctx.globalAlpha = p.alpha;
        ctx.fill();
      }

      // 爆发火花（开枪焰火 / 狗扑击 / 受击火星）
      const bursts = burstRef.current;
      for (let i = bursts.length - 1; i >= 0; i--) {
        const b = bursts[i];
        b.x += b.vx;
        b.y += b.vy;
        b.vx *= 0.94;
        b.vy *= 0.94;
        b.life = (b.life ?? 24) - 1;
        if (b.life <= 0) {
          bursts.splice(i, 1);
          continue;
        }
        ctx.beginPath();
        ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
        ctx.fillStyle = b.color;
        ctx.globalAlpha = Math.max(0, (b.life / 24) * b.alpha);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      animId = requestAnimationFrame(loop);
    };
    animId = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(animId);
      window.removeEventListener('resize', resize);
    };
  }, []);

  const spawnBurst = (xRatio: number, yRatio: number, color: string, count = 24) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const cx = canvas.width * xRatio;
    const cy = canvas.height * yRatio;
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 2 + Math.random() * 8;
      burstRef.current.push({
        x: cx,
        y: cy,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        r: 1.5 + Math.random() * 3.5,
        alpha: 0.95,
        color,
        life: 18 + Math.floor(Math.random() * 14),
      });
    }
  };

  // 根据最近战斗事件触发击昏提示与震屏反馈
  useEffect(() => {
    if (combat.lastEvents.length === 0) return;
    const stunEv = combat.lastEvents.find((e) => e.type === 'dog_stunned');
    const dmgPlayerEv = combat.lastEvents.find((e) => e.type === 'player_damaged' && e.damage > 0);
    const dmgDogEv = combat.lastEvents.find((e) => e.type === 'dog_damaged');

    if (stunEv && stunEv.type === 'dog_stunned') {
      setFlashBanner(
        `阿拉斯加被【击昏】！${
          stunEv.overflowNegated > 0
            ? `替主人完美挡下 ${stunEv.overflowNegated} 点溢出伤害！`
            : '战后将恢复至满血！'
        }`,
      );
      setShakeClass('wl-stage--shake-heavy');
      spawnBurst(0.32, 0.58, '#ef4444', 32);
    } else if (dmgPlayerEv) {
      setShakeClass('wl-stage--shake');
      spawnBurst(0.18, 0.5, '#ef4444', 20);
    } else if (dmgDogEv) {
      setShakeClass('wl-stage--shake');
      spawnBurst(0.32, 0.58, '#f59e0b', 18);
    }

    const t1 = setTimeout(() => setShakeClass(''), 380);
    const t2 = setTimeout(() => setFlashBanner(null), 2600);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [combat.lastEvents]);

  const executeCardPlay = (card: CardInstance, enemyUid: string | null) => {
    if (card.bulletCost) {
      audioEngine.playGunshot();
      spawnBurst(0.68, 0.45, '#fbbf24', 38);
      setShakeClass('wl-stage--shake-heavy');
      setTimeout(() => setShakeClass(''), 260);
    } else if (card.requiresDogAlive && card.type === 'attack') {
      audioEngine.playHoundBite();
      spawnBurst(0.66, 0.52, '#f97316', 24);
    } else if (card.type === 'attack') {
      audioEngine.playMeleeHit();
      spawnBurst(0.66, 0.48, '#e5e7eb', 16);
    } else {
      audioEngine.playBlock();
      spawnBurst(0.24, 0.5, '#38bdf8', 18);
    }

    setSelectedCardUid(null);
    onPlayCard(card.uid, enemyUid);
  };

  const handleCardClick = (card: CardInstance) => {
    const check = getCardPlayability(combat, card);
    if (!check.playable) return;

    if (card.target === 'single_enemy') {
      // 如果仅剩 1 名存活敌人，点击卡牌直接顺滑打出；若多名敌人则可先选目标或再次点击打出
      if (livingEnemies.length === 1) {
        executeCardPlay(card, livingEnemies[0].uid);
      } else if (selectedCardUid === card.uid && activeTarget) {
        executeCardPlay(card, activeTarget.uid);
      } else {
        setSelectedCardUid(card.uid);
      }
      return;
    }

    executeCardPlay(card, null);
  };

  const handleEnemyClick = (enemy: EnemyInstance) => {
    if (enemy.hp <= 0) return;
    setSelectedTargetUid(enemy.uid);
    if (selectedCardUid) {
      const card = combat.hand.find((c) => c.uid === selectedCardUid);
      if (card && card.target === 'single_enemy') {
        executeCardPlay(card, enemy.uid);
      }
    }
  };

  const heroArt = getArtUrl('hero_gunslinger');
  const dogArt = getArtUrl('companion_alaskan');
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
      {/* 战场主舞台 */}
      <div className={`wl-combat-stage ${shakeClass}`}>
        <canvas ref={canvasRef} className="wl-vfx-canvas" />

        {/* 顶部遭遇战横幅 */}
        <div className="wl-combat-banner">
          <span className={`wl-tier-pill wl-tier-pill--${combat.encounterTier}`}>
            {tierBadge}
          </span>
          <span className="wl-turn-chip">第 {combat.turn} 回合</span>
        </div>

        {/* 击昏/溢出保护高亮播报 */}
        {flashBanner && (
          <div className="wl-flash-banner">
            <AlertTriangle size={16} />
            <span>{flashBanner}</span>
          </div>
        )}

        <div className="wl-arena-grid">
          {/* 左翼：一人一狗阵型（女枪手在后、阿拉斯加在前护卫） */}
          <div className="wl-ally-side">
            {/* 女枪手主体 */}
            <div className="wl-unit-card wl-unit-card--hero">
              <div className="wl-unit-portrait-wrap">
                {heroArt && (
                  <img
                    src={heroArt}
                    alt="末世女枪手"
                    className="wl-unit-portrait"
                    draggable={false}
                  />
                )}
                {combat.playerBlock > 0 && (
                  <div
                    className="wl-block-shield"
                    title="玩家格挡（狗存活时等同帮狗格挡）"
                  >
                    <Shield size={16} />
                    <span>{combat.playerBlock}</span>
                  </div>
                )}
              </div>

              <div className="wl-unit-meta">
                <div className="wl-unit-name-row">
                  <strong>荒原女枪手</strong>
                  <span className="wl-unit-role">柯尔特左轮</span>
                </div>
                <div className="wl-hp-bar">
                  <div
                    className="wl-hp-bar__fill wl-hp-bar__fill--hero"
                    style={{ width: `${(combat.playerHp / combat.playerMaxHp) * 100}%` }}
                  />
                  <span className="wl-hp-bar__text">
                    {combat.playerHp} / {combat.playerMaxHp}
                  </span>
                </div>

                {/* 可视化左轮弹巢 */}
                <div className="wl-ammo-strip" title="当前剩余【子弹】资源">
                  <Crosshair size={13} />
                  <span>弹仓：{combat.bullets} 发</span>
                  <div className="wl-cylinder-dots">
                    {Array.from({ length: Math.min(6, Math.max(6, combat.bullets)) }, (_, i) => (
                      <span
                        key={i}
                        className={`wl-bullet-dot ${i < combat.bullets ? 'is-loaded' : ''}`}
                      />
                    ))}
                  </div>
                </div>

                {(combat.playerStrength > 0 ||
                  combat.playerVulnerable > 0 ||
                  combat.playerWeak > 0) && (
                  <div className="wl-status-row">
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
            </div>

            {/* 凶恶阿拉斯加（前排承伤伙伴） */}
            <div
              className={`wl-unit-card wl-unit-card--dog ${
                combat.dogStunned ? 'wl-unit-card--stunned' : ''
              }`}
            >
              <div className="wl-unit-portrait-wrap">
                {dogArt && (
                  <img
                    src={dogArt}
                    alt="凶恶阿拉斯加"
                    className="wl-unit-portrait"
                    draggable={false}
                  />
                )}
                {combat.dogStunned ? (
                  <div className="wl-stun-overlay">
                    <span>【已击昏】</span>
                    <small>战后恢复 {combat.dogMaxHp} HP</small>
                  </div>
                ) : (
                  <div className="wl-guard-tag" title="伤害高于格挡时由狗承受，击昏溢出伤害不传给玩家">
                    <Dog size={12} />
                    <span>前排承伤</span>
                  </div>
                )}
              </div>

              <div className="wl-unit-meta">
                <div className="wl-unit-name-row">
                  <strong>凶恶阿拉斯加</strong>
                  <span className="wl-unit-role">
                    {combat.dogStunned ? '击昏中' : '护卫中'}
                  </span>
                </div>
                <div className="wl-hp-bar">
                  <div
                    className="wl-hp-bar__fill wl-hp-bar__fill--dog"
                    style={{ width: `${(combat.dogHp / combat.dogMaxHp) * 100}%` }}
                  />
                  <span className="wl-hp-bar__text">
                    {combat.dogHp} / {combat.dogMaxHp}
                  </span>
                </div>
                <div className="wl-dog-rule-hint">
                  {combat.dogStunned
                    ? '狗已击昏：伤害直击女枪手，犬系卡牌锁定'
                    : combat.playerBlock > 0
                      ? `格挡 ${combat.playerBlock} 正在替狗挡伤 · 溢出免伤`
                      : '无格挡时承受全部伤害 · 击昏溢出不伤主人'}
                </div>
              </div>
            </div>
          </div>

          {/* 右翼：敌人阵营 */}
          <div className="wl-enemy-side">
            {combat.enemies.map((enemy) => {
              const dead = enemy.hp <= 0;
              const isTargeted = activeTarget?.uid === enemy.uid && !dead;
              const intent = enemy.intent;
              const intentDmg =
                intent.damage !== undefined
                  ? previewEnemyHitDamage(combat, enemy, intent.damage)
                  : null;
              const hits = intent.hits ?? 1;

              // 智能提示该攻击将落到玩家格挡还是阿拉斯加身上！
              let targetForecast = '';
              if (!dead && intentDmg !== null) {
                if (!combat.dogStunned && combat.dogHp > 0) {
                  targetForecast =
                    intentDmg <= combat.playerBlock
                      ? '将命中玩家格挡（0掉血）'
                      : `破盾后将打击阿拉斯加（-${Math.min(
                          combat.dogHp,
                          intentDmg - combat.playerBlock,
                        )} 狗HP${
                          intentDmg - combat.playerBlock >= combat.dogHp ? ' / 击昏免溢出' : ''
                        }）`;
                } else {
                  targetForecast =
                    intentDmg <= combat.playerBlock
                      ? '将被玩家格挡完全吸收'
                      : `将直击女枪手（-${intentDmg - combat.playerBlock} HP）`;
                }
              }

              return (
                <button
                  key={enemy.uid}
                  type="button"
                  disabled={dead}
                  onClick={() => handleEnemyClick(enemy)}
                  onContextMenu={(e) => {
                    if (onInspectEnemy) {
                      e.preventDefault();
                      onInspectEnemy(enemy.templateId);
                    }
                  }}
                  title={onInspectEnemy ? '右键查看敌人图鉴档案' : undefined}
                  className={[
                    'wl-enemy-card',
                    dead ? 'wl-enemy-card--dead' : '',
                    isTargeted ? 'wl-enemy-card--targeted' : '',
                    selectedCardUid && !dead ? 'wl-enemy-card--aiming' : '',
                  ].join(' ')}
                  style={{ ['--enemy-accent' as string]: enemy.accentColor }}
                >
                  {/* 敌方意图气泡 */}
                  {!dead && (
                    <div className="wl-intent-pill" title={targetForecast || intent.label}>
                      {intentDmg !== null ? (
                        <>
                          <Swords size={14} />
                          <strong>
                            {intentDmg}
                            {hits > 1 ? ` × ${hits}` : ''}
                          </strong>
                        </>
                      ) : intent.block ? (
                        <>
                          <Shield size={14} />
                          <strong>格挡 +{intent.block}</strong>
                        </>
                      ) : (
                        <>
                          <Sparkles size={14} />
                          <strong>{intent.label}</strong>
                        </>
                      )}
                      {intent.block && intentDmg !== null && (
                        <span className="wl-intent-sub">+{intent.block}盾</span>
                      )}
                    </div>
                  )}

                  {/* 敌人立绘徽章 */}
                  <div className="wl-enemy-avatar">
                    <span className="wl-enemy-emoji">{dead ? '☠️' : enemy.artEmoji}</span>
                    {enemy.block > 0 && !dead && (
                      <div className="wl-block-shield wl-block-shield--sm">
                        <Shield size={13} />
                        <span>{enemy.block}</span>
                      </div>
                    )}
                  </div>

                  <div className="wl-enemy-info">
                    <div className="wl-unit-name-row">
                      <strong>{enemy.name}</strong>
                      <span className="wl-unit-role">{enemy.title}</span>
                    </div>
                    <div className="wl-hp-bar">
                      <div
                        className="wl-hp-bar__fill wl-hp-bar__fill--enemy"
                        style={{ width: `${(enemy.hp / enemy.maxHp) * 100}%` }}
                      />
                      <span className="wl-hp-bar__text">
                        {dead ? '已消灭' : `${enemy.hp} / ${enemy.maxHp}`}
                      </span>
                    </div>

                    {!dead && targetForecast && (
                      <div className="wl-forecast-line">{targetForecast}</div>
                    )}

                    {!dead && (enemy.vulnerable > 0 || enemy.weak > 0 || enemy.strength > 0) && (
                      <div className="wl-status-row">
                        {enemy.vulnerable > 0 && (
                          <span className="wl-status-chip wl-status-chip--vuln">
                            易伤 {enemy.vulnerable} (+50%受击)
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
                </button>
              );
            })}
          </div>
        </div>

        {/* 右下角微型战报日志 */}
        <div className="wl-combat-log">
          {combat.logs.slice(-4).map((line, i) => (
            <div key={i} className="wl-combat-log__line">
              ▸ {line}
            </div>
          ))}
        </div>
      </div>

      {/* 底部手牌区与能量控制台 */}
      <div className="wl-hand-dock">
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
            {selectedCardUid ? (
              <span className="wl-aim-tip">
                已选中攻击牌：请点击上方敌人释放（或再次点击手牌攻击当前锁定目标）
              </span>
            ) : (
              <span className="wl-aim-tip">每回合摸 5 张 · 点击卡牌打出</span>
            )}
          </div>

          <div className="wl-hand-fan">
            {combat.hand.map((card) => {
              const check = getCardPlayability(combat, card);
              const dmg =
                card.damage !== undefined
                  ? previewCardDamage(combat, card, activeTarget)
                  : undefined;

              return (
                <CardComponent
                  key={card.uid}
                  card={card}
                  displayDamage={dmg}
                  selected={selectedCardUid === card.uid}
                  disabled={!check.playable}
                  disabledReason={check.reason}
                  onClick={() => handleCardClick(card)}
                  onInspect={onInspectCard ? () => onInspectCard(card.id) : undefined}
                />
              );
            })}
          </div>
        </div>

        <div className="wl-dock-right">
          <button
            type="button"
            className="wl-end-turn-btn"
            onClick={() => {
              setSelectedCardUid(null);
              onEndTurn();
            }}
          >
            <SkipForward size={18} />
            <span>结束回合</span>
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
          onClose={() => setInspectPile(null)}
        />
      )}
    </div>
  );
};
