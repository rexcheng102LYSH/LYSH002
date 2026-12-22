import React from 'react';
import { getArtUrl } from '../../data/artManifest';
import type { EnemyTemplate } from '../../engine/types';
import type { ArtStyle } from '../../services/settings';

interface EnemyEmblemProps {
  enemy: EnemyTemplate;
  artStyle: ArtStyle;
  size?: 'sm' | 'md' | 'lg';
}

/**
 * 为每个敌人绘制专属废土线稿徽章（当 Nano Banana 立绘尚未就位时自动呈现艺术化矢量形象；
 * 一旦在 artManifest 中新增 `enemy_<id>`，会自动热替换为高清原画）。
 */
function renderEnemyVector(id: string, tier: EnemyTemplate['tier']) {
  switch (id) {
    case 'rust_scavenger':
      // 锈铁拾荒客：破旧风镜 + 缺口砍刀
      return (
        <g strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M28 84 L38 60 L54 56 L70 60 L80 84" />
          <circle cx="54" cy="40" r="14" />
          <rect x="42" y="34" width="10" height="7" rx="2" />
          <rect x="56" y="34" width="10" height="7" rx="2" />
          <line x1="52" y1="37" x2="56" y2="37" />
          <path d="M74 26 L92 16 L86 44 L76 50 Z" />
          <line x1="76" y1="50" x2="66" y2="66" />
        </g>
      );
    case 'rad_hyena':
      // 辐射鬣狗：獠牙犬首 + 脊背锯齿毛
      return (
        <g strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M22 72 L30 44 L42 26 L48 36 L60 32 L68 20 L74 38 L88 46 L86 58 L70 62 L78 72 L60 72 L46 66 L32 82 Z" />
          <path d="M58 46 L64 46 L61 50 Z" />
          <path d="M74 52 L77 57 L80 52 L83 56" />
          <path d="M28 50 L36 46 L31 58 L39 54" />
        </g>
      );
    case 'scrap_sniper':
      // 土枪伏击手：宽檐斗篷 + 狙击准星
      return (
        <g strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="54" cy="50" r="30" strokeDasharray="4 4" />
          <circle cx="54" cy="50" r="14" />
          <line x1="54" y1="12" x2="54" y2="32" />
          <line x1="54" y1="68" x2="54" y2="88" />
          <line x1="16" y1="50" x2="36" y2="50" />
          <line x1="72" y1="50" x2="92" y2="50" />
          <circle cx="54" cy="50" r="3.2" fill="currentColor" />
        </g>
      );
    case 'diesel_brute':
      // 柴油重锤狂徒：重型工业重锤 + 防毒面具
      return (
        <g strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round">
          <rect x="20" y="22" width="44" height="24" rx="4" />
          <line x1="30" y1="22" x2="30" y2="46" />
          <line x1="54" y1="22" x2="54" y2="46" />
          <line x1="42" y1="46" x2="42" y2="86" strokeWidth="3.6" />
          <circle cx="76" cy="54" r="14" />
          <circle cx="71" cy="52" r="3" />
          <circle cx="81" cy="52" r="3" />
          <path d="M70 62 L82 62 L80 70 L72 70 Z" />
        </g>
      );
    case 'razor_houndmaster':
      // 铁链猎人：带刺铁链 + 捕兽铁钩
      return (
        <g strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
          <ellipse cx="32" cy="30" rx="10" ry="6" transform="rotate(-35 32 30)" />
          <ellipse cx="44" cy="42" rx="10" ry="6" transform="rotate(-35 44 42)" />
          <ellipse cx="56" cy="54" rx="10" ry="6" transform="rotate(-35 56 54)" />
          <path d="M62 60 C78 68, 86 52, 78 38 C74 31, 66 34, 68 42" strokeWidth="3" />
          <path d="M22 76 L46 68 L38 86 Z" />
        </g>
      );
    case 'ash_flamer':
      // 焦土喷火兵：燃料罐 + 炽烈火舌
      return (
        <g strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
          <rect x="20" y="42" width="22" height="38" rx="6" />
          <line x1="20" y1="54" x2="42" y2="54" />
          <line x1="20" y1="68" x2="42" y2="68" />
          <path d="M42 52 L56 52 L56 46 L64 46 L64 58 L56 58 L56 52" />
          <path d="M66 52 C74 42, 76 26, 86 22 C82 36, 92 40, 88 54 C94 50, 96 62, 82 68 C72 70, 68 60, 66 52 Z" />
        </g>
      );
    case 'iron_juggernaut':
      // 铁甲屠夫·克朗：重甲角盔 + 断头巨斧
      return (
        <g strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round">
          <path d="M32 36 L20 18 L38 26 L54 22 L70 26 L88 18 L76 36 Z" />
          <path d="M34 36 L74 36 L78 68 L54 84 L30 68 Z" />
          <line x1="38" y1="48" x2="70" y2="48" strokeWidth="3.2" />
          <line x1="44" y1="58" x2="44" y2="72" />
          <line x1="54" y1="56" x2="54" y2="76" />
          <line x1="64" y1="58" x2="64" y2="72" />
        </g>
      );
    case 'sandstorm_warden':
      // 沙暴双枪鬼：骷髅面罩 + 交叉双左轮
      return (
        <g strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
          <path d="M34 38 C34 22, 74 22, 74 38 L70 58 L62 64 L62 72 L46 72 L46 64 L38 58 Z" />
          <circle cx="45" cy="44" r="4.5" />
          <circle cx="63" cy="44" r="4.5" />
          <path d="M51 54 L54 49 L57 54 Z" />
          <path d="M18 78 L42 62 L38 56 L16 68" />
          <path d="M90 78 L66 62 L70 56 L92 68" />
        </g>
      );
    case 'furnace_warlord':
      // 焚炉军阀·铁颚：铁颚皇冠 + 蒸汽锅炉格栅
      return (
        <g strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round">
          <path d="M22 36 L28 16 L42 28 L54 12 L66 28 L80 16 L86 36 Z" />
          <path d="M26 36 L82 36 L86 64 L72 86 L36 86 L22 64 Z" />
          <path d="M36 48 L48 52 L36 54 Z" />
          <path d="M72 48 L60 52 L72 54 Z" />
          <path d="M34 66 L74 66 L68 78 L40 78 Z" />
          <line x1="44" y1="66" x2="44" y2="78" />
          <line x1="54" y1="66" x2="54" y2="78" />
          <line x1="64" y1="66" x2="64" y2="78" />
        </g>
      );
    default:
      // 未来由 Rexon & Gemini 新增的敌人自动拥有匹配梯度的废土徽记
      return tier === 'boss' || tier === 'elite' ? (
        <g strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round">
          <polygon points="54,14 86,38 74,82 34,82 22,38" />
          <circle cx="43" cy="48" r="4" />
          <circle cx="65" cy="48" r="4" />
          <path d="M40 66 L54 60 L68 66" />
        </g>
      ) : (
        <g strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="54" cy="46" r="24" />
          <circle cx="45" cy="44" r="3.5" />
          <circle cx="63" cy="44" r="3.5" />
          <path d="M42 68 L66 68 L62 80 L46 80 Z" />
        </g>
      );
  }
}

export const EnemyEmblem: React.FC<EnemyEmblemProps> = ({
  enemy,
  artStyle,
  size = 'lg',
}) => {
  const customArt = getArtUrl(`enemy_${enemy.id}`);

  if (customArt) {
    return (
      <div className={`cdx-emblem cdx-emblem--${artStyle} cdx-emblem--${size} is-raster`}>
        <img src={customArt} alt={enemy.name} draggable={false} />
      </div>
    );
  }

  return (
    <div
      className={`cdx-emblem cdx-emblem--${artStyle} cdx-emblem--${size}`}
      style={{ ['--emblem-accent' as string]: enemy.accentColor }}
      aria-hidden="true"
    >
      <svg viewBox="0 0 108 100" className="cdx-emblem__svg">
        {artStyle === 'terminal' && (
          <g className="cdx-radar-bg">
            <circle cx="54" cy="50" r="45" strokeWidth="0.9" opacity="0.55" />
            <circle cx="54" cy="50" r="29" strokeWidth="0.7" opacity="0.38" />
            <circle cx="54" cy="50" r="14" strokeWidth="0.6" opacity="0.28" />
            <line x1="9" y1="50" x2="99" y2="50" strokeWidth="0.5" opacity="0.25" />
            <line x1="54" y1="5" x2="54" y2="95" strokeWidth="0.5" opacity="0.25" />
            <line
              x1="54"
              y1="50"
              x2="54"
              y2="6"
              strokeWidth="1.8"
              className="cdx-radar-sweep"
            />
          </g>
        )}
        {artStyle === 'journal' && (
          <g opacity="0.18" strokeWidth="0.8">
            <line x1="12" y1="88" x2="36" y2="64" />
            <line x1="18" y1="92" x2="48" y2="62" />
            <line x1="66" y1="34" x2="94" y2="6" />
            <line x1="72" y1="40" x2="98" y2="14" />
          </g>
        )}
        <g className="cdx-emblem__art">{renderEnemyVector(enemy.id, enemy.tier)}</g>
      </svg>
      <span className="cdx-emblem__emoji-tag" title="原型图标">
        {enemy.artEmoji}
      </span>
    </div>
  );
};
