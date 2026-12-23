import React from 'react';
import { Crosshair, Shield, Sparkles, Flame, Dog } from 'lucide-react';
import { getArtUrl } from '../data/artManifest';
import type { CardDefinition } from '../engine/types';

interface CardComponentProps {
  card: CardDefinition;
  displayDamage?: number;
  selected?: boolean;
  dragging?: boolean;
  shortcutKey?: string;
  disabled?: boolean;
  disabledReason?: string | null;
  compact?: boolean;
  onClick?: () => void;
  onPointerDown?: (e: React.PointerEvent<HTMLButtonElement>) => void;
  onInspect?: () => void;
}

const TYPE_LABEL: Record<CardDefinition['type'], string> = {
  attack: '攻击',
  skill: '技能',
  power: '能力',
};

const RARITY_CLASS: Record<CardDefinition['rarity'], string> = {
  starter: 'rarity-starter',
  common: 'rarity-common',
  uncommon: 'rarity-uncommon',
  rare: 'rarity-rare',
};

export const CardComponent: React.FC<CardComponentProps> = ({
  card,
  displayDamage,
  selected = false,
  dragging = false,
  shortcutKey,
  disabled = false,
  disabledReason = null,
  compact = false,
  onClick,
  onPointerDown,
  onInspect,
}) => {
  const artUrl = getArtUrl(card.artId);
  const shownDamage = displayDamage ?? card.damage;
  const isBoosted =
    shownDamage !== undefined && card.damage !== undefined && shownDamage > card.damage;
  const isWeakened =
    shownDamage !== undefined && card.damage !== undefined && shownDamage < card.damage;

  const keywords: string[] = [];
  if (card.innate) keywords.push('固有');
  if (card.retain) keywords.push('保留');
  if (card.exhaust) keywords.push('消耗');
  if (card.bulletCost) keywords.push(`耗弹×${card.bulletCost}`);
  if (card.requiresDogAlive) keywords.push('需狗存活');

  // 将描述中的基础伤害数字替换为动态预览伤害
  let renderedDesc = card.description;
  if (
    shownDamage !== undefined &&
    card.damage !== undefined &&
    shownDamage !== card.damage
  ) {
    renderedDesc = renderedDesc.replace(String(card.damage), `${shownDamage}`);
  }

  return (
    <button
      type="button"
      onClick={onClick}
      onPointerDown={onPointerDown}
      onContextMenu={(e) => {
        if (onInspect) {
          e.preventDefault();
          onInspect();
        }
      }}
      disabled={disabled && !onClick}
      title={disabledReason ?? `${card.description}${onInspect ? '（右键查看图鉴）' : ''}`}
      className={[
        'wl-card',
        `wl-card--${card.type}`,
        RARITY_CLASS[card.rarity],
        selected ? 'wl-card--selected' : '',
        dragging ? 'wl-card--dragging' : '',
        disabled ? 'wl-card--disabled' : '',
        compact ? 'wl-card--compact' : '',
      ]
        .filter(Boolean)
        .join(' ')}
    >
      {/* 键盘快捷键角标（战斗手牌区 1-9/0） */}
      {shortcutKey && !disabled && (
        <span className="wl-card__hotkey" aria-hidden="true">
          {shortcutKey}
        </span>
      )}
      {/* 左上费用珠 */}
      <div className="wl-card__cost" aria-label={`费用 ${card.cost}`}>
        <span>{card.cost}</span>
      </div>

      {/* 右上子弹/犬类专属徽章 */}
      {card.bulletCost ? (
        <div className="wl-card__ammo-badge" title={`消耗 ${card.bulletCost} 发【子弹】`}>
          <Crosshair size={12} />
          <span>×{card.bulletCost}</span>
        </div>
      ) : card.requiresDogAlive ? (
        <div className="wl-card__dog-badge" title="需【狗】存活在场才可打出">
          <Dog size={12} />
          <span>活犬</span>
        </div>
      ) : null}

      {/* 卡牌标题栏 */}
      <div className="wl-card__header">
        <span className="wl-card__title">{card.name}</span>
      </div>

      {/* Nano Banana 卡画框 */}
      <div className="wl-card__art-frame">
        {artUrl ? (
          <img
            src={artUrl}
            alt={card.name}
            className="wl-card__art-img"
            draggable={false}
          />
        ) : (
          <div className="wl-card__art-fallback">
            {card.type === 'attack' ? (
              <Flame size={28} />
            ) : card.type === 'skill' ? (
              <Shield size={28} />
            ) : (
              <Sparkles size={28} />
            )}
          </div>
        )}
        <div className="wl-card__type-pill">{TYPE_LABEL[card.type]}</div>
      </div>

      {/* 关键词标签条 */}
      {keywords.length > 0 && (
        <div className="wl-card__keywords">
          {keywords.map((kw) => (
            <span
              key={kw}
              className={`wl-card__kw ${kw.startsWith('耗弹') ? 'wl-card__kw--ammo' : ''} ${
                kw === '需狗存活' ? 'wl-card__kw--dog' : ''
              }`}
            >
              {kw}
            </span>
          ))}
        </div>
      )}

      {/* 卡牌文本区 */}
      <div className="wl-card__desc">
        <span
          className={
            isBoosted ? 'text-boosted' : isWeakened ? 'text-weakened' : undefined
          }
        >
          {renderedDesc}
        </span>
      </div>

      {/* 不可打出原因浮层提示 */}
      {disabled && disabledReason && (
        <div className="wl-card__lock-banner">{disabledReason}</div>
      )}
    </button>
  );
};
