import React, { useMemo, useState } from 'react';
import {
  Swords,
  Shield,
  Flame,
  AlertTriangle,
  ArrowUpRight,
  Skull,
  Crosshair,
  MapPin,
} from 'lucide-react';
import {
  ENEMY_TIER_LABEL,
  INTENT_LABEL,
  formatIntentSummary,
  recommendCounterCards,
  type CodexIndex,
  type CodexTab,
  type EnemyEntry,
} from '../../codex/codexIndex';
import type { EnemyTier } from '../../engine/types';
import type { ArtStyle } from '../../services/settings';
import type { CodexProgress } from '../../services/codexProgress';
import { audioEngine } from '../../services/audioEngine';
import { EnemyEmblem } from './EnemyEmblem';

interface CodexEnemyViewProps {
  codex: CodexIndex;
  progress: CodexProgress;
  artStyle: ArtStyle;
  query: string;
  selectedId: string | null;
  onSelect: (id: string) => void;
  onJump: (tab: CodexTab, id: string) => void;
}

type TierFilter = 'all' | EnemyTier;

function buildAsciiHpBar(hp: number, maxRef = 240): string {
  const filled = Math.max(2, Math.min(20, Math.round((hp / maxRef) * 20)));
  return `[${'█'.repeat(filled)}${'·'.repeat(20 - filled)}]`;
}

function buildFieldNote(enemy: EnemyEntry): string {
  const highHit = enemy.maxHit;
  if (enemy.def.tier === 'boss') {
    return `终战警报：单次最高 ${highHit} 点重击，且带力量叠加。务必保留【子弹】与高额格挡，算好阿拉斯加替死免溢出的回合。`;
  }
  if (highHit >= 24) {
    return `单发峰值高达 ${highHit} 点伤害，阿拉斯加吃满极易被【击昏】；高危回合优先叠盾，或用虚弱/高爆发提前斩杀。`;
  }
  if (enemy.hasStrengthGain) {
    return `行动循环里自带力量成长，拖越久越危险，开局尽早交【开枪】或易伤打穿血线。`;
  }
  if (enemy.def.pattern.some((p) => (p.hits ?? 1) > 1)) {
    return `带有多段连击——若狗在前几段被【击昏】，后续几段会直接打到女枪手身上，切记算好残血。`;
  }
  return `循环节奏清晰（${enemy.cycleLength} 回合），适合用基础攻防稳健过渡并节省珍贵【子弹】。`;
}

export const CodexEnemyView: React.FC<CodexEnemyViewProps> = ({
  codex,
  progress,
  artStyle,
  query,
  selectedId,
  onSelect,
  onJump,
}) => {
  const [tier, setTier] = useState<TierFilter>('all');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return codex.enemies.filter((e) => {
      if (tier !== 'all' && e.def.tier !== tier) return false;
      if (q && !e.searchText.includes(q)) return false;
      return true;
    });
  }, [codex.enemies, tier, query]);

  const active =
    filtered.find((e) => e.id === selectedId) ??
    (selectedId ? codex.enemyById[selectedId] : undefined) ??
    filtered[0] ??
    null;

  const counters = useMemo(
    () => (active ? recommendCounterCards(active, codex.cards) : []),
    [active, codex.cards],
  );

  const goldRange = useMemo(() => {
    if (!active || active.encounters.length === 0) return null;
    const min = Math.min(...active.encounters.map((e) => e.goldMin));
    const max = Math.max(...active.encounters.map((e) => e.goldMax));
    return min === max ? `$${min}` : `$${min} – $${max}`;
  }, [active]);

  const kills = active ? progress.enemiesKilled[active.id] ?? 0 : 0;
  const encountered = active ? progress.enemiesEncountered[active.id] ?? 0 : 0;

  return (
    <div className={`cdx-split cdx-split--${artStyle}`}>
      {/* 左栏：敌人目录 */}
      <div className="cdx-pane cdx-pane--list">
        <div className="cdx-filter-bar">
          <div className="cdx-filter-group">
            {(['all', 'weak', 'strong', 'elite', 'boss'] as TierFilter[]).map((t) => (
              <button
                key={t}
                type="button"
                className={`cdx-chip ${tier === t ? 'is-active' : ''}`}
                onClick={() => setTier(t)}
              >
                {t === 'all' ? '全威胁等级' : ENEMY_TIER_LABEL[t]}
              </button>
            ))}
          </div>
          <div className="cdx-filter-row-end">
            <span className="cdx-count-note">
              已收录 {filtered.length} / {codex.enemies.length} 名敌人
            </span>
          </div>
        </div>

        <div className={`cdx-enemy-grid cdx-enemy-grid--${artStyle}`}>
          {filtered.length === 0 ? (
            <div className="cdx-empty">没有符合筛选条件的敌人。</div>
          ) : (
            filtered.map((entry) => {
              const isSelected = active?.id === entry.id;
              const k = progress.enemiesKilled[entry.id] ?? 0;
              return (
                <button
                  key={entry.id}
                  type="button"
                  className={[
                    'cdx-enemy-tile',
                    `cdx-tier--${entry.def.tier}`,
                    isSelected ? 'is-selected' : '',
                  ].join(' ')}
                  onClick={() => {
                    onSelect(entry.id);
                    audioEngine.playStyleCue(artStyle);
                  }}
                >
                  {artStyle === 'dossier' && <span className="cdx-pin" aria-hidden="true" />}
                  {artStyle === 'terminal' ? (
                    <div className="cdx-term-row">
                      <span className="cdx-term-cursor">{isSelected ? '▶' : ' '}</span>
                      <span className="cdx-term-name">{entry.def.name}</span>
                      <span className="cdx-term-meta">
                        HP {entry.def.maxHp} · {ENEMY_TIER_LABEL[entry.def.tier]}
                      </span>
                    </div>
                  ) : (
                    <>
                      <div className="cdx-enemy-tile__top">
                        <span className={`cdx-tier-tag cdx-tier-tag--${entry.def.tier}`}>
                          {ENEMY_TIER_LABEL[entry.def.tier]}
                        </span>
                        <span className="cdx-enemy-tile__hp">HP {entry.def.maxHp}</span>
                      </div>
                      <EnemyEmblem enemy={entry.def} artStyle={artStyle} size="sm" />
                      <div className="cdx-enemy-tile__name">{entry.def.name}</div>
                      <div className="cdx-enemy-tile__sub">{entry.def.title}</div>
                      {k > 0 && <span className="cdx-kill-badge">击毙 ×{k}</span>}
                    </>
                  )}
                </button>
              );
            })
          )}
        </div>
      </div>

      {/* 右栏：敌人深度档案（随三套风格呈现通缉令 / 终端雷达 / 手札素描） */}
      <aside className="cdx-pane cdx-pane--detail">
        {!active ? (
          <div className="cdx-empty">请选择一名敌人查看详细情报。</div>
        ) : (
          <div className="cdx-detail-scroll">
            {/* 头部主视觉：按风格差异化呈现 */}
            <div className={`cdx-enemy-hero cdx-enemy-hero--${artStyle}`}>
              {/* 方案 A：复古西部 WANTED 通缉令海报 */}
              {artStyle === 'dossier' && (
                <div className="cdx-wanted-poster">
                  <span className="cdx-pin cdx-pin--center" aria-hidden="true" />
                  <div className="cdx-wanted-title">WANTED</div>
                  <div className="cdx-wanted-sub">DEAD OR ALIVE · 荒原悬赏令</div>
                  <EnemyEmblem enemy={active.def} artStyle="dossier" size="lg" />
                  <div className="cdx-wanted-name">{active.def.name}</div>
                  <div className="cdx-wanted-role">
                    {active.def.title} · {ENEMY_TIER_LABEL[active.def.tier]}
                  </div>
                  <div className="cdx-wanted-reward">
                    REWARD {goldRange ?? '面议'}
                  </div>
                  <div className="cdx-wanted-drop">{active.reward}</div>
                  <div
                    key={`${active.id}-${kills}`}
                    className={`cdx-stamp ${kills > 0 ? 'is-killed' : 'is-active-bounty'}`}
                  >
                    <span>{kills > 0 ? '已击毙' : '通缉中'}</span>
                    <strong>{kills > 0 ? `×${kills}` : `HP ${active.def.maxHp}`}</strong>
                  </div>
                </div>
              )}

              {/* 方案 B：终端线框雷达扫描舱 */}
              {artStyle === 'terminal' && (
                <div className="cdx-term-scanner">
                  <EnemyEmblem enemy={active.def} artStyle="terminal" size="lg" />
                  <div className="cdx-term-scan-meta">
                    <div>TARGET: #{active.id.toUpperCase()}</div>
                    <div>CLASS: {ENEMY_TIER_LABEL[active.def.tier]}</div>
                    <div>HP {buildAsciiHpBar(active.def.maxHp)} {active.def.maxHp}</div>
                    <div>BOUNTY: {goldRange ?? 'N/A'} · KILLS: {kills}</div>
                  </div>
                </div>
              )}

              {/* 方案 C：旅途手札素描贴纸框 */}
              {artStyle === 'journal' && (
                <div className="cdx-journal-sketch-card">
                  <span className="cdx-tape-lg" aria-hidden="true" />
                  <EnemyEmblem enemy={active.def} artStyle="journal" size="lg" />
                  <div className="cdx-journal-caption">
                    <strong>{active.def.name}</strong>
                    <span>
                      {active.def.title} · 生命 {active.def.maxHp}
                      {kills > 0 ? ` · 已击破 ${kills} 次` : ''}
                    </span>
                  </div>
                </div>
              )}

              {/* 核心数据摘要 */}
              <div className="cdx-enemy-summary">
                <div className="cdx-eyebrow">
                  {artStyle === 'terminal'
                    ? `[THREAT_FILE // ${active.def.tier.toUpperCase()}]`
                    : `档案编号 #${active.id}`}
                </div>
                <h3 className="cdx-detail-title">
                  {active.def.name}
                  <small>{active.def.title}</small>
                </h3>

                <div className="cdx-kpi-grid">
                  <div className="cdx-kpi">
                    <span>最大生命</span>
                    <strong>{active.def.maxHp}</strong>
                  </div>
                  <div className="cdx-kpi">
                    <span>行动周期</span>
                    <strong>{active.cycleLength} 回合</strong>
                  </div>
                  <div className="cdx-kpi">
                    <span>单发峰值</span>
                    <strong className={active.maxHit >= 24 ? 'cdx-danger-text' : undefined}>
                      {active.maxHit}
                    </strong>
                  </div>
                  <div className="cdx-kpi">
                    <span>周期总伤</span>
                    <strong>{active.cycleDamage}</strong>
                  </div>
                </div>

                <div className="cdx-info-lines">
                  <div>
                    <MapPin size={13} />
                    <span>出没规律：{active.appearance}</span>
                  </div>
                  <div>
                    <Skull size={13} />
                    <span>
                      战利品：{active.reward}
                      {goldRange ? ` · 现金 ${goldRange}` : ''}
                    </span>
                  </div>
                  <div>
                    <Crosshair size={13} />
                    <span>
                      本机战绩：遭遇 {encountered} 次 · 击败 {kills} 次
                    </span>
                  </div>
                </div>

                {/* 作战手记（自动依据数值特征推导） */}
                <div className="cdx-marginalia">
                  <div className="cdx-marginalia__label">荒原作战批注</div>
                  <p>{buildFieldNote(active)}</p>
                </div>
              </div>
            </div>

            {/* 行动规律循环时间轴 */}
            <div className="cdx-block">
              <div className="cdx-section-label">
                行动循环时间轴（严格按序号循环执行）
              </div>
              <ol className="cdx-pattern-list">
                {active.def.pattern.map((intent, idx) => {
                  const total = (intent.damage ?? 0) * (intent.hits ?? 1);
                  const isHighThreat = total >= 24;
                  return (
                    <li
                      key={`${intent.label}-${idx}`}
                      className={`cdx-pattern-item ${isHighThreat ? 'is-danger' : ''}`}
                    >
                      <span className="cdx-pattern-step">
                        {String(idx + 1).padStart(2, '0')}
                      </span>
                      <span className="cdx-pattern-icon">
                        {intent.damage !== undefined ? (
                          <Swords size={15} />
                        ) : intent.block ? (
                          <Shield size={15} />
                        ) : (
                          <Flame size={15} />
                        )}
                      </span>
                      <div className="cdx-pattern-main">
                        <strong>{intent.label}</strong>
                        <span className="cdx-pattern-type">{INTENT_LABEL[intent.type]}</span>
                      </div>
                      <div className="cdx-pattern-effect">
                        <span>{formatIntentSummary(intent)}</span>
                        {isHighThreat && (
                          <span className="cdx-high-threat">
                            <AlertTriangle size={12} />
                            高危
                          </span>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ol>
            </div>

            {/* 所属遭遇组合 */}
            {active.encounters.length > 0 && (
              <div className="cdx-block">
                <div className="cdx-section-label">出没遭遇组合（点击同伴可跳转查看）</div>
                <div className="cdx-encounter-list">
                  {active.encounters.map((enc) => (
                    <div key={enc.id} className="cdx-encounter-row">
                      <div>
                        <strong>{enc.name}</strong>
                        <span className="cdx-encounter-gold">
                          赏金 ${enc.goldMin === enc.goldMax ? enc.goldMin : `${enc.goldMin}–${enc.goldMax}`}
                        </span>
                      </div>
                      <div className="cdx-ref-chips">
                        {enc.enemyIds.map((eid, idx) => {
                          const member = codex.enemyById[eid];
                          if (!member) return null;
                          const isSelf = eid === active.id;
                          return (
                            <button
                              key={`${eid}-${idx}`}
                              type="button"
                              className={`cdx-ref-chip ${isSelf ? 'is-current' : ''}`}
                              onClick={() => onSelect(eid)}
                            >
                              <span>{member.def.artEmoji}</span>
                              <span>{member.def.name}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* 自动推荐克制卡牌 */}
            {counters.length > 0 && (
              <div className="cdx-block">
                <div className="cdx-section-label">推荐应对卡牌（自动按敌人面板匹配）</div>
                <div className="cdx-ref-chips">
                  {counters.map((card) => (
                    <button
                      key={card.id}
                      type="button"
                      className="cdx-ref-chip"
                      onClick={() => onJump('cards', card.id)}
                    >
                      <strong>{card.def.name}</strong>
                      <span>({card.def.cost}费)</span>
                      <ArrowUpRight size={12} />
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </aside>
    </div>
  );
};
