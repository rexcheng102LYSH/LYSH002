import React, { useMemo, useState } from 'react';
import {
  ArrowUpRight,
  Compass,
  Eye,
  EyeOff,
  Lock,
  Sparkles,
} from 'lucide-react';
import type { CodexIndex, CodexTab } from '../../codex/codexIndex';
import type { ArtStyle } from '../../services/settings';
import type { CodexProgress } from '../../services/codexProgress';
import { audioEngine } from '../../services/audioEngine';
import { RichText } from './RichText';

interface CodexEventViewProps {
  codex: CodexIndex;
  progress: CodexProgress;
  artStyle: ArtStyle;
  query: string;
  selectedId: string | null;
  onSelect: (id: string) => void;
  onJump: (tab: CodexTab, id: string) => void;
}

export const CodexEventView: React.FC<CodexEventViewProps> = ({
  codex,
  progress,
  artStyle,
  query,
  selectedId,
  onSelect,
  onJump,
}) => {
  const [showOutcomes, setShowOutcomes] = useState(false);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return codex.events.filter((e) => !q || e.searchText.includes(q));
  }, [codex.events, query]);

  const active =
    filtered.find((e) => e.id === selectedId) ??
    (selectedId ? codex.eventById[selectedId] : undefined) ??
    filtered[0] ??
    null;

  return (
    <div className={`cdx-split cdx-split--${artStyle}`}>
      {/* 左栏：事件列表 */}
      <div className="cdx-pane cdx-pane--list">
        <div className="cdx-filter-bar">
          <div className="cdx-filter-row-end">
            <span className="cdx-count-note">
              已收录 {filtered.length} / {codex.events.length} 则废土遭遇事件
            </span>
          </div>
        </div>

        <div className="cdx-event-list">
          {filtered.length === 0 ? (
            <div className="cdx-empty">没有匹配的废土事件。</div>
          ) : (
            filtered.map((ev, idx) => {
              const isSelected = active?.id === ev.id;
              const seenCount = progress.eventsSeen[ev.id] ?? 0;
              return (
                <button
                  key={ev.id}
                  type="button"
                  className={`cdx-event-tile ${isSelected ? 'is-selected' : ''}`}
                  onClick={() => {
                    onSelect(ev.id);
                    audioEngine.playStyleCue(artStyle);
                  }}
                >
                  <div className="cdx-event-tile__head">
                    <span className="cdx-event-idx">
                      {artStyle === 'terminal'
                        ? `LOG_${String(idx + 1).padStart(2, '0')}`
                        : `见闻 #${String(idx + 1).padStart(2, '0')}`}
                    </span>
                    <span className="cdx-event-choices-count">
                      {ev.choices.length} 个分支
                    </span>
                  </div>
                  <strong>{ev.def.title}</strong>
                  <span className="cdx-event-tile__sub">{ev.def.subtitle}</span>
                  {seenCount > 0 && (
                    <span className="cdx-event-seen">已遭遇 {seenCount} 次</span>
                  )}
                </button>
              );
            })
          )}
        </div>
      </div>

      {/* 右栏：事件剪报 / 异常日志 / 旅途见闻 */}
      <aside className="cdx-pane cdx-pane--detail">
        {!active ? (
          <div className="cdx-empty">请选择一则废土事件查看所有选项与结算详情。</div>
        ) : (
          <div className="cdx-detail-scroll">
            <article className={`cdx-event-sheet cdx-event-sheet--${artStyle}`}>
              {artStyle === 'dossier' && (
                <div className="cdx-gazette-masthead">
                  <span>荒原公报 · THE WASTELAND GAZETTE</span>
                  <span>第 1 幕 · 实地见闻剪报</span>
                </div>
              )}

              <div className="cdx-event-sheet__head">
                <div>
                  <div className="cdx-eyebrow">
                    <Compass size={12} /> {active.def.subtitle} · #{active.id}
                  </div>
                  <h3 className="cdx-detail-title">{active.def.title}</h3>
                </div>
                <button
                  type="button"
                  className="cdx-inline-toggle"
                  onClick={() => setShowOutcomes((v) => !v)}
                >
                  {showOutcomes ? <EyeOff size={13} /> : <Eye size={13} />}
                  <span>{showOutcomes ? '隐藏结果实录' : '展开结果实录（剧透）'}</span>
                </button>
              </div>

              <blockquote className="cdx-event-narrative">{active.def.narrative}</blockquote>

              <div className="cdx-section-label">
                全分支抉择解析（沙盒实时探针读取真实数值变化）
              </div>

              <div className="cdx-choice-cards">
                {active.choices.map((ch, idx) => (
                  <div key={ch.id} className="cdx-choice-card">
                    <div className="cdx-choice-card__top">
                      <span className="cdx-choice-num">选项 {idx + 1}</span>
                      <strong>{ch.label}</strong>
                      {ch.condition && (
                        <span className="cdx-choice-cond" title="不满足条件时的提示">
                          <Lock size={11} /> {ch.condition}
                        </span>
                      )}
                    </div>

                    <div className="cdx-choice-hint">
                      <RichText text={ch.hint} codex={codex} onJump={onJump} />
                    </div>

                    {/* 沙盒探针解析出的结构化真实效果 */}
                    {(ch.deltas.length > 0 ||
                      ch.addedCardIds.length > 0 ||
                      ch.addedRelicIds.length > 0 ||
                      ch.removedCardCount > 0) && (
                      <div className="cdx-delta-chips">
                        {ch.deltas.map((d) => (
                          <span
                            key={d.key}
                            className={`cdx-delta-chip ${d.delta > 0 ? 'is-gain' : 'is-loss'}`}
                          >
                            {d.label} {d.delta > 0 ? `+${d.delta}` : d.delta}
                          </span>
                        ))}
                        {ch.addedCardIds.map((cid, i) => {
                          const c = codex.cardById[cid];
                          return (
                            <button
                              key={`${cid}-${i}`}
                              type="button"
                              className="cdx-delta-chip is-card"
                              onClick={() => onJump('cards', cid)}
                            >
                              <Sparkles size={11} />
                              <span>获得卡牌：{c?.def.name ?? cid}</span>
                              <ArrowUpRight size={11} />
                            </button>
                          );
                        })}
                        {ch.addedRelicIds.map((rid, i) => {
                          const r = codex.relicById[rid];
                          return (
                            <button
                              key={`${rid}-${i}`}
                              type="button"
                              className="cdx-delta-chip is-card"
                              onClick={() => onJump('relics', rid)}
                            >
                              <span>获得遗物：{r?.def.name ?? rid}</span>
                              <ArrowUpRight size={11} />
                            </button>
                          );
                        })}
                        {ch.removedCardCount > 0 && (
                          <span className="cdx-delta-chip is-loss">
                            移除卡牌 ×{ch.removedCardCount}
                          </span>
                        )}
                      </div>
                    )}

                    {showOutcomes && ch.outcomeText && (
                      <div className="cdx-choice-outcome">
                        <span>结果实录：</span>
                        <RichText text={ch.outcomeText} codex={codex} onJump={onJump} />
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </article>
          </div>
        )}
      </aside>
    </div>
  );
};
