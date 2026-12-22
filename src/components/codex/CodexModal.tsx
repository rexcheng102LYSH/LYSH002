import React, { useEffect, useRef, useState } from 'react';
import {
  X,
  Search,
  Layers,
  Skull,
  Sparkles,
  Compass,
  BookOpen,
  Settings,
  Radio,
  PawPrint,
} from 'lucide-react';
import type { CodexTab } from '../../codex/codexIndex';
import { auditCodex, useCodex } from '../../codex/codexStore';
import {
  ART_STYLE_OPTIONS,
  settingsStore,
  useSettings,
  type ArtStyle,
} from '../../services/settings';
import { useCodexProgress } from '../../services/codexProgress';
import { audioEngine } from '../../services/audioEngine';
import { CodexCardView } from './CodexCardView';
import { CodexEnemyView } from './CodexEnemyView';
import { CodexRelicView } from './CodexRelicView';
import { CodexEventView } from './CodexEventView';
import { CodexRulesView } from './CodexRulesView';

export interface CodexTarget {
  tab: CodexTab;
  id?: string;
}

interface CodexModalProps {
  initialTarget?: CodexTarget | null;
  onClose: () => void;
  onOpenSettings?: () => void;
}

const TAB_CONFIG: Record<
  ArtStyle,
  { id: CodexTab; label: string; hotkey: string; ribbonColor: string }[]
> = {
  dossier: [
    { id: 'cards', label: '卡牌档案', hotkey: '1', ribbonColor: '#9c3623' },
    { id: 'enemies', label: '通缉令', hotkey: '2', ribbonColor: '#a67a2e' },
    { id: 'relics', label: '证物清单', hotkey: '3', ribbonColor: '#3f6343' },
    { id: 'events', label: '荒原公报', hotkey: '4', ribbonColor: '#3a5273' },
    { id: 'rules', label: '生存守则', hotkey: '5', ribbonColor: '#6d4c33' },
  ],
  terminal: [
    { id: 'cards', label: '[F1] 卡牌库', hotkey: '1', ribbonColor: '#ffb347' },
    { id: 'enemies', label: '[F2] 威胁录', hotkey: '2', ribbonColor: '#ffb347' },
    { id: 'relics', label: '[F3] 遗物志', hotkey: '3', ribbonColor: '#ffb347' },
    { id: 'events', label: '[F4] 异常档', hotkey: '4', ribbonColor: '#ffb347' },
    { id: 'rules', label: '[F5] 系统规', hotkey: '5', ribbonColor: '#ffb347' },
  ],
  journal: [
    { id: 'cards', label: '牌术录', hotkey: '1', ribbonColor: '#8d3020' },
    { id: 'enemies', label: '荒原志', hotkey: '2', ribbonColor: '#98722c' },
    { id: 'relics', label: '拾遗录', hotkey: '3', ribbonColor: '#3f6243' },
    { id: 'events', label: '行路见闻', hotkey: '4', ribbonColor: '#38506e' },
    { id: 'rules', label: '枪手守则', hotkey: '5', ribbonColor: '#6e472d' },
  ],
};

function renderTabIcon(tab: CodexTab) {
  switch (tab) {
    case 'cards':
      return <Layers size={14} />;
    case 'enemies':
      return <Skull size={14} />;
    case 'relics':
      return <Sparkles size={14} />;
    case 'events':
      return <Compass size={14} />;
    case 'rules':
      return <BookOpen size={14} />;
  }
}

export const CodexModal: React.FC<CodexModalProps> = ({
  initialTarget,
  onClose,
  onOpenSettings,
}) => {
  const codex = useCodex();
  const progress = useCodexProgress();
  const settings = useSettings();
  const artStyle = settings.artStyle;

  const [tab, setTab] = useState<CodexTab>(initialTarget?.tab ?? 'cards');
  const [selectedByTab, setSelectedByTab] = useState<Partial<Record<CodexTab, string>>>(() =>
    initialTarget?.id ? { [initialTarget.tab]: initialTarget.id } : {},
  );
  const [query, setQuery] = useState('');
  const [transitionTick, setTransitionTick] = useState(0);
  const searchRef = useRef<HTMLInputElement>(null);

  // 如果外部传入新的快速定位目标（例如战斗中右键某卡牌或敌人），同步切过去
  useEffect(() => {
    if (!initialTarget) return;
    setTab(initialTarget.tab);
    if (initialTarget.id) {
      setSelectedByTab((prev) => ({ ...prev, [initialTarget.tab]: initialTarget.id }));
    }
    setQuery('');
  }, [initialTarget]);

  // 快捷键：Esc 关闭；非输入状态下 1–5 切页，/ 聚焦搜索
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
        return;
      }
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      const idx = ['1', '2', '3', '4', '5'].indexOf(e.key);
      if (idx !== -1) {
        const tabs: CodexTab[] = ['cards', 'enemies', 'relics', 'events', 'rules'];
        e.preventDefault();
        setTab(tabs[idx]);
        setTransitionTick((t) => t + 1);
        audioEngine.playStyleCue(artStyle);
      } else if (e.key === '/') {
        e.preventDefault();
        searchRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose, artStyle]);

  const audit = auditCodex(codex);

  const tabCount = (t: CodexTab): number | null => {
    if (t === 'cards') return audit.cardCount;
    if (t === 'enemies') return audit.enemyCount;
    if (t === 'relics') return audit.relicCount;
    if (t === 'events') return audit.eventCount;
    return null;
  };

  const handleSelectTab = (next: CodexTab) => {
    if (next === tab) return;
    setTab(next);
    setTransitionTick((t) => t + 1);
    audioEngine.playStyleCue(artStyle);
  };

  const handleJump = (targetTab: CodexTab, id: string) => {
    setTab(targetTab);
    setSelectedByTab((prev) => ({ ...prev, [targetTab]: id }));
    setQuery('');
    setTransitionTick((t) => t + 1);
    audioEngine.playStyleCue(artStyle);
  };

  const handleQuickStyle = (next: ArtStyle) => {
    if (next === artStyle) return;
    settingsStore.update({ artStyle: next });
    setTransitionTick((t) => t + 1);
    audioEngine.playStyleCue(next);
  };

  const tabs = TAB_CONFIG[artStyle];

  return (
    <div className="wl-modal-backdrop cdx-backdrop" onClick={onClose}>
      <div
        className={[
          'cdx-shell',
          `cdx-shell--${artStyle}`,
          settings.reduceMotion ? 'cdx-reduce-motion' : '',
        ].join(' ')}
        role="dialog"
        aria-modal="true"
        aria-label="废土图鉴百科全书"
        onClick={(e) => e.stopPropagation()}
      >
        {/* 方案 B 专属 CRT 边框状态灯；方案 C 专属皮革装饰角 */}
        {artStyle === 'terminal' && (
          <div className="cdx-term-bezel-top">
            <div className="cdx-term-bezel-id">
              <span className="cdx-term-led" />
              <span>WASTE-OS v0.1 // 废土图鉴实时数据库 // 终端 #LYSH-001</span>
            </div>
            <div className="cdx-term-signal">
              <span>SYNC: LIVE</span>
              <span>ENTRIES: {audit.totalEntries}</span>
              <span>SIG ▮▮▮▯</span>
            </div>
          </div>
        )}

        {/* 统一功能顶栏（样式由三套主题完全重塑） */}
        <header className="cdx-header">
          <div className="cdx-header__brand">
            <BookOpen size={20} className="cdx-brand-icon" />
            <div>
              <h2>
                {artStyle === 'dossier' && '废土图鉴 · 荒原赏金档案柜'}
                {artStyle === 'terminal' && '废土图鉴 // WASTE-OS 数据库'}
                {artStyle === 'journal' && '废土图鉴 · 荒原枪手旅途手札'}
              </h2>
              <p>
                全内容实时绑定引擎数据 · 收录 {audit.cardCount} 卡牌 / {audit.enemyCount} 敌人 /{' '}
                {audit.relicCount} 遗物 / {audit.eventCount} 事件
              </p>
            </div>
          </div>

          <div className="cdx-header__tools">
            {/* 搜索框 */}
            <label className="cdx-search">
              {artStyle === 'terminal' ? (
                <span className="cdx-term-prompt">&gt;</span>
              ) : (
                <Search size={14} />
              )}
              <input
                ref={searchRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={
                  artStyle === 'terminal'
                    ? 'QUERY 关键词 / 名称 / ID ...'
                    : '搜索名称、效果、关键词 ( / )'
                }
              />
              {query && (
                <button
                  type="button"
                  className="cdx-search-clear"
                  onClick={() => setQuery('')}
                  aria-label="清空搜索"
                >
                  ×
                </button>
              )}
            </label>

            {/* 三套方案快捷切肤条（同步齿轮设置） */}
            <div className="cdx-style-pill-group" role="group" aria-label="快捷切换美术方案">
              {ART_STYLE_OPTIONS.map((opt, idx) => {
                const code = idx === 0 ? 'A 档案' : idx === 1 ? 'B 终端' : 'C 手札';
                return (
                  <button
                    key={opt.id}
                    type="button"
                    className={`cdx-style-pill ${artStyle === opt.id ? 'is-active' : ''}`}
                    title={`切换至：${opt.name}`}
                    onClick={() => handleQuickStyle(opt.id)}
                  >
                    {code}
                  </button>
                );
              })}
            </div>

            {onOpenSettings && (
              <button
                type="button"
                className="cdx-head-btn"
                title="打开齿轮设置（样式与声音）"
                onClick={onOpenSettings}
              >
                <Settings size={16} />
              </button>
            )}

            <button
              type="button"
              className="cdx-head-btn cdx-head-btn--close"
              onClick={onClose}
              aria-label="关闭废土图鉴"
            >
              <X size={18} />
            </button>
          </div>
        </header>

        {/* 板块导航栏（方案 A 牛皮纸档案耳签 / 方案 B 终端命令栏 / 方案 C 彩色布书签） */}
        <nav className={`cdx-tabs cdx-tabs--${artStyle}`} aria-label="图鉴分类">
          {tabs.map((t) => {
            const count = tabCount(t.id);
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                className={`cdx-tab ${active ? 'is-active' : ''}`}
                style={
                  artStyle === 'journal'
                    ? { ['--ribbon-color' as string]: t.ribbonColor }
                    : undefined
                }
                onClick={() => handleSelectTab(t.id)}
              >
                {renderTabIcon(t.id)}
                <span>{t.label}</span>
                {count !== null && <em className="cdx-tab__count">{count}</em>}
              </button>
            );
          })}
        </nav>

        {/* 百科正文舞台（方案 C 具备中心书脊阴影、爪印与卷曲页角） */}
        <div
          key={`${artStyle}-${tab}-${transitionTick}`}
          className={`cdx-stage cdx-stage--${artStyle}`}
        >
          {artStyle === 'journal' && (
            <>
              <div className="cdx-journal-spine" aria-hidden="true" />
              <div className="cdx-journal-paw" aria-hidden="true">
                <PawPrint size={34} />
              </div>
              <div className="cdx-journal-curl" aria-hidden="true" />
            </>
          )}

          {tab === 'cards' && (
            <CodexCardView
              codex={codex}
              progress={progress}
              artStyle={artStyle}
              query={query}
              selectedId={selectedByTab.cards ?? null}
              onSelect={(id) => setSelectedByTab((p) => ({ ...p, cards: id }))}
              onJump={handleJump}
            />
          )}

          {tab === 'enemies' && (
            <CodexEnemyView
              codex={codex}
              progress={progress}
              artStyle={artStyle}
              query={query}
              selectedId={selectedByTab.enemies ?? null}
              onSelect={(id) => setSelectedByTab((p) => ({ ...p, enemies: id }))}
              onJump={handleJump}
            />
          )}

          {tab === 'relics' && (
            <CodexRelicView
              codex={codex}
              progress={progress}
              artStyle={artStyle}
              query={query}
              selectedId={selectedByTab.relics ?? null}
              onSelect={(id) => setSelectedByTab((p) => ({ ...p, relics: id }))}
              onJump={handleJump}
            />
          )}

          {tab === 'events' && (
            <CodexEventView
              codex={codex}
              progress={progress}
              artStyle={artStyle}
              query={query}
              selectedId={selectedByTab.events ?? null}
              onSelect={(id) => setSelectedByTab((p) => ({ ...p, events: id }))}
              onJump={handleJump}
            />
          )}

          {tab === 'rules' && (
            <CodexRulesView
              codex={codex}
              artStyle={artStyle}
              query={query}
              onJump={handleJump}
            />
          )}
        </div>

        {/* 底部实时绑定状态条 */}
        <footer className="cdx-footer">
          <div className="cdx-sync-badge">
            <Radio size={13} />
            <span>
              实时热绑定 · 自动加载 <code>src/data/*</code>（{audit.totalEntries} 条目 ·{' '}
              {audit.cardsWithArt}/{audit.cardCount} 卡画就位）
            </span>
          </div>
          <div className="cdx-footer-hints">
            <span>快捷键：1–5 切板块 · / 搜索 · Esc 关闭</span>
          </div>
        </footer>
      </div>
    </div>
  );
};
