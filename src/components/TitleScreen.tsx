import React, { useState } from 'react';
import {
  Play,
  RotateCw,
  BookOpen,
  LogOut,
  Crosshair,
  Dog,
  Map as MapIcon,
  Shield,
  SlidersHorizontal,
  AlertTriangle,
  Info,
} from 'lucide-react';
import { getArtUrl } from '../data/artManifest';
import { GAME_CONSTANTS } from '../data/constants';
import type { SaveSummary } from '../engine/saveCodec';

export interface TitleSaveNotice {
  kind: 'info' | 'warning';
  text: string;
}

interface TitleScreenProps {
  codexEntryCount: number;
  savedSummary: SaveSummary | null;
  saveNotice?: TitleSaveNotice | null;
  onStartRun: (seed?: number) => void;
  onContinueRun: () => void;
  onOpenCodex: () => void;
  onQuitGame: () => void;
}

function formatSavedTime(timestamp: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (diffSec < 60) return '刚刚';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)} 分钟前`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)} 小时前`;
  const d = new Date(timestamp);
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const mi = String(d.getMinutes()).padStart(2, '0');
  return `${mm}-${dd} ${hh}:${mi}`;
}

export const TitleScreen: React.FC<TitleScreenProps> = ({
  codexEntryCount,
  savedSummary,
  saveNotice,
  onStartRun,
  onContinueRun,
  onOpenCodex,
  onQuitGame,
}) => {
  const [seedInput, setSeedInput] = useState('');
  const [showSeedBox, setShowSeedBox] = useState(false);
  const [quitNotice, setQuitNotice] = useState(false);
  const heroArt = getArtUrl('hero_gunslinger');
  const dogArt = getArtUrl('companion_alaskan');
  const hasSavedRun = Boolean(savedSummary);

  const handleStart = () => {
    const parsed = parseInt(seedInput.trim(), 10);
    onStartRun(Number.isFinite(parsed) ? parsed : undefined);
  };

  const handleQuit = () => {
    if (!window.electronApp) {
      setQuitNotice(true);
    }
    onQuitGame();
  };

  return (
    <div className="wl-title-screen">
      <div className="wl-title-hero-grid">
        <div className="wl-title-left">
          <div className="wl-title-eyebrow">PROJECT LYSH001 · FIRST ACT ALPHA</div>
          <h1 className="wl-title-logo">
            wasteland
            <span>PROJECT LYSH001</span>
          </h1>
          <p className="wl-title-tagline">
            末世废土 · 一人一狗 · 弹药经济学回合制牌组构筑 Roguelike
          </p>

          {/* 主菜单四大核心入口：开始新游戏 / 继续游戏 / 百科全书 / 退出游戏 */}
          <nav className="wl-title-menu" aria-label="主菜单">
            <button
              type="button"
              className="wl-menu-btn wl-menu-btn--primary"
              onClick={handleStart}
            >
              <span className="wl-menu-btn__icon">
                <Play size={19} />
              </span>
              <span className="wl-menu-btn__text">
                <strong>开始新游戏</strong>
                <small>
                  {hasSavedRun
                    ? '踏入全新废土荒原（开始前将提示确认覆盖旧档）'
                    : '踏入第一幕废土荒原'}
                </small>
              </span>
            </button>

            <button
              type="button"
              className={`wl-menu-btn ${hasSavedRun ? 'wl-menu-btn--continue' : 'wl-menu-btn--secondary'}`}
              disabled={!hasSavedRun}
              onClick={onContinueRun}
              title={
                savedSummary
                  ? `载入存档：${savedSummary.sceneLabel}（种子 #${savedSummary.seed}，牌库 ${savedSummary.deckCount} 张，遗物 ${savedSummary.relicCount} 件）`
                  : '暂无进行中的本地存档'
              }
            >
              <span className="wl-menu-btn__icon">
                <RotateCw size={18} />
              </span>
              <span className="wl-menu-btn__text">
                <strong>继续游戏</strong>
                {savedSummary ? (
                  <>
                    <small className="wl-continue-summary">
                      {savedSummary.sceneLabel} · 种子 #{savedSummary.seed}
                    </small>
                    <span className="wl-continue-stats">
                      <span>
                        ♥ {savedSummary.hp}/{savedSummary.maxHp}
                      </span>
                      <span>
                        🐕 {savedSummary.dogHp}/{savedSummary.dogMaxHp}
                      </span>
                      <span>{savedSummary.gold}$</span>
                      <span>弹×{savedSummary.bullets}</span>
                      <span>牌 {savedSummary.deckCount}</span>
                    </span>
                  </>
                ) : (
                  <small>暂无进行中的旅程</small>
                )}
              </span>
              {savedSummary ? (
                <span className="wl-menu-btn__tag wl-menu-btn__tag--active">
                  {savedSummary.floor}/{GAME_CONSTANTS.MAP_TOTAL_FLOORS}层 ·{' '}
                  {formatSavedTime(savedSummary.savedAt)}
                </span>
              ) : (
                <span className="wl-menu-btn__tag">空槽位</span>
              )}
            </button>

            <button
              type="button"
              className="wl-menu-btn wl-menu-btn--secondary"
              onClick={onOpenCodex}
            >
              <span className="wl-menu-btn__icon">
                <BookOpen size={18} />
              </span>
              <span className="wl-menu-btn__text">
                <strong>百科全书</strong>
                <small>废土图鉴 · 卡牌 / 敌人 / 遗物 / 事件 / 规则</small>
              </span>
              <span className="wl-menu-btn__tag">{codexEntryCount} 条目</span>
            </button>

            <button
              type="button"
              className="wl-menu-btn wl-menu-btn--quit"
              onClick={handleQuit}
            >
              <span className="wl-menu-btn__icon">
                <LogOut size={17} />
              </span>
              <span className="wl-menu-btn__text">
                <strong>退出游戏</strong>
                <small>返回桌面</small>
              </span>
            </button>
          </nav>

          {saveNotice && (
            <div
              className={`wl-save-notice wl-save-notice--${saveNotice.kind}`}
              role={saveNotice.kind === 'warning' ? 'alert' : 'status'}
            >
              {saveNotice.kind === 'warning' ? <AlertTriangle size={15} /> : <Info size={15} />}
              <span>{saveNotice.text}</span>
            </div>
          )}

          {quitNotice && (
            <div className="wl-quit-notice">
              浏览器预览模式无法由脚本直接关闭标签页，请手动关闭标签页；桌面端 <code>wasteland.exe</code> 点击即可直接退出。
            </div>
          )}

          {/* 可选自定义地图种子（默认折叠保持主菜单整洁） */}
          <div className="wl-seed-collapse">
            <button
              type="button"
              className="wl-seed-toggle"
              onClick={() => setShowSeedBox((v) => !v)}
            >
              <SlidersHorizontal size={13} />
              <span>{showSeedBox ? '收起自定义种子' : '指定地图种子（可选）'}</span>
            </button>

            {showSeedBox && (
              <div className="wl-seed-row wl-seed-row--compact">
                <label htmlFor="wl-seed-input">种子编号：</label>
                <input
                  id="wl-seed-input"
                  type="text"
                  placeholder="留空随机生成，例如 202601"
                  value={seedInput}
                  onChange={(e) => setSeedInput(e.target.value)}
                />
              </div>
            )}
          </div>

          <div className="wl-feature-pills">
            <div className="wl-feature-pill">
              <Crosshair size={15} />
              <span>6发【子弹】跨战珍稀消耗 · 小贩 12–18$ 补给</span>
            </div>
            <div className="wl-feature-pill">
              <Dog size={15} />
              <span>阿拉斯加 30HP 前排承伤 · 击昏溢出全免伤</span>
            </div>
            <div className="wl-feature-pill">
              <Shield size={15} />
              <span>护盾代挡机制 · 战后狗恢复满血</span>
            </div>
            <div className="wl-feature-pill">
              <MapIcon size={15} />
              <span>20层 / 60路径点大地图 · 弱怪/强怪独立图标</span>
            </div>
          </div>
        </div>

        <div className="wl-title-art-showcase">
          <div className="wl-poster-frame wl-poster-frame--main">
            {heroArt && <img src={heroArt} alt="荒原女枪手" draggable={false} />}
            <div className="wl-poster-caption">
              <strong>荒原女枪手</strong>
              <span>100 HP · 100$ · 6 发柯尔特子弹</span>
            </div>
          </div>
          <div className="wl-poster-frame wl-poster-frame--dog">
            {dogArt && <img src={dogArt} alt="凶恶阿拉斯加" draggable={false} />}
            <div className="wl-poster-caption">
              <strong>凶恶阿拉斯加</strong>
              <span>30 HP · 护主免溢出</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
