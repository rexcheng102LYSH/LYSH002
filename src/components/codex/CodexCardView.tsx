import React, { useMemo, useState } from 'react';
import {
  ArrowUpRight,
  Crosshair,
  Dog,
  Sparkles,
  Tag,
  Layers,
  Shield,
  Flame,
  Filter,
} from 'lucide-react';
import {
  CARD_RARITY_LABEL,
  CARD_STAT_FIELDS,
  CARD_TARGET_LABEL,
  CARD_TYPE_LABEL,
  type CardEntry,
  type CodexIndex,
  type CodexTab,
} from '../../codex/codexIndex';
import { getGlossary } from '../../codex/glossary';
import { getArtUrl } from '../../data/artManifest';
import type { CardDefinition } from '../../engine/types';
import type { ArtStyle } from '../../services/settings';
import type { CodexProgress } from '../../services/codexProgress';
import { audioEngine } from '../../services/audioEngine';
import { RichText } from './RichText';

interface CodexCardViewProps {
  codex: CodexIndex;
  progress: CodexProgress;
  artStyle: ArtStyle;
  query: string;
  selectedId: string | null;
  onSelect: (id: string) => void;
  onJump: (tab: CodexTab, id: string) => void;
}

type RarityFilter = 'all' | CardDefinition['rarity'];
type TypeFilter = 'all' | CardDefinition['type'];
type TagFilter = 'all' | 'bullet' | 'dog' | 'innate' | 'retain' | 'exhaust';
type SortKey = 'default' | 'cost_asc' | 'cost_desc' | 'damage_desc';

export const CodexCardView: React.FC<CodexCardViewProps> = ({
  codex,
  progress,
  artStyle,
  query,
  selectedId,
  onSelect,
  onJump,
}) => {
  const [rarity, setRarity] = useState<RarityFilter>('all');
  const [cardType, setCardType] = useState<TypeFilter>('all');
  const [tag, setTag] = useState<TagFilter>('all');
  const [sortBy, setSortBy] = useState<SortKey>('default');
  const [showUpgraded, setShowUpgraded] = useState(false);

  const glossaryById = useMemo(() => {
    const map = new Map(getGlossary().map((g) => [g.id, g]));
    return map;
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = codex.cards.filter((entry) => {
      if (rarity !== 'all' && entry.def.rarity !== rarity) return false;
      if (cardType !== 'all' && entry.def.type !== cardType) return false;
      if (tag !== 'all') {
        if (tag === 'bullet' && !(entry.def.bulletCost || entry.def.gainBullets)) return false;
        if (tag === 'dog' && !(entry.def.requiresDogAlive || entry.def.bonusDamageIfDogAlive || entry.def.healDog)) return false;
        if (tag === 'innate' && !entry.def.innate) return false;
        if (tag === 'retain' && !entry.def.retain) return false;
        if (tag === 'exhaust' && !entry.def.exhaust) return false;
      }
      if (q && !entry.searchText.includes(q)) return false;
      return true;
    });

    if (sortBy === 'cost_asc') return [...list].sort((a, b) => a.def.cost - b.def.cost);
    if (sortBy === 'cost_desc') return [...list].sort((a, b) => b.def.cost - a.def.cost);
    if (sortBy === 'damage_desc') {
      const dmgOf = (c: CardEntry) => (c.def.damage ?? 0) * (c.def.hits ?? 1);
      return [...list].sort((a, b) => dmgOf(b) - dmgOf(a));
    }
    return list;
  }, [codex.cards, rarity, cardType, tag, sortBy, query]);

  const activeEntry =
    filtered.find((c) => c.id === selectedId) ??
    (selectedId ? codex.cardById[selectedId] : undefined) ??
    filtered[0] ??
    null;

  const shownDef =
    activeEntry && showUpgraded && activeEntry.upgraded
      ? activeEntry.upgraded
      : activeEntry?.def ?? null;

  const upgradedNums = useMemo(() => {
    if (!activeEntry || !showUpgraded || !activeEntry.upgraded) return undefined;
    const nums: number[] = [];
    for (const f of CARD_STAT_FIELDS) {
      const baseVal = activeEntry.def[f.key];
      const upVal = activeEntry.upgraded[f.key];
      if (typeof upVal === 'number' && upVal !== baseVal) {
        nums.push(upVal);
      }
    }
    return nums;
  }, [activeEntry, showUpgraded]);

  return (
    <div className={`cdx-split cdx-split--${artStyle}`}>
      {/* 左栏：筛选条 + 卡牌陈列网格 */}
      <div className="cdx-pane cdx-pane--list">
        <div className="cdx-filter-bar">
          <div className="cdx-filter-group">
            <span className="cdx-filter-icon">
              <Filter size={13} />
            </span>
            {(['all', 'starter', 'common', 'uncommon', 'rare'] as RarityFilter[]).map((r) => (
              <button
                key={r}
                type="button"
                className={`cdx-chip ${rarity === r ? 'is-active' : ''}`}
                onClick={() => setRarity(r)}
              >
                {r === 'all' ? '全稀有度' : CARD_RARITY_LABEL[r]}
              </button>
            ))}
          </div>

          <div className="cdx-filter-group">
            {(['all', 'attack', 'skill', 'power'] as TypeFilter[]).map((t) => (
              <button
                key={t}
                type="button"
                className={`cdx-chip ${cardType === t ? 'is-active' : ''}`}
                onClick={() => setCardType(t)}
              >
                {t === 'all' ? '全类型' : CARD_TYPE_LABEL[t]}
              </button>
            ))}
            <span className="cdx-filter-sep" />
            {(
              [
                ['all', '全词条'],
                ['bullet', '子弹'],
                ['dog', '猎犬'],
                ['innate', '固有'],
                ['retain', '保留'],
                ['exhaust', '消耗'],
              ] as [TagFilter, string][]
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                className={`cdx-chip ${tag === k ? 'is-active' : ''}`}
                onClick={() => setTag(k)}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="cdx-filter-row-end">
            <label className="cdx-upgrade-toggle">
              <input
                type="checkbox"
                checked={showUpgraded}
                onChange={(e) => {
                  setShowUpgraded(e.target.checked);
                  audioEngine.playStyleCue(artStyle);
                }}
              />
              <Sparkles size={13} />
              <span>显示升级版 (+)</span>
            </label>

            <select
              className="cdx-sort-select"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortKey)}
              aria-label="排序方式"
            >
              <option value="default">默认排序（稀有度）</option>
              <option value="cost_asc">费用：低 → 高</option>
              <option value="cost_desc">费用：高 → 低</option>
              <option value="damage_desc">总伤害：高 → 低</option>
            </select>

            <span className="cdx-count-note">
              共 {filtered.length} / {codex.cards.length} 张
            </span>
          </div>
        </div>

        <div className="cdx-card-grid">
          {filtered.length === 0 ? (
            <div className="cdx-empty">没有符合当前筛选条件的卡牌。</div>
          ) : (
            filtered.map((entry, idx) => {
              const card = showUpgraded && entry.upgraded ? entry.upgraded : entry.def;
              const artUrl = getArtUrl(card.artId);
              const isSelected = activeEntry?.id === entry.id;
              const seen = Boolean(progress.cardsSeen[entry.id]);
              const tilt = artStyle === 'dossier' ? ((idx % 5) - 2) * 0.65 : 0;

              return (
                <button
                  key={entry.id}
                  type="button"
                  className={[
                    'cdx-mini-card',
                    `cdx-mini-card--${card.type}`,
                    `cdx-rarity--${card.rarity}`,
                    isSelected ? 'is-selected' : '',
                  ].join(' ')}
                  style={
                    tilt !== 0
                      ? { ['--card-tilt' as string]: `${tilt}deg` }
                      : undefined
                  }
                  onClick={() => {
                    onSelect(entry.id);
                    audioEngine.playStyleCue(artStyle);
                  }}
                >
                  {artStyle === 'dossier' && <span className="cdx-pin" aria-hidden="true" />}
                  {artStyle === 'journal' && <span className="cdx-tape-sm" aria-hidden="true" />}

                  <div className="cdx-mini-card__cost">{card.cost}</div>

                  {card.bulletCost ? (
                    <div className="cdx-mini-card__badge cdx-mini-card__badge--ammo">
                      <Crosshair size={10} />×{card.bulletCost}
                    </div>
                  ) : card.requiresDogAlive ? (
                    <div className="cdx-mini-card__badge cdx-mini-card__badge--dog">
                      <Dog size={10} />活犬
                    </div>
                  ) : null}

                  <div className="cdx-mini-card__name">
                    <span className={showUpgraded && entry.upgraded ? 'cdx-is-up' : undefined}>
                      {card.name}
                    </span>
                  </div>

                  <div className="cdx-mini-card__art">
                    {artUrl ? (
                      <img src={artUrl} alt={card.name} draggable={false} />
                    ) : (
                      <div className="cdx-mini-card__art-empty">
                        {card.type === 'attack' ? (
                          <Flame size={22} />
                        ) : card.type === 'skill' ? (
                          <Shield size={22} />
                        ) : (
                          <Sparkles size={22} />
                        )}
                      </div>
                    )}
                    <span className="cdx-mini-card__type">
                      {CARD_RARITY_LABEL[card.rarity]}·{CARD_TYPE_LABEL[card.type]}
                    </span>
                  </div>

                  <div className="cdx-mini-card__desc">{card.description}</div>

                  {seen && <span className="cdx-seen-dot" title="已在本机存档中持有过" />}
                </button>
              );
            })
          )}
        </div>
      </div>

      {/* 右栏：单卡百科精读档案 */}
      <aside className="cdx-pane cdx-pane--detail">
        {!activeEntry || !shownDef ? (
          <div className="cdx-empty">请选择一张卡牌查看百科详情。</div>
        ) : (
          <div className="cdx-detail-scroll">
            <div className="cdx-detail-hero cdx-detail-hero--card">
              {/* 大号卡牌视觉展示 */}
              <div
                className={[
                  'cdx-showcase-card',
                  `cdx-mini-card--${shownDef.type}`,
                  `cdx-rarity--${shownDef.rarity}`,
                ].join(' ')}
              >
                {artStyle === 'dossier' && <span className="cdx-pin" aria-hidden="true" />}
                {artStyle === 'journal' && <span className="cdx-tape-lg" aria-hidden="true" />}
                <div className="cdx-showcase-card__cost">{shownDef.cost}</div>
                {shownDef.bulletCost ? (
                  <div className="cdx-mini-card__badge cdx-mini-card__badge--ammo">
                    <Crosshair size={11} />×{shownDef.bulletCost}
                  </div>
                ) : shownDef.requiresDogAlive ? (
                  <div className="cdx-mini-card__badge cdx-mini-card__badge--dog">
                    <Dog size={11} />活犬
                  </div>
                ) : null}

                <div className="cdx-showcase-card__title">
                  <strong className={showUpgraded && activeEntry.upgraded ? 'cdx-is-up' : ''}>
                    {shownDef.name}
                  </strong>
                  <span>{shownDef.englishName}</span>
                </div>

                <div className="cdx-showcase-card__art">
                  {getArtUrl(shownDef.artId) ? (
                    <img
                      src={getArtUrl(shownDef.artId)!}
                      alt={shownDef.name}
                      draggable={false}
                    />
                  ) : (
                    <div className="cdx-mini-card__art-empty">
                      <Layers size={30} />
                    </div>
                  )}
                  <span className="cdx-mini-card__type">
                    {CARD_RARITY_LABEL[shownDef.rarity]} · {CARD_TYPE_LABEL[shownDef.type]}
                  </span>
                </div>

                <div className="cdx-showcase-card__desc">
                  <RichText
                    text={shownDef.description}
                    codex={codex}
                    highlightNumbers={upgradedNums}
                    onJump={onJump}
                  />
                </div>
              </div>

              {/* 基本档案元数据 */}
              <div className="cdx-detail-meta">
                <div className="cdx-eyebrow">
                  {artStyle === 'terminal'
                    ? `[CARD_RECORD // #${activeEntry.id.toUpperCase()}]`
                    : `卡牌建档 · #${activeEntry.id}`}
                </div>
                <h3 className="cdx-detail-title">
                  {shownDef.name}
                  <small>{shownDef.englishName}</small>
                </h3>

                <div className="cdx-meta-pills">
                  <span>稀有度：{CARD_RARITY_LABEL[shownDef.rarity]}</span>
                  <span>类型：{CARD_TYPE_LABEL[shownDef.type]}</span>
                  <span>目标：{CARD_TARGET_LABEL[shownDef.target]}</span>
                  <span>费用：{shownDef.cost}</span>
                  {progress.cardsSeen[activeEntry.id] ? (
                    <span className="is-highlight">已持有记录</span>
                  ) : null}
                </div>

                <div className="cdx-effect-box">
                  <div className="cdx-section-label">
                    {showUpgraded && activeEntry.upgraded ? '升级版 (+) 效果' : '基础效果'}
                  </div>
                  <p>
                    <RichText
                      text={shownDef.description}
                      codex={codex}
                      highlightNumbers={upgradedNums}
                      onJump={onJump}
                    />
                  </p>
                </div>

                {activeEntry.upgraded && (
                  <button
                    type="button"
                    className="cdx-inline-toggle"
                    onClick={() => {
                      setShowUpgraded((v) => !v);
                      audioEngine.playStyleCue(artStyle);
                    }}
                  >
                    <Sparkles size={13} />
                    <span>
                      {showUpgraded ? '切回基础版本' : `对比篝火强化版（${activeEntry.upgraded.name}）`}
                    </span>
                  </button>
                )}
              </div>
            </div>

            {/* 数值对照表（基础 vs 升级版） */}
            <div className="cdx-block">
              <div className="cdx-section-label">面板数值对照（实时读取 src/data/cards.ts）</div>
              <table className="cdx-stat-table">
                <thead>
                  <tr>
                    <th>属性项</th>
                    <th>基础版</th>
                    <th>强化版 (+)</th>
                  </tr>
                </thead>
                <tbody>
                  {CARD_STAT_FIELDS.filter(
                    (f) =>
                      activeEntry.def[f.key] !== undefined ||
                      activeEntry.upgraded?.[f.key] !== undefined,
                  ).map((f) => {
                    const baseVal = activeEntry.def[f.key];
                    const upVal = activeEntry.upgraded ? activeEntry.upgraded[f.key] : baseVal;
                    const changed = upVal !== baseVal;
                    return (
                      <tr key={f.key}>
                        <td>{f.label}</td>
                        <td>{String(baseVal ?? '—')}</td>
                        <td className={changed ? 'cdx-is-up' : undefined}>
                          {String(upVal ?? '—')}
                          {changed && typeof baseVal === 'number' && typeof upVal === 'number' && (
                            <small>
                              {' '}
                              ({upVal - baseVal > 0 ? `+${upVal - baseVal}` : upVal - baseVal})
                            </small>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* 获取途径 */}
            <div className="cdx-block">
              <div className="cdx-section-label">获取途径</div>
              <div className="cdx-source-list">
                {activeEntry.sources.map((src, i) =>
                  src.kind === 'event' && src.refId ? (
                    <button
                      key={i}
                      type="button"
                      className="cdx-source-pill is-link"
                      onClick={() => onJump('events', src.refId!)}
                    >
                      <Tag size={12} />
                      <span>{src.label}</span>
                      <ArrowUpRight size={12} />
                    </button>
                  ) : (
                    <span key={i} className="cdx-source-pill">
                      <Tag size={12} />
                      <span>{src.label}</span>
                    </span>
                  ),
                )}
              </div>
            </div>

            {/* 联动遗物 */}
            {activeEntry.relatedRelicIds.length > 0 && (
              <div className="cdx-block">
                <div className="cdx-section-label">协同遗物（点击跳转）</div>
                <div className="cdx-ref-chips">
                  {activeEntry.relatedRelicIds.map((rid) => {
                    const relic = codex.relicById[rid];
                    if (!relic) return null;
                    return (
                      <button
                        key={rid}
                        type="button"
                        className="cdx-ref-chip"
                        onClick={() => onJump('relics', rid)}
                      >
                        <span>{relic.def.icon}</span>
                        <strong>{relic.def.name}</strong>
                        <ArrowUpRight size={12} />
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* 本卡涉及词条速解 */}
            {activeEntry.keywords.length > 0 && (
              <div className="cdx-block">
                <div className="cdx-section-label">词条详解</div>
                <div className="cdx-glossary-mini-list">
                  {activeEntry.keywords.map((kwId) => {
                    const term = glossaryById.get(kwId);
                    if (!term) return null;
                    return (
                      <div key={kwId} className="cdx-glossary-mini">
                        <strong>{term.name}</strong>
                        <span>{term.text}</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}
      </aside>
    </div>
  );
};
