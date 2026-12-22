import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Trophy, Skull, RotateCcw, Settings, BookOpen, VolumeX } from 'lucide-react';
import {
  buyShopBullets,
  buyShopCard,
  buyShopRelic,
  chooseEventOption,
  claimRewardGold,
  claimRewardRelic,
  createNewRun,
  endCombatTurn,
  enterMapNode,
  leaveCampfireToMap,
  leaveEventToMap,
  leaveRewardToMap,
  leaveShopToMap,
  pickRewardCard,
  playCombatCard,
  removeCardAtShop,
  restAtCampfire,
  upgradeCardAtCampfire,
} from './engine/runEngine';
import type { RunState } from './engine/types';
import { auditCodex, useCodex } from './codex/codexStore';
import { audioEngine } from './services/audioEngine';
import { codexProgressStore } from './services/codexProgress';
import { gitClient, type GitStatusResponse } from './services/gitClient';
import { ART_STYLE_OPTIONS, useSettings } from './services/settings';
import { TopBar } from './components/TopBar';
import { TitleScreen } from './components/TitleScreen';
import { MapView } from './components/MapView';
import { CombatView } from './components/CombatView';
import { RewardView } from './components/RewardView';
import { ShopView } from './components/ShopView';
import { CampfireView } from './components/CampfireView';
import { EventView } from './components/EventView';
import { DeckModal } from './components/DeckModal';
import { GitConsoleModal } from './components/GitConsoleModal';
import { SettingsModal } from './components/SettingsModal';
import { CodexModal, type CodexTarget } from './components/codex/CodexModal';

export const App: React.FC = () => {
  const [run, setRun] = useState<RunState | null>(null);
  const [deckOpen, setDeckOpen] = useState(false);
  const [gitOpen, setGitOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [codexOpen, setCodexOpen] = useState(false);
  const [codexTarget, setCodexTarget] = useState<CodexTarget | null>(null);
  const [gitStatus, setGitStatus] = useState<GitStatusResponse | null>(null);

  const settings = useSettings();
  const codex = useCodex();
  const audit = auditCodex(codex);

  // 将本地声音开关实时同步到音频合成引擎
  useEffect(() => {
    audioEngine.muted = !settings.soundEnabled;
  }, [settings.soundEnabled]);

  const loadGitStatus = useCallback(async () => {
    if (!gitClient.isEnabled()) return;
    try {
      const st = await gitClient.getStatus();
      setGitStatus(st);
    } catch {
      // 非开发/桌面测试模式下静默忽略
    }
  }, []);

  useEffect(() => {
    void loadGitStatus();
  }, [loadGitStatus]);

  // 追踪牌库、遗物、遭遇敌人、击杀与事件，丰富图鉴历程徽记（零侵入引擎）
  const lastNodeRef = useRef<string | null>(null);
  const lastCombatRef = useRef<RunState['combat']>(null);

  useEffect(() => {
    if (!run) {
      lastNodeRef.current = null;
      lastCombatRef.current = null;
      return;
    }

    codexProgressStore.recordCards(run.deck.map((c) => c.id));
    if (run.relics.length > 0) {
      codexProgressStore.recordRelics(run.relics.map((r) => r.id));
    }

    if (run.currentNodeId && run.currentNodeId !== lastNodeRef.current) {
      lastNodeRef.current = run.currentNodeId;
      if (run.combat) {
        codexProgressStore.recordEnemyEncounter(run.combat.enemies.map((e) => e.templateId));
      }
      if (run.activeEvent) {
        codexProgressStore.recordEvent(run.activeEvent.id);
      }
    }

    const prevCombat = lastCombatRef.current;
    if (prevCombat) {
      if (run.combat) {
        const newlyKilled = run.combat.enemies
          .filter((e) => {
            if (e.hp > 0) return false;
            const prev = prevCombat.enemies.find((p) => p.uid === e.uid);
            return prev ? prev.hp > 0 : false;
          })
          .map((e) => e.templateId);
        if (newlyKilled.length > 0) {
          codexProgressStore.recordEnemyKills(newlyKilled);
        }
      } else if (run.screen === 'reward' || run.screen === 'victory') {
        const survivorsBeforeFinish = prevCombat.enemies
          .filter((e) => e.hp > 0)
          .map((e) => e.templateId);
        if (survivorsBeforeFinish.length > 0) {
          codexProgressStore.recordEnemyKills(survivorsBeforeFinish);
        }
      }
    }
    lastCombatRef.current = run.combat;
  }, [run]);

  const openCodexAt = useCallback(
    (target?: CodexTarget) => {
      setCodexTarget(target ?? null);
      setCodexOpen(true);
      audioEngine.playStyleCue(settings.artStyle);
    },
    [settings.artStyle],
  );

  const openSettings = useCallback(() => {
    setSettingsOpen(true);
    audioEngine.playGearClick();
  }, []);

  // 全局快捷键：F9 打开内置 Git 控制台；B 打开/关闭废土图鉴
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'F9' && gitClient.isEnabled()) {
        e.preventDefault();
        setGitOpen((prev) => !prev);
        return;
      }
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      if ((e.key === 'b' || e.key === 'B') && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        setCodexOpen((prev) => {
          const next = !prev;
          if (next) audioEngine.playStyleCue(settings.artStyle);
          return next;
        });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [settings.artStyle]);

  const startNewRun = (seed?: number) => {
    setRun(createNewRun(seed));
  };

  const handleContinueRun = () => {
    // 存档系统将在下一阶段接入，此处预留统一回调接口
  };

  const handleQuitGame = () => {
    if (window.electronApp) {
      void window.electronApp.quit();
      return;
    }
    window.close();
  };

  const activeStyleMeta =
    ART_STYLE_OPTIONS.find((o) => o.id === settings.artStyle) ?? ART_STYLE_OPTIONS[0];

  return (
    <div
      className="wl-app-shell"
      data-art-style={settings.artStyle}
      data-reduce-motion={String(settings.reduceMotion)}
    >
      {!run ? (
        <>
          {/* 主界面右上角统一齿轮设置入口 */}
          <button
            type="button"
            className="wl-corner-gear-btn"
            onClick={openSettings}
            title="系统设置：切换三套美术风格 / 开关游戏声音"
          >
            <Settings size={17} className="wl-gear-spin" />
            <span>设置 · {activeStyleMeta.name.slice(0, 4)}</span>
            {!settings.soundEnabled && (
              <span className="wl-gear-mute-badge" title="当前已静音">
                <VolumeX size={11} />
              </span>
            )}
          </button>

          <TitleScreen
            codexEntryCount={audit.totalEntries}
            hasSavedRun={false}
            onStartRun={startNewRun}
            onContinueRun={handleContinueRun}
            onOpenCodex={() => openCodexAt()}
            onQuitGame={handleQuitGame}
          />
        </>
      ) : (
        <>
          <TopBar
            run={run}
            gitShortHash={gitStatus?.head?.shortHash ?? null}
            gitDirty={Boolean(gitStatus?.isDirty)}
            soundEnabled={settings.soundEnabled}
            onOpenSettings={openSettings}
            onInspectRelic={(relicId) => openCodexAt({ tab: 'relics', id: relicId })}
            onOpenDeck={() => setDeckOpen(true)}
            onOpenGit={() => setGitOpen(true)}
            onBackToTitle={() => setRun(null)}
          />

          <main className="wl-main-viewport">
            {run.screen === 'map' && (
              <MapView
                run={run}
                onSelectNode={(nodeId) => setRun((prev) => (prev ? enterMapNode(prev, nodeId) : prev))}
              />
            )}

            {run.screen === 'combat' && run.combat && (
              <CombatView
                combat={run.combat}
                onPlayCard={(cardUid, enemyUid) =>
                  setRun((prev) => (prev ? playCombatCard(prev, cardUid, enemyUid) : prev))
                }
                onEndTurn={() => setRun((prev) => (prev ? endCombatTurn(prev) : prev))}
                onInspectCard={(cardId) => openCodexAt({ tab: 'cards', id: cardId })}
                onInspectEnemy={(templateId) => openCodexAt({ tab: 'enemies', id: templateId })}
              />
            )}

            {run.screen === 'reward' && run.reward && (
              <RewardView
                reward={run.reward}
                dogMaxHp={run.dogMaxHp}
                onClaimGold={() => setRun((prev) => (prev ? claimRewardGold(prev) : prev))}
                onClaimRelic={() => setRun((prev) => (prev ? claimRewardRelic(prev) : prev))}
                onPickCard={(offerId, cardId) =>
                  setRun((prev) => (prev ? pickRewardCard(prev, offerId, cardId) : prev))
                }
                onInspectCard={(cardId) => openCodexAt({ tab: 'cards', id: cardId })}
                onInspectRelic={(relicId) => openCodexAt({ tab: 'relics', id: relicId })}
                onContinue={() => setRun((prev) => (prev ? leaveRewardToMap(prev) : prev))}
              />
            )}

            {run.screen === 'shop' && (
              <ShopView
                run={run}
                onBuyBullets={(qty) =>
                  setRun((prev) => (prev ? buyShopBullets(prev, qty) : prev))
                }
                onBuyCard={(id) => setRun((prev) => (prev ? buyShopCard(prev, id) : prev))}
                onBuyRelic={(id) => setRun((prev) => (prev ? buyShopRelic(prev, id) : prev))}
                onRemoveCard={(uid) =>
                  setRun((prev) => (prev ? removeCardAtShop(prev, uid) : prev))
                }
                onInspectCard={(cardId) => openCodexAt({ tab: 'cards', id: cardId })}
                onInspectRelic={(relicId) => openCodexAt({ tab: 'relics', id: relicId })}
                onLeave={() => setRun((prev) => (prev ? leaveShopToMap(prev) : prev))}
              />
            )}

            {run.screen === 'campfire' && (
              <CampfireView
                run={run}
                onRest={() => setRun((prev) => (prev ? restAtCampfire(prev) : prev))}
                onUpgradeCard={(uid) =>
                  setRun((prev) => (prev ? upgradeCardAtCampfire(prev, uid) : prev))
                }
                onLeave={() => setRun((prev) => (prev ? leaveCampfireToMap(prev) : prev))}
              />
            )}

            {run.screen === 'event' && (
              <EventView
                run={run}
                onChoose={(choiceId) =>
                  setRun((prev) => (prev ? chooseEventOption(prev, choiceId) : prev))
                }
                onLeave={() => setRun((prev) => (prev ? leaveEventToMap(prev) : prev))}
              />
            )}

            {(run.screen === 'victory' || run.screen === 'defeat') && (
              <div className="wl-scene-center">
                <div className="wl-endgame-panel">
                  {run.screen === 'victory' ? (
                    <Trophy size={52} className="text-gold" />
                  ) : (
                    <Skull size={52} className="text-hp" />
                  )}
                  <h1>
                    {run.screen === 'victory'
                      ? '征服废土 · 第一幕通关！'
                      : '陨落荒原 · 旅程终结'}
                  </h1>
                  <p className="wl-scene-sub">
                    抵达层数：第 {run.currentFloor} / 20 层 · 种子 #{run.seed}
                  </p>
                  <div className="wl-end-stats">
                    <div>
                      <span>胜利战斗</span>
                      <strong>{run.stats.combatsWon}</strong>
                    </div>
                    <div>
                      <span>击败精英</span>
                      <strong>{run.stats.elitesDefeated}</strong>
                    </div>
                    <div>
                      <span>射出子弹</span>
                      <strong>{run.stats.bulletsFired} 发</strong>
                    </div>
                    <div>
                      <span>狗击昏挡下溢出</span>
                      <strong>{run.stats.overflowDamageNegated} 点</strong>
                    </div>
                  </div>
                  <div className="wl-title-actions">
                    <button
                      type="button"
                      className="wl-btn-primary"
                      onClick={() => startNewRun()}
                    >
                      <RotateCcw size={17} />
                      <span>再来一局</span>
                    </button>
                    <button
                      type="button"
                      className="wl-btn-secondary"
                      onClick={() => setRun(null)}
                    >
                      返回主菜单
                    </button>
                  </div>
                </div>
              </div>
            )}
          </main>

          {deckOpen && (
            <DeckModal
              title={`当前牌库（共 ${run.deck.length} 张）`}
              subtitle="手牌上限 10 张 · 每回合摸牌 5 张 · 右键任意卡牌可查看废土图鉴"
              cards={run.deck}
              onInspectCard={(cardId) => {
                setDeckOpen(false);
                openCodexAt({ tab: 'cards', id: cardId });
              }}
              onClose={() => setDeckOpen(false)}
            />
          )}
        </>
      )}

      {/* 右下角全局常驻【废土图鉴】悬浮入口（战斗底栏右侧已做避让，零遮挡） */}
      <button
        type="button"
        className="wl-codex-fab"
        onClick={() => openCodexAt()}
        title="打开【废土图鉴】查看全游戏卡牌、敌人、遗物、事件与规则（快捷键 B）"
      >
        <span className="wl-codex-fab__icon">
          <BookOpen size={17} />
        </span>
        <span className="wl-codex-fab__text">
          <strong>废土图鉴</strong>
          <span>实时加载 {audit.totalEntries} 条目</span>
        </span>
        <span className="wl-codex-fab__kbd">B</span>
      </button>

      {codexOpen && (
        <CodexModal
          initialTarget={codexTarget}
          onClose={() => setCodexOpen(false)}
          onOpenSettings={() => {
            setSettingsOpen(true);
            audioEngine.playGearClick();
          }}
        />
      )}

      {settingsOpen && (
        <SettingsModal
          onClose={() => setSettingsOpen(false)}
          onOpenCodex={() => openCodexAt()}
          gitStatus={gitStatus}
          onOpenGit={() => setGitOpen(true)}
        />
      )}

      {gitOpen && (
        <GitConsoleModal
          onClose={() => setGitOpen(false)}
          onStatusSynced={(st) => setGitStatus(st)}
        />
      )}
    </div>
  );
};

export default App;
