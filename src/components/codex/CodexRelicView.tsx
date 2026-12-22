import React, { useMemo, useState } from 'react';
import { ArrowUpRight, Clock, Tag } from 'lucide-react';
import {
  RELIC_RARITY_LABEL,
  type CodexIndex,
  type CodexTab,
} from '../../codex/codexIndex';
import type { RelicDefinition } from '../../engine/types';
import type { ArtStyle } from '../../services/settings';
import type { CodexProgress } from '../../services/codexProgress';
import { audioEngine } from '../../services/audioEngine';
import { RelicEmblem } from './RelicEmblem';
import { RichText } from './RichText';

interface CodexRelicViewProps {
  codex: CodexIndex;
  progress: CodexProgress;
  artStyle: ArtStyle;
  query: string;
  selectedId: string | null;
  onSelect: (id: string) => void;
  onJump: (tab: CodexTab, id: string) => void;
}

type RarityFilter = 'all' | RelicDefinition['rarity'];

export const CodexRelicView: React.FC<CodexRelicViewProps> = ({
  codex,
  progress,
  artStyle,
  query,
  selectedId,
  onSelect,
  onJump,
}) => {
  const [rarity, setRarity] = useState<RarityFilter>('all');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return codex.relics.filter((r) => {
      if (rarity !== 'all' && r.def.rarity !== rarity) return false;
      if (q && !r.searchText.includes(q)) return false;
      return true;
    });
  }, [codex.relics, rarity, query]);

  const active =
    filtered.find((r) => r.id === selectedId) ??
    (selectedId ? codex.relicById[selectedId] : undefined) ??
    filtered[0] ??
    null;

  return (
    <div className={`cdx-split cdx-split--${artStyle}`}>
      {/* 左栏：遗物证物陈列 */}
      <div className="cdx-pane cdx-pane--list">
        <div className="cdx-filter-bar">
          <div className="cdx-filter-group">
            {(['all', 'common', 'uncommon', 'rare'] as RarityFilter[]).map((r) => (
              <button
                key={r}
                type="button"
                className={`cdx-chip ${rarity === r ? 'is-active' : ''}`}
                onClick={() => setRarity(r)}
              >
                {r === 'all' ? '全部稀有度' : RELIC_RARITY_LABEL[r]}
              </button>
            ))}
          </div>
          <div className="cdx-filter-row-end">
            <span className="cdx-count-note">
              共 {filtered.length} / {codex.relics.length} 件遗物
            </span>
          </div>
        </div>

        <div className={`cdx-relic-grid cdx-relic-grid--${artStyle}`}>
          {filtered.length === 0 ? (
            <div className="cdx-empty">没有符合筛选条件的遗物。</div>
          ) : (
            filtered.map((entry, idx) => {
              const isSelected = active?.id === entry.id;
              const ownedBefore = Boolean(progress.relicsSeen[entry.id]);
              return (
                <button
                  key={entry.id}
                  type="button"
                  className={[
                    'cdx-relic-tile',
                    `cdx-rarity--${entry.def.rarity}`,
                    isSelected ? 'is-selected' : '',
                  ].join(' ')}
                  onClick={() => {
                    onSelect(entry.id);
                    audioEngine.playStyleCue(artStyle);
                  }}
                >
                  {artStyle === 'dossier' && <span className="cdx-grommet" aria-hidden="true" />}
                  <div className="cdx-relic-tile__head">
                    <span className="cdx-relic-code">
                      {artStyle === 'terminal'
                        ? `MOD_${String(idx + 1).padStart(2, '0')}`
                        : `证物 #${String(idx + 1).padStart(2, '0')}`}
                    </span>
                    <span className="cdx-relic-rarity">
                      {RELIC_RARITY_LABEL[entry.def.rarity]}
                    </span>
                  </div>
                  <RelicEmblem relic={entry.def} artStyle={artStyle} size="sm" />
                  <div className="cdx-relic-tile__name">{entry.def.name}</div>
                  <div className="cdx-relic-tile__trigger">{entry.trigger}</div>
                  {ownedBefore && <span className="cdx-seen-dot" title="已拾取过该遗物" />}
                </button>
              );
            })
          )}
        </div>
      </div>

      {/* 右栏：遗物详述 */}
      <aside className="cdx-pane cdx-pane--detail">
        {!active ? (
          <div className="cdx-empty">请选择一件遗物查看详细信息。</div>
        ) : (
          <div className="cdx-detail-scroll">
            <div className="cdx-detail-hero cdx-detail-hero--relic">
              <div className={`cdx-relic-showcase cdx-relic-showcase--${artStyle}`}>
                {artStyle === 'dossier' && <span className="cdx-grommet" aria-hidden="true" />}
                {artStyle === 'journal' && <span className="cdx-tape-lg" aria-hidden="true" />}
                <RelicEmblem relic={active.def} artStyle={artStyle} size="lg" />
                <span className="cdx-relic-showcase__tag">
                  {RELIC_RARITY_LABEL[active.def.rarity]}遗物
                </span>
              </div>

              <div className="cdx-detail-meta">
                <div className="cdx-eyebrow">
                  {artStyle === 'terminal'
                    ? `[RELIC_SPECIMEN // #${active.id.toUpperCase()}]`
                    : `遗物建档 · #${active.id}`}
                </div>
                <h3 className="cdx-detail-title">{active.def.name}</h3>

                <div className="cdx-meta-pills">
                  <span>稀有度：{RELIC_RARITY_LABEL[active.def.rarity]}</span>
                  <span>
                    <Clock size={12} /> 触发时机：{active.trigger}
                  </span>
                  {progress.relicsSeen[active.id] ? (
                    <span className="is-highlight">已拾取记录</span>
                  ) : null}
                </div>

                <div className="cdx-effect-box">
                  <div className="cdx-section-label">遗物效果</div>
                  <p>
                    <RichText text={active.def.description} codex={codex} onJump={onJump} />
                  </p>
                </div>
              </div>
            </div>

            <div className="cdx-block">
              <div className="cdx-section-label">获取来源</div>
              <div className="cdx-source-list">
                {active.sources.map((src, i) => (
                  <span key={i} className="cdx-source-pill">
                    <Tag size={12} />
                    <span>{src.label}</span>
                  </span>
                ))}
              </div>
            </div>

            {active.relatedCardIds.length > 0 && (
              <div className="cdx-block">
                <div className="cdx-section-label">高协同卡牌（点击跳转查看）</div>
                <div className="cdx-ref-chips">
                  {active.relatedCardIds.map((cid) => {
                    const card = codex.cardById[cid];
                    if (!card) return null;
                    return (
                      <button
                        key={cid}
                        type="button"
                        className="cdx-ref-chip"
                        onClick={() => onJump('cards', cid)}
                      >
                        <strong>{card.def.name}</strong>
                        <span>({card.def.cost}费)</span>
                        <ArrowUpRight size={12} />
                      </button>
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
