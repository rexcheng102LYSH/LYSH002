import React, { useMemo, useState } from 'react';
import {
  Shield,
  Dog,
  Crosshair,
  Map as MapIcon,
  Flame,
  BookOpen,
  ArrowUpRight,
} from 'lucide-react';
import { GAME_CONSTANTS as K } from '../../data/constants';
import {
  DAMAGE_RULE_STEPS,
  getGlossary,
  type GlossaryCategory,
} from '../../codex/glossary';
import type { CodexIndex, CodexTab } from '../../codex/codexIndex';
import type { ArtStyle } from '../../services/settings';

interface CodexRulesViewProps {
  codex: CodexIndex;
  artStyle: ArtStyle;
  query: string;
  onJump: (tab: CodexTab, id: string) => void;
}

export const CodexRulesView: React.FC<CodexRulesViewProps> = ({
  codex,
  artStyle,
  query,
  onJump,
}) => {
  const [cat, setCat] = useState<'all' | GlossaryCategory>('all');
  const glossary = useMemo(() => getGlossary(), []);

  const filteredTerms = useMemo(() => {
    const q = query.trim().toLowerCase();
    return glossary.filter((t) => {
      if (cat !== 'all' && t.category !== cat) return false;
      if (q && !`${t.name} ${t.text} ${t.category}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [glossary, cat, query]);

  // 实时根据 GAME_CONSTANTS 算出第 1–19 层强怪池转化概率曲线
  const floorCurve = useMemo(() => {
    const rows: { floor: number; strongPct: number; campfireFixed: boolean }[] = [];
    for (let f = 1; f <= K.MAP_PATH_FLOORS; f++) {
      const strongPct =
        f <= K.MAP_WEAK_ONLY_UNTIL_FLOOR
          ? 0
          : Math.min(
              100,
              Math.round((f - K.MAP_WEAK_ONLY_UNTIL_FLOOR) * K.MAP_STRONG_RATE_INCREMENT_PER_FLOOR * 100),
            );
      rows.push({
        floor: f,
        strongPct,
        campfireFixed: K.MAP_FIXED_CAMPFIRE_FLOORS.includes(f),
      });
    }
    return rows;
  }, []);

  return (
    <div className={`cdx-rules-wrap cdx-rules-wrap--${artStyle}`}>
      {/* 1. 基础面板与资源经济 */}
      <section className="cdx-rules-card">
        <div className="cdx-rules-card__head">
          <Crosshair size={16} />
          <h3>角色基准与废土经济（实时读取 GAME_CONSTANTS）</h3>
        </div>
        <div className="cdx-const-grid">
          <div className="cdx-const-item">
            <span>女枪手初始生命</span>
            <strong>{K.HERO_MAX_HP} HP</strong>
          </div>
          <div className="cdx-const-item">
            <span>阿拉斯加初始生命</span>
            <strong>{K.DOG_MAX_HP} HP</strong>
          </div>
          <div className="cdx-const-item">
            <span>初始现金 / 子弹</span>
            <strong>
              {K.STARTING_GOLD}$ · {K.STARTING_BULLETS} 发
            </strong>
          </div>
          <div className="cdx-const-item">
            <span>每回合费用 / 摸牌</span>
            <strong>
              {K.BASE_ENERGY_PER_TURN} 费 · {K.BASE_DRAW_PER_TURN} 张
            </strong>
          </div>
          <div className="cdx-const-item">
            <span>手牌上限</span>
            <strong>{K.MAX_HAND_SIZE} 张</strong>
          </div>
          <div className="cdx-const-item">
            <span>小贩子弹单价 / 库存</span>
            <strong>
              {K.BULLET_PRICE_MIN}–{K.BULLET_PRICE_MAX}$ · {K.BULLET_STOCK_MIN}–{K.BULLET_STOCK_MAX} 发
            </strong>
          </div>
          <div className="cdx-const-item">
            <span>小贩删牌服务</span>
            <strong>
              基础 {K.SHOP_CARD_REMOVE_BASE_COST}$ (+{K.SHOP_CARD_REMOVE_STEP}$/次)
            </strong>
          </div>
          <div className="cdx-const-item">
            <span>篝火休整回复</span>
            <strong>最大生命 ×{Math.round(K.CAMPFIRE_HEAL_RATIO * 100)}%</strong>
          </div>
        </div>
      </section>

      {/* 2. 核心独创机制：人犬承伤与击昏溢出保护 */}
      <section className="cdx-rules-card">
        <div className="cdx-rules-card__head">
          <Dog size={16} />
          <h3>核心机制：人犬承伤 · 格挡代挡 · 击昏溢出全免伤</h3>
        </div>
        <div className="cdx-rule-flow">
          {DAMAGE_RULE_STEPS.map((step, idx) => (
            <div key={step.title} className="cdx-rule-step">
              <div className="cdx-rule-step__num">{idx + 1}</div>
              <div>
                <strong>{step.title}</strong>
                <p>{step.text}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* 3. 第一幕 20 层大地图演进规律 */}
      <section className="cdx-rules-card">
        <div className="cdx-rules-card__head">
          <MapIcon size={16} />
          <h3>
            第一幕 {K.MAP_TOTAL_FLOORS} 层大地图法则（非首领节点固定 {K.MAP_NON_BOSS_NODE_COUNT} 个）
          </h3>
        </div>
        <div className="cdx-map-summary">
          <span>
            <Shield size={13} /> 弱怪奖 {K.WEAK_ENEMY_CARD_REWARDS} 次卡 · 强怪奖{' '}
            {K.STRONG_ENEMY_CARD_REWARDS} 次卡 · 精英奖 {K.ELITE_CARD_REWARDS} 次卡 +{' '}
            {K.ELITE_RELIC_REWARDS} 遗物
          </span>
          <span>
            <Flame size={13} /> 必出篝火层：F{K.MAP_FIXED_CAMPFIRE_FLOORS.join(' / F')}（且篝火与小贩均不相邻）
          </span>
          <span>
            随机率：精英 {Math.round(K.MAP_ELITE_RATE * 100)}% (F{K.MAP_WEAK_ONLY_UNTIL_FLOOR + 1}+) · 事件{' '}
            {Math.round(K.MAP_EVENT_RATE * 100)}% · 小贩 {Math.round(K.MAP_MERCHANT_RATE * 100)}% (≥
            {K.MAP_MIN_MERCHANTS}) · 篝火 {Math.round(K.MAP_CAMPFIRE_RATE * 100)}%
          </span>
        </div>

        <div className="cdx-curve-chart" aria-label="各层强怪池概率演进图">
          {floorCurve.map((row) => (
            <div key={row.floor} className="cdx-curve-col" title={`第 ${row.floor} 层：强怪转化率 ${row.strongPct}%${row.campfireFixed ? '（必出篝火层）' : ''}`}>
              <div className="cdx-curve-bar-track">
                <div
                  className={`cdx-curve-bar-fill ${row.campfireFixed ? 'is-fire' : ''}`}
                  style={{ height: `${Math.max(4, row.strongPct)}%` }}
                />
              </div>
              <span className="cdx-curve-pct">{row.strongPct > 0 ? `${row.strongPct}` : '弱'}</span>
              <span className={`cdx-curve-floor ${row.campfireFixed ? 'is-fire' : ''}`}>
                F{row.floor}
              </span>
            </div>
          ))}
        </div>
      </section>

      {/* 4. 互动术语词典 */}
      <section className="cdx-rules-card">
        <div className="cdx-rules-card__head">
          <BookOpen size={16} />
          <h3>荒原术语词典（悬停任意卡牌描述也可即时查看）</h3>
        </div>
        <div className="cdx-filter-group" style={{ marginBottom: 12 }}>
          {(['all', '卡牌关键词', '核心机制', '资源', '状态'] as const).map((c) => (
            <button
              key={c}
              type="button"
              className={`cdx-chip ${cat === c ? 'is-active' : ''}`}
              onClick={() => setCat(c)}
            >
              {c === 'all' ? '全部词条' : c}
            </button>
          ))}
        </div>

        <div className="cdx-glossary-grid">
          {filteredTerms.map((term) => {
            const matchingCards = codex.cards.filter((c) => c.keywords.includes(term.id));
            return (
              <div key={term.id} className="cdx-glossary-card">
                <div className="cdx-glossary-card__head">
                  <strong>{term.name}</strong>
                  <span>{term.category}</span>
                </div>
                <p>{term.text}</p>
                {matchingCards.length > 0 && (
                  <div className="cdx-glossary-refs">
                    <small>关联卡牌（{matchingCards.length}）：</small>
                    {matchingCards.slice(0, 4).map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        className="cdx-mini-jump"
                        onClick={() => onJump('cards', c.id)}
                      >
                        {c.def.name}
                        <ArrowUpRight size={10} />
                      </button>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
};
