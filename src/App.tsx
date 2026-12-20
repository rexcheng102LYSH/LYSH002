import React, { useCallback, useEffect, useState } from 'react';
import { Trophy, Skull, RotateCcw } from 'lucide-react';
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
import { audioEngine } from './services/audioEngine';
import { gitClient, type GitStatusResponse } from './services/gitClient';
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

export const App: React.FC = () => {
  const [run, setRun] = useState<RunState | null>(null);
  const [deckOpen, setDeckOpen] = useState(false);
  const [gitOpen, setGitOpen] = useState(false);
  const [muted, setMuted] = useState(false);
  const [gitStatus, setGitStatus] = useState<GitStatusResponse | null>(null);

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

  // 全局快捷键 F9 打开测试版内置 Git 版本控制台
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'F9' && gitClient.isEnabled()) {
        e.preventDefault();
        setGitOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const toggleMute = () => {
    const next = !muted;
    setMuted(next);
    audioEngine.muted = next;
  };

  const startNewRun = (seed?: number) => {
    setRun(createNewRun(seed));
  };

  return (
    <div className="wl-app-shell">
      {!run ? (
        <TitleScreen
          gitShortHash={gitStatus?.head?.shortHash ?? null}
          gitBranch={gitStatus?.branch ?? null}
          onStartRun={startNewRun}
          onOpenGit={() => setGitOpen(true)}
        />
      ) : (
        <>
          <TopBar
            run={run}
            gitShortHash={gitStatus?.head?.shortHash ?? null}
            gitDirty={Boolean(gitStatus?.isDirty)}
            muted={muted}
            onToggleMute={toggleMute}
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
              subtitle="手牌上限 10 张 · 每回合摸牌 5 张"
              cards={run.deck}
              onClose={() => setDeckOpen(false)}
            />
          )}
        </>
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
