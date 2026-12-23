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
} from 'lucide-react';
import type { CodexTab } from '../../codex/codexIndex';
import { auditCodex, useCodex } from '../../codex/codexStore';
import { useSettings } from '../../services/settings';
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

const CODEX_TABS: { id: CodexTab; label: string; hotkey: string }[] = [
  { id: 'cards', label: '卡牌档案', hotkey: '1' },
  { id: 'enemies', label: '通缉令', hotkey: '2' },
  { id: 'relics', label: '证物清单', hotkey: '3' },
  { id: 'events', label: '荒原公报', hotkey: '4' },
  { id: 'rules', label: '生存守则', hotkey: '5' },
];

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
        audioEngine.playStamp();
      } else if (e.key === '/') {
        e.preventDefault();
        searchRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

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
    audioEngine.playStamp();
  };

  const handleJump = (targetTab: CodexTab, id: string) => {
    setTab(targetTab);
    setSelectedByTab((prev) => ({ ...prev, [targetTab]: id }));
    setQuery('');
    setTransitionTick((t) => t + 1);
    audioEngine.playStamp();
  };

  return (
    <div className="wl-modal-backdrop cdx-backdrop" onClick={onClose}>
      <div
        className={['cdx-shell', settings.reduceMotion ? 'cdx-reduce-motion' : '']
          .filter(Boolean)
          .join(' ')}
        role="dialog"
        aria-modal="true"
        aria-label="废土图鉴百科全书"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="cdx-header">
          <div className="cdx-header__brand">
            <BookOpen size={20} className="cdx-brand-icon" />
            <div>
              <h2>废土图鉴 · 荒原赏金档案柜</h2>
              <p>
                全内容实时绑定引擎数据 · 收录 {audit.cardCount} 卡牌 / {audit.enemyCount} 敌人 /{' '}
                {audit.relicCount} 遗物 / {audit.eventCount} 事件
              </p>
            </div>
          </div>

          <div className="cdx-header__tools">
            <label className="cdx-search">
              <Search size={14} />
              <input
                ref={searchRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="搜索名称、效果、关键词 ( / )"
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

            {onOpenSettings && (
              <button
                type="button"
                className="cdx-head-btn"
                title="打开齿轮设置（声音、护眼与存档）"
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

        {/* 牛皮纸档案耳签导航栏 */}
        <nav className="cdx-tabs" aria-label="图鉴分类">
          {CODEX_TABS.map((t) => {
            const count = tabCount(t.id);
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                className={`cdx-tab ${active ? 'is-active' : ''}`}
                onClick={() => handleSelectTab(t.id)}
              >
                {renderTabIcon(t.id)}
                <span>{t.label}</span>
                {count !== null && <em className="cdx-tab__count">{count}</em>}
              </button>
            );
          })}
        </nav>

        {/* 百科正文舞台 */}
        <div key={`${tab}-${transitionTick}`} className="cdx-stage">
          {tab === 'cards' && (
            <CodexCardView
              codex={codex}
              progress={progress}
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
              query={query}
              selectedId={selectedByTab.events ?? null}
              onSelect={(id) => setSelectedByTab((p) => ({ ...p, events: id }))}
              onJump={handleJump}
            />
          )}

          {tab === 'rules' && (
            <CodexRulesView codex={codex} query={query} onJump={handleJump} />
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
