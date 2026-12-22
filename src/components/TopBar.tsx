import React from 'react';
import {
  Heart,
  Dog,
  DollarSign,
  Crosshair,
  Layers,
  GitBranch,
  VolumeX,
  Map as MapIcon,
  Save,
  Home,
  Settings,
} from 'lucide-react';
import { GAME_CONSTANTS } from '../data/constants';
import type { RunState } from '../engine/types';
import { gitClient } from '../services/gitClient';

interface TopBarProps {
  run: RunState;
  gitShortHash: string | null;
  gitDirty: boolean;
  soundEnabled: boolean;
  onOpenSettings: () => void;
  onInspectRelic?: (relicId: string) => void;
  onOpenDeck: () => void;
  onOpenGit: () => void;
  onBackToTitle: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  run,
  gitShortHash,
  gitDirty,
  soundEnabled,
  onOpenSettings,
  onInspectRelic,
  onOpenDeck,
  onOpenGit,
  onBackToTitle,
}) => {
  const dogStunned = run.combat ? run.combat.dogStunned : run.dogHp <= 0;
  const shownDogHp = run.combat ? run.combat.dogHp : run.dogHp;
  const shownPlayerHp = run.combat ? run.combat.playerHp : run.hp;
  const shownBullets = run.combat ? run.combat.bullets : run.bullets;
  const isEndScreen = run.screen === 'victory' || run.screen === 'defeat';
  const showGitBtn = gitClient.isEnabled();

  return (
    <header className="wl-topbar">
      <div className="wl-topbar__left">
        <div
          className="wl-brand-chip"
          title={isEndScreen ? '返回主菜单' : '保存并返回主菜单'}
          onClick={onBackToTitle}
        >
          <span className="wl-brand-chip__title">wasteland</span>
          <span className="wl-brand-chip__code">LYSH001</span>
        </div>

        <div className="wl-stat-pill wl-stat-pill--hp" title="女枪手生命值">
          <Heart size={15} />
          <span>
            {shownPlayerHp} / {run.maxHp}
          </span>
        </div>

        <div
          className={`wl-stat-pill ${dogStunned ? 'wl-stat-pill--stunned' : 'wl-stat-pill--dog'}`}
          title="阿拉斯加生命值（玩家格挡优先帮狗挡伤，击昏溢出免伤，战后恢复满血）"
        >
          <Dog size={15} />
          <span>{dogStunned ? '已击昏' : `${shownDogHp} / ${run.dogMaxHp}`}</span>
        </div>

        <div
          className="wl-stat-pill wl-stat-pill--gold"
          title="废土现金（可在小贩处购买子弹、卡牌与遗物）"
        >
          <DollarSign size={15} />
          <span>{run.gold}$</span>
        </div>

        <div
          className="wl-stat-pill wl-stat-pill--ammo"
          title="【子弹】跨战斗消耗型资源，小贩售价 12-18$"
        >
          <Crosshair size={15} />
          <span>子弹 ×{shownBullets}</span>
        </div>
      </div>

      <div className="wl-topbar__center">
        <div className="wl-floor-indicator">
          <MapIcon size={14} />
          <span>
            第一幕 · 第 {run.currentFloor} / {GAME_CONSTANTS.MAP_TOTAL_FLOORS} 层
          </span>
        </div>

        {run.relics.length > 0 && (
          <div className="wl-relic-strip">
            {run.relics.map((relic) => (
              <button
                key={relic.id}
                type="button"
                className="wl-relic-badge"
                title={`${relic.name}：${relic.description}（点击查看图鉴）`}
                onClick={() => onInspectRelic?.(relic.id)}
              >
                <span>{relic.icon}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="wl-topbar__right">
        <button type="button" className="wl-hud-btn" onClick={onOpenDeck}>
          <Layers size={15} />
          <span>牌库 ({run.deck.length})</span>
        </button>

        {showGitBtn && (
          <button
            type="button"
            className="wl-hud-btn wl-hud-btn--git"
            onClick={onOpenGit}
            title="测试版内置 Git 版本更新与安全回滚控制台（快捷键 F9）"
          >
            <GitBranch size={15} />
            <span>Git {gitShortHash ? `#${gitShortHash}` : '控制台'}</span>
            {gitDirty && <span className="wl-dirty-dot" title="工作区有未提交修改" />}
          </button>
        )}

        <button
          type="button"
          className="wl-hud-btn wl-hud-btn--return"
          onClick={onBackToTitle}
          title={
            isEndScreen
              ? '返回主菜单'
              : '已按房间边界自动存档；返回主菜单后可随时继续（战斗或房间内操作将在继续时回到该房间入口）'
          }
        >
          {isEndScreen ? <Home size={14} /> : <Save size={14} />}
          <span>{isEndScreen ? '返回主菜单' : '保存并返回主菜单'}</span>
        </button>

        <button
          type="button"
          className="wl-hud-btn wl-hud-btn--gear"
          onClick={onOpenSettings}
          title="系统设置：切换三套美术风格 / 开关声音 / 放弃本局"
        >
          <Settings size={15} className="wl-gear-spin" />
          <span>设置</span>
          {!soundEnabled && (
            <span className="wl-gear-mute-badge" title="当前已静音">
              <VolumeX size={11} />
            </span>
          )}
        </button>
      </div>
    </header>
  );
};
