import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Trophy,
  Skull,
  RotateCcw,
  Settings,
  BookOpen,
  VolumeX,
  Save,
  AlertTriangle,
  X,
} from 'lucide-react';
import { playCard } from './engine/combatEngine';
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
import {
  buildSceneLabel,
  createRunRecord,
  decideSaveTransition,
  hydrateRun,
  migrateSave,
  serializeRun,
  type RunOutcome,
  type SaveSummary,
  type SaveType,
} from './engine/saveCodec';
import type { CombatState, RunState } from './engine/types';
import { VICTORY_HOLD_MS_FAST, VICTORY_HOLD_MS_NORMAL } from './stage3d/stageEventBridge';
import { auditCodex, useCodex } from './codex/codexStore';
import { audioEngine } from './services/audioEngine';
import { codexProgressStore } from './services/codexProgress';
import { gitClient, type GitStatusResponse } from './services/gitClient';
import { saveClient, type SaveStorageInfo } from './services/saveClient';
import { useSettings } from './services/settings';
import { TopBar } from './components/TopBar';
import { TitleScreen, type TitleSaveNotice } from './components/TitleScreen';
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

interface AutosaveToastState {
  id: number;
  title: string;
  detail: string;
  kind: 'saved' | 'warning';
}

export const App: React.FC = () => {
  const [run, setRun] = useState<RunState | null>(null);
  const runRef = useRef<RunState | null>(null);

  const [deckOpen, setDeckOpen] = useState(false);
  const [gitOpen, setGitOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [codexOpen, setCodexOpen] = useState(false);
  const [codexTarget, setCodexTarget] = useState<CodexTarget | null>(null);
  const [gitStatus, setGitStatus] = useState<GitStatusResponse | null>(null);

  // 本地自动存档与战绩状态
  const [savedSummary, setSavedSummary] = useState<SaveSummary | null>(null);
  const [saveNotice, setSaveNotice] = useState<TitleSaveNotice | null>(null);
  const [storageInfo, setStorageInfo] = useState<SaveStorageInfo | null>(null);
  const [historyCount, setHistoryCount] = useState(0);
  const [overwriteConfirm, setOverwriteConfirm] = useState<{ seed?: number } | null>(null);
  const [autosaveToast, setAutosaveToast] = useState<AutosaveToastState | null>(null);
  // 战斗最后一击立牌拍倒短留帧（240ms / 快速模式 120ms，任意点击或按键瞬跳，绝不延迟存档）
  const [victoryHoldCombat, setVictoryHoldCombat] = useState<CombatState | null>(null);

  const saveQueueRef = useRef<Promise<void>>(Promise.resolve());
  const toastTimerRef = useRef<number | null>(null);
  const victoryHoldTimerRef = useRef<number | null>(null);
  const toastIdRef = useRef(0);
  const storageInfoRef = useRef<SaveStorageInfo | null>(null);

  const settings = useSettings();
  const codex = useCodex();
  const audit = auditCodex(codex);

  // 将本地声音开关实时同步到音频合成引擎
  useEffect(() => {
    audioEngine.muted = !settings.soundEnabled;
  }, [settings.soundEnabled]);

  const clearVictoryHold = useCallback(() => {
    if (victoryHoldTimerRef.current !== null) {
      window.clearTimeout(victoryHoldTimerRef.current);
      victoryHoldTimerRef.current = null;
    }
    setVictoryHoldCombat(null);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
      if (victoryHoldTimerRef.current !== null) {
        window.clearTimeout(victoryHoldTimerRef.current);
      }
    };
  }, []);

  // 胜利拍倒短留帧期间，任意点击或按键立即切入战利品页
  useEffect(() => {
    if (!victoryHoldCombat) return;
    const skip = () => clearVictoryHold();
    window.addEventListener('pointerdown', skip, { capture: true });
    window.addEventListener('keydown', skip, { capture: true });
    return () => {
      window.removeEventListener('pointerdown', skip, { capture: true });
      window.removeEventListener('keydown', skip, { capture: true });
    };
  }, [victoryHoldCombat, clearVictoryHold]);

  const showAutosaveToast = useCallback(
    (title: string, detail: string, kind: 'saved' | 'warning' = 'saved') => {
      const id = ++toastIdRef.current;
      setAutosaveToast({ id, title, detail, kind });
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
      toastTimerRef.current = window.setTimeout(() => {
        setAutosaveToast((cur) => (cur && cur.id === id ? null : cur));
      }, 2400);
    },
    [],
  );

  const enqueueSaveTask = useCallback((task: () => Promise<void>) => {
    const next = saveQueueRef.current.then(task, task);
    saveQueueRef.current = next;
    return next;
  }, []);

  const refreshSaveSlot = useCallback(async () => {
    try {
      const [loadRes, info, history] = await Promise.all([
        saveClient.loadCurrentRun(),
        saveClient.getStorageInfo(),
        saveClient.loadRunHistory(500),
      ]);

      storageInfoRef.current = info;
      setStorageInfo(info);
      setHistoryCount(history.length);

      if (!loadRes.exists) {
        setSavedSummary(null);
        setSaveNotice(null);
        return;
      }

      if (loadRes.corrupted || !loadRes.ok || !loadRes.save) {
        setSavedSummary(null);
        setSaveNotice({
          kind: 'warning',
          text:
            loadRes.error ??
            '检测到本地存档已损坏或版本不兼容，无法继续该局。你可以直接「开始新游戏」重建存档。',
        });
        return;
      }

      const migrated = migrateSave(loadRes.save);
      if (!migrated.ok || !migrated.save) {
        setSavedSummary(null);
        setSaveNotice({
          kind: 'warning',
          text:
            migrated.error ??
            '本地存档版本不兼容，已无法载入。你可以直接「开始新游戏」开启新旅程。',
        });
        return;
      }

      setSavedSummary(migrated.save.summary);
      if (loadRes.recoveredFromBackup) {
        setSaveNotice({
          kind: 'info',
          text: '检测到主存档文件异常，已自动从备份文件恢复上一次有效进度。',
        });
      } else {
        setSaveNotice(null);
      }
    } catch {
      setSavedSummary(null);
    }
  }, []);

  useEffect(() => {
    void refreshSaveSlot();
  }, [refreshSaveSlot]);

  const persistRunBoundary = useCallback(
    (targetRun: RunState, saveType: SaveType, clearPreviousFirst = false) => {
      const saveFile = serializeRun(targetRun, saveType);
      setSavedSummary(saveFile.summary);
      setSaveNotice(null);

      const toastDetail =
        saveType === 'RUN_START'
          ? '新旅程已建档'
          : saveType === 'POST_COMBAT'
            ? '战利品节点已锁定'
            : saveFile.summary.sceneLabel;

      void enqueueSaveTask(async () => {
        if (clearPreviousFirst) {
          await saveClient.clearCurrentRun();
        }
        const res = await saveClient.saveCurrentRun(saveFile);
        if (res.ok) {
          showAutosaveToast('已自动存档', toastDetail, 'saved');
        } else {
          showAutosaveToast('自动存档失败', res.error ?? '磁盘写入异常', 'warning');
        }
      });
    },
    [enqueueSaveTask, showAutosaveToast],
  );

  const finalizeRunArchive = useCallback(
    (targetRun: RunState, outcome: RunOutcome) => {
      const record = createRunRecord(targetRun, outcome, {
        accountId: storageInfoRef.current?.accountId ?? 'local',
      });
      setSavedSummary(null);
      setSaveNotice(null);

      const detail =
        outcome === 'victory'
          ? '通关战绩已归档 · 存档已清除'
          : outcome === 'defeat'
            ? '阵亡战绩已归档 · 存档已清除'
            : '已放弃本局 · 存档已清除';

      void enqueueSaveTask(async () => {
        await saveClient.clearCurrentRun();
        const histRes = await saveClient.appendRunHistory(record);
        if (histRes.ok && typeof histRes.count === 'number') {
          setHistoryCount(histRes.count);
        } else {
          setHistoryCount((prev) => Math.min(500, prev + 1));
        }
        showAutosaveToast('战绩已归档', detail, 'saved');
      });
    },
    [enqueueSaveTask, showAutosaveToast],
  );

  const applyRunUpdate = useCallback(
    (updater: (prev: RunState) => RunState) => {
      const prev = runRef.current;
      if (!prev) return;
      const next = updater(prev);
      if (next === prev) return;

      runRef.current = next;
      setRun(next);

      const decision = decideSaveTransition(prev, next);
      if (decision.kind === 'save') {
        persistRunBoundary(next, decision.saveType);
      } else if (decision.kind === 'end') {
        finalizeRunArchive(next, decision.outcome);
      }
    },
    [persistRunBoundary, finalizeRunArchive],
  );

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

  const openCodexAt = useCallback((target?: CodexTarget) => {
    setCodexTarget(target ?? null);
    setCodexOpen(true);
    audioEngine.playStamp();
  }, []);

  const openSettings = useCallback(() => {
    setSettingsOpen(true);
    audioEngine.playGearClick();
  }, []);

  // 全局快捷键：F9 打开内置 Git 控制台；B 打开/关闭废土图鉴；Esc 关闭覆盖确认窗
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && overwriteConfirm) {
        e.preventDefault();
        setOverwriteConfirm(null);
        return;
      }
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
          if (next) audioEngine.playStamp();
          return next;
        });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [overwriteConfirm]);

  const handleCombatPlayCard = useCallback(
    (cardUid: string, enemyUid: string | null) => {
      const prev = runRef.current;
      if (!prev || !prev.combat) return;
      const prevCombat = prev.combat;
      const next = playCombatCard(prev, cardUid, enemyUid);
      if (next === prev) return;

      // 逻辑状态与 POST_COMBAT 边界存档 0ms 立即固化
      runRef.current = next;
      setRun(next);

      const decision = decideSaveTransition(prev, next);
      if (decision.kind === 'save') {
        persistRunBoundary(next, decision.saveType);
      } else if (decision.kind === 'end') {
        finalizeRunArchive(next, decision.outcome);
      }

      // 若本张牌斩杀最后一名敌人，展示 240ms（快速模式 120ms）立牌后倒与弹孔余韵，随时可点跳
      if (
        (next.screen === 'reward' || next.screen === 'victory') &&
        !settings.reduceMotion
      ) {
        const previewSeed = ((prev.seed ^ Math.imul(prev.rngCalls + 1, 0x9e3779b1)) >>> 0) || 1;
        const killedSnapshot = playCard(prevCombat, cardUid, enemyUid, previewSeed).state;
        setVictoryHoldCombat(killedSnapshot);
        if (victoryHoldTimerRef.current !== null) {
          window.clearTimeout(victoryHoldTimerRef.current);
        }
        const holdMs = settings.fastCombatMode ? VICTORY_HOLD_MS_FAST : VICTORY_HOLD_MS_NORMAL;
        victoryHoldTimerRef.current = window.setTimeout(() => {
          victoryHoldTimerRef.current = null;
          setVictoryHoldCombat(null);
        }, holdMs);
      }
    },
    [persistRunBoundary, finalizeRunArchive, settings.fastCombatMode, settings.reduceMotion],
  );

  const commitStartNewRun = useCallback(
    (seed?: number) => {
      clearVictoryHold();
      const next = createNewRun(seed);
      runRef.current = next;
      setRun(next);
      setDeckOpen(false);
      setOverwriteConfirm(null);
      persistRunBoundary(next, 'RUN_START', true);
    },
    [clearVictoryHold, persistRunBoundary],
  );

  const handleTitleStartRun = useCallback(
    (seed?: number) => {
      if (savedSummary) {
        setOverwriteConfirm({ seed });
        return;
      }
      commitStartNewRun(seed);
    },
    [savedSummary, commitStartNewRun],
  );

  const handleContinueRun = useCallback(async () => {
    await saveQueueRef.current;
    const loadRes = await saveClient.loadCurrentRun();
    if (!loadRes.ok || !loadRes.exists || !loadRes.save) {
      await refreshSaveSlot();
      return;
    }

    const hydrated = hydrateRun(loadRes.save);
    if (!hydrated.ok || !hydrated.run) {
      setSavedSummary(null);
      setSaveNotice({
        kind: 'warning',
        text:
          hydrated.error ??
          '存档数据损坏或版本不兼容，无法恢复。你可以直接「开始新游戏」重建存档。',
      });
      return;
    }

    runRef.current = hydrated.run;
    setRun(hydrated.run);
    setDeckOpen(false);
    setSaveNotice(null);

    if (loadRes.recoveredFromBackup) {
      showAutosaveToast(
        '已从备份恢复存档',
        hydrated.save?.summary.sceneLabel ?? '上次有效进度',
        'saved',
      );
    } else if (hydrated.warnings.length > 0) {
      showAutosaveToast('读档完成（已自动兼容调整）', hydrated.warnings[0], 'warning');
    }
  }, [refreshSaveSlot, showAutosaveToast]);

  const handleSaveAndBackToTitle = useCallback(() => {
    // 严格遵守 StS 房间边界规则：绝不在此处写入战斗中途/房间内未固化操作，
    // 仅等待已入队的边界存盘完成后返回主菜单并刷新摘要。
    clearVictoryHold();
    runRef.current = null;
    setRun(null);
    setDeckOpen(false);
    setSettingsOpen(false);
    void saveQueueRef.current.then(() => refreshSaveSlot());
  }, [clearVictoryHold, refreshSaveSlot]);

  const handleAbandonRun = useCallback(() => {
    clearVictoryHold();
    const current = runRef.current;
    if (current && current.screen !== 'victory' && current.screen !== 'defeat') {
      finalizeRunArchive(current, 'abandoned');
    }
    runRef.current = null;
    setRun(null);
    setDeckOpen(false);
    setSettingsOpen(false);
    void saveQueueRef.current.then(() => refreshSaveSlot());
  }, [clearVictoryHold, finalizeRunArchive, refreshSaveSlot]);

  const handleQuitGame = useCallback(() => {
    void saveQueueRef.current.finally(() => {
      if (window.electronApp) {
        void window.electronApp.quit();
        return;
      }
      window.close();
    });
  }, []);

  const inActiveRun = Boolean(run && run.screen !== 'victory' && run.screen !== 'defeat');
  const currentRunLabel =
    run &&
    run.screen !== 'title' &&
    run.screen !== 'victory' &&
    run.screen !== 'defeat'
      ? `${buildSceneLabel(run.screen, run.currentFloor, run.combatEntry)} · #${run.seed}`
      : null;

  return (
    <div
      className="wl-app-shell"
      data-reduce-motion={String(settings.reduceMotion)}
    >
      {!run ? (
        <>
          {/* 主界面右上角统一齿轮设置入口 */}
          <button
            type="button"
            className="wl-corner-gear-btn"
            onClick={openSettings}
            title="系统设置：开关游戏声音 / 护眼模式 / 查看存档路径"
          >
            <Settings size={17} className="wl-gear-spin" />
            <span>设置</span>
            {!settings.soundEnabled && (
              <span className="wl-gear-mute-badge" title="当前已静音">
                <VolumeX size={11} />
              </span>
            )}
          </button>

          <TitleScreen
            codexEntryCount={audit.totalEntries}
            savedSummary={savedSummary}
            saveNotice={saveNotice}
            onStartRun={handleTitleStartRun}
            onContinueRun={() => void handleContinueRun()}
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
            onBackToTitle={handleSaveAndBackToTitle}
          />

          <main className="wl-main-viewport">
            {run.screen === 'map' && (
              <MapView
                run={run}
                onSelectNode={(nodeId) => applyRunUpdate((prev) => enterMapNode(prev, nodeId))}
              />
            )}

            {((run.screen === 'combat' && run.combat) || victoryHoldCombat) && (
              <CombatView
                combat={victoryHoldCombat ?? run.combat!}
                hotkeysBlocked={
                  deckOpen ||
                  codexOpen ||
                  settingsOpen ||
                  gitOpen ||
                  Boolean(overwriteConfirm) ||
                  Boolean(victoryHoldCombat)
                }
                onPlayCard={handleCombatPlayCard}
                onEndTurn={() => applyRunUpdate((prev) => endCombatTurn(prev))}
                onInspectCard={(cardId) => openCodexAt({ tab: 'cards', id: cardId })}
                onInspectEnemy={(templateId) => openCodexAt({ tab: 'enemies', id: templateId })}
              />
            )}

            {!victoryHoldCombat && run.screen === 'reward' && run.reward && (
              <RewardView
                reward={run.reward}
                dogMaxHp={run.dogMaxHp}
                onClaimGold={() => applyRunUpdate((prev) => claimRewardGold(prev))}
                onClaimRelic={() => applyRunUpdate((prev) => claimRewardRelic(prev))}
                onPickCard={(offerId, cardId) =>
                  applyRunUpdate((prev) => pickRewardCard(prev, offerId, cardId))
                }
                onInspectCard={(cardId) => openCodexAt({ tab: 'cards', id: cardId })}
                onInspectRelic={(relicId) => openCodexAt({ tab: 'relics', id: relicId })}
                onContinue={() => applyRunUpdate((prev) => leaveRewardToMap(prev))}
              />
            )}

            {run.screen === 'shop' && (
              <ShopView
                run={run}
                onBuyBullets={(qty) => applyRunUpdate((prev) => buyShopBullets(prev, qty))}
                onBuyCard={(id) => applyRunUpdate((prev) => buyShopCard(prev, id))}
                onBuyRelic={(id) => applyRunUpdate((prev) => buyShopRelic(prev, id))}
                onRemoveCard={(uid) => applyRunUpdate((prev) => removeCardAtShop(prev, uid))}
                onInspectCard={(cardId) => openCodexAt({ tab: 'cards', id: cardId })}
                onInspectRelic={(relicId) => openCodexAt({ tab: 'relics', id: relicId })}
                onLeave={() => applyRunUpdate((prev) => leaveShopToMap(prev))}
              />
            )}

            {run.screen === 'campfire' && (
              <CampfireView
                run={run}
                onRest={() => applyRunUpdate((prev) => restAtCampfire(prev))}
                onUpgradeCard={(uid) => applyRunUpdate((prev) => upgradeCardAtCampfire(prev, uid))}
                onLeave={() => applyRunUpdate((prev) => leaveCampfireToMap(prev))}
              />
            )}

            {run.screen === 'event' && (
              <EventView
                run={run}
                onChoose={(choiceId) => applyRunUpdate((prev) => chooseEventOption(prev, choiceId))}
                onLeave={() => applyRunUpdate((prev) => leaveEventToMap(prev))}
              />
            )}

            {!victoryHoldCombat && (run.screen === 'victory' || run.screen === 'defeat') && (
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
                      onClick={() => commitStartNewRun()}
                    >
                      <RotateCcw size={17} />
                      <span>再来一局</span>
                    </button>
                    <button
                      type="button"
                      className="wl-btn-secondary"
                      onClick={handleSaveAndBackToTitle}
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

      {/* 轻量自动存档微提示浮标（pointer-events: none 零遮挡） */}
      {autosaveToast && (
        <div
          key={autosaveToast.id}
          className={`wl-autosave-toast wl-autosave-toast--${autosaveToast.kind}`}
          role="status"
          aria-live="polite"
        >
          <span className="wl-autosave-toast__dot" />
          {autosaveToast.kind === 'warning' ? <AlertTriangle size={14} /> : <Save size={14} />}
          <span className="wl-autosave-toast__body">
            <strong>{autosaveToast.title}</strong>
            <span>{autosaveToast.detail}</span>
          </span>
        </div>
      )}

      {/* 主菜单已有存档时点击「开始新游戏」二次确认覆盖弹窗 */}
      {overwriteConfirm && savedSummary && (
        <div
          className="wl-modal-backdrop wl-confirm-backdrop"
          onClick={() => setOverwriteConfirm(null)}
        >
          <div
            className="wl-confirm-modal"
            role="dialog"
            aria-modal="true"
            aria-label="覆盖已有存档确认"
            onClick={(e) => e.stopPropagation()}
          >
            <header className="wl-confirm-modal__head">
              <span className="wl-confirm-modal__icon">
                <AlertTriangle size={20} />
              </span>
              <div>
                <h3>覆盖当前本地存档？</h3>
                <p>检测到尚未结束的废土征途，开启新游戏将永久替换当前进度</p>
              </div>
              <button
                type="button"
                className="wl-icon-close"
                onClick={() => setOverwriteConfirm(null)}
                aria-label="关闭弹窗"
              >
                <X size={18} />
              </button>
            </header>

            <div className="wl-confirm-summary-card">
              <div className="wl-confirm-summary-row">
                <span>当前位置</span>
                <strong>{savedSummary.sceneLabel}</strong>
              </div>
              <div className="wl-confirm-summary-row">
                <span>角色与随行犬</span>
                <strong>
                  女枪手 {savedSummary.hp}/{savedSummary.maxHp} HP · 阿拉斯加 {savedSummary.dogHp}/
                  {savedSummary.dogMaxHp} HP
                </strong>
              </div>
              <div className="wl-confirm-summary-row">
                <span>随身物资</span>
                <strong>
                  {savedSummary.gold}$ · 子弹 ×{savedSummary.bullets} · 牌库{' '}
                  {savedSummary.deckCount} 张 · 遗物 {savedSummary.relicCount} 件
                </strong>
              </div>
              <div className="wl-confirm-summary-row">
                <span>地图种子</span>
                <strong>#{savedSummary.seed}</strong>
              </div>
            </div>

            <div className="wl-confirm-modal__actions">
              <button
                type="button"
                className="wl-btn-secondary"
                onClick={() => setOverwriteConfirm(null)}
              >
                取消，保留当前存档
              </button>
              <button
                type="button"
                className="wl-btn-danger wl-btn-danger--solid"
                onClick={() => commitStartNewRun(overwriteConfirm.seed)}
              >
                确认覆盖并开始新局
              </button>
            </div>
          </div>
        </div>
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
          inActiveRun={inActiveRun}
          currentRunLabel={currentRunLabel}
          storageInfo={storageInfo}
          historyCount={historyCount}
          onAbandonRun={handleAbandonRun}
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
