import React, { useEffect, useState } from 'react';
import {
  X,
  Settings,
  Volume2,
  VolumeX,
  Sparkles,
  Zap,
  BookOpen,
  Play,
  Sliders,
  GitBranch,
  ArrowUpRight,
  HardDrive,
  Flag,
  AlertTriangle,
} from 'lucide-react';
import { settingsStore, useSettings } from '../services/settings';
import { audioEngine } from '../services/audioEngine';
import { gitClient, type GitStatusResponse } from '../services/gitClient';
import type { SaveStorageInfo } from '../services/saveClient';

interface SettingsModalProps {
  onClose: () => void;
  onOpenCodex?: () => void;
  gitStatus?: GitStatusResponse | null;
  onOpenGit?: () => void;
  inActiveRun?: boolean;
  currentRunLabel?: string | null;
  storageInfo?: SaveStorageInfo | null;
  historyCount?: number;
  onAbandonRun?: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  onClose,
  onOpenCodex,
  gitStatus,
  onOpenGit,
  inActiveRun = false,
  currentRunLabel = null,
  storageInfo = null,
  historyCount = 0,
  onAbandonRun,
}) => {
  const settings = useSettings();
  const [confirmAbandon, setConfirmAbandon] = useState(false);
  const showGitSection = gitClient.isEnabled() && Boolean(onOpenGit);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const handleToggleSound = () => {
    const next = !settings.soundEnabled;
    audioEngine.muted = !next;
    settingsStore.update({ soundEnabled: next });
    if (next) {
      audioEngine.playGearClick();
    }
  };

  const handleToggleMotion = () => {
    settingsStore.update({ reduceMotion: !settings.reduceMotion });
    audioEngine.playGearClick();
  };

  const handleToggleFastCombat = () => {
    settingsStore.update({ fastCombatMode: !settings.fastCombatMode });
    audioEngine.playGearClick();
  };

  const handleTestAudio = () => {
    if (!settings.soundEnabled) return;
    audioEngine.playGunshot();
  };

  return (
    <div className="wl-modal-backdrop wl-settings-backdrop" onClick={onClose}>
      <div
        className="wl-settings-modal"
        role="dialog"
        aria-modal="true"
        aria-label="游戏设置"
        onClick={(e) => e.stopPropagation()}
      >
        {/* 顶栏 */}
        <header className="wl-settings-header">
          <div className="wl-settings-header__title">
            <span className="wl-settings-gear-badge">
              <Settings size={20} />
            </span>
            <div>
              <h2>荒原系统设置</h2>
              <p>控制游戏音效、护眼动效与本地存档管理，设置自动本地保存</p>
            </div>
          </div>
          <button
            type="button"
            className="wl-icon-close"
            onClick={onClose}
            aria-label="关闭设置"
          >
            <X size={20} />
          </button>
        </header>

        <div className="wl-settings-body">
          {/* 1. 游戏声音与视觉舒适设置 */}
          <section className="wl-settings-section">
            <div className="wl-settings-section__head">
              <Sliders size={16} />
              <h3>声音与视觉选项</h3>
            </div>

            <div className="wl-settings-toggles">
              {/* 游戏声音开关 */}
              <div className={`wl-setting-row ${settings.soundEnabled ? 'is-on' : 'is-off'}`}>
                <div className="wl-setting-row__icon">
                  {settings.soundEnabled ? <Volume2 size={20} /> : <VolumeX size={20} />}
                </div>
                <div className="wl-setting-row__text">
                  <strong>游戏音效总开关</strong>
                  <span>
                    {settings.soundEnabled
                      ? '已开启 · 左轮枪声、猎犬撕咬、金属格挡、交易与图鉴交互音效'
                      : '已静音 · 所有战斗与界面音效均已关闭'}
                  </span>
                </div>
                <div className="wl-setting-row__actions">
                  <button
                    type="button"
                    className="wl-mini-action-btn"
                    disabled={!settings.soundEnabled}
                    onClick={handleTestAudio}
                    title="试听一段左轮枪声"
                  >
                    <Play size={13} />
                    <span>试听</span>
                  </button>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={settings.soundEnabled}
                    className={`wl-switch ${settings.soundEnabled ? 'is-checked' : ''}`}
                    onClick={handleToggleSound}
                  >
                    <span className="wl-switch__thumb" />
                    <span className="wl-switch__label">
                      {settings.soundEnabled ? '开' : '关'}
                    </span>
                  </button>
                </div>
              </div>

              {/* 快速战斗模式（对标《杀戮尖塔》Fast Mode） */}
              <div className={`wl-setting-row ${settings.fastCombatMode ? 'is-on' : ''}`}>
                <div className="wl-setting-row__icon">
                  <Zap size={20} />
                </div>
                <div className="wl-setting-row__text">
                  <strong>快速战斗模式（敌方极速步进）</strong>
                  <span>
                    {settings.fastCombatMode
                      ? '已开启 · 敌方轻跳压缩至 75ms/敌、胜利收尾 120ms，爽快连战不拖沓'
                      : '标准极速 · 敌方轻跳 160ms/敌（点击或按键随时瞬跳），玩家出牌恒为 0ms'}
                  </span>
                </div>
                <div className="wl-setting-row__actions">
                  <button
                    type="button"
                    role="switch"
                    aria-checked={settings.fastCombatMode}
                    className={`wl-switch ${settings.fastCombatMode ? 'is-checked' : ''}`}
                    onClick={handleToggleFastCombat}
                  >
                    <span className="wl-switch__thumb" />
                    <span className="wl-switch__label">
                      {settings.fastCombatMode ? '开' : '关'}
                    </span>
                  </button>
                </div>
              </div>

              {/* 护眼减弱动效 */}
              <div className={`wl-setting-row ${settings.reduceMotion ? 'is-on' : ''}`}>
                <div className="wl-setting-row__icon">
                  <Sparkles size={20} />
                </div>
                <div className="wl-setting-row__text">
                  <strong>护眼模式（减弱界面动效与沙盘微震）</strong>
                  <span>
                    {settings.reduceMotion
                      ? '已开启 · 关闭相机微震并柔和弹簧回弹，长时间游玩更舒适'
                      : '默认关闭 · 完整呈现开枪微震、3D 弹壳与立牌清脆回弹'}
                  </span>
                </div>
                <div className="wl-setting-row__actions">
                  <button
                    type="button"
                    role="switch"
                    aria-checked={settings.reduceMotion}
                    className={`wl-switch ${settings.reduceMotion ? 'is-checked' : ''}`}
                    onClick={handleToggleMotion}
                  >
                    <span className="wl-switch__thumb" />
                    <span className="wl-switch__label">
                      {settings.reduceMotion ? '开' : '关'}
                    </span>
                  </button>
                </div>
              </div>
            </div>
          </section>

          {/* 2. 本地自动存档与当前旅程 */}
          <section className="wl-settings-section">
            <div className="wl-settings-section__head">
              <HardDrive size={16} />
              <h3>本地自动存档与当前旅程</h3>
            </div>

            <div className="wl-settings-toggles">
              <div className="wl-setting-row wl-setting-row--save">
                <div className="wl-setting-row__icon">
                  <HardDrive size={19} />
                </div>
                <div className="wl-setting-row__text">
                  <strong>
                    {storageInfo?.backend === 'electron-fs'
                      ? '本地原子文件存档（双备份防坏档）'
                      : '浏览器本地存储（开发预览模式）'}
                    {historyCount > 0 && (
                      <span className="wl-git-chip">已归档 {historyCount} 局战绩</span>
                    )}
                  </strong>
                  <span>
                    开新局、进房间、战斗胜利进战利品页与离开房间回地图时自动保存；房间/战斗内操作不覆盖房间入口存档。
                  </span>
                  {storageInfo && (
                    <code className="wl-save-path-code" title={storageInfo.saveDir}>
                      存档位置：{storageInfo.saveDir}
                    </code>
                  )}
                </div>
              </div>

              {inActiveRun && onAbandonRun && (
                <div className="wl-setting-row wl-setting-row--danger">
                  <div className="wl-setting-row__icon">
                    <Flag size={19} />
                  </div>
                  <div className="wl-setting-row__text">
                    <strong>
                      放弃本局旅程
                      {currentRunLabel && (
                        <span className="wl-git-chip is-dirty">{currentRunLabel}</span>
                      )}
                    </strong>
                    <span>
                      立即终止当前冒险、删除本地存档并将本局记录为「已放弃」归档至历史战绩。
                    </span>
                  </div>
                  <div className="wl-setting-row__actions">
                    {!confirmAbandon ? (
                      <button
                        type="button"
                        className="wl-btn-danger"
                        onClick={() => setConfirmAbandon(true)}
                      >
                        放弃本局
                      </button>
                    ) : (
                      <div className="wl-abandon-confirm-bar">
                        <span className="wl-abandon-confirm-hint">
                          <AlertTriangle size={13} />
                          <span>确认删档？</span>
                        </span>
                        <button
                          type="button"
                          className="wl-mini-action-btn"
                          onClick={() => setConfirmAbandon(false)}
                        >
                          取消
                        </button>
                        <button
                          type="button"
                          className="wl-btn-danger wl-btn-danger--solid"
                          onClick={() => {
                            setConfirmAbandon(false);
                            onAbandonRun();
                          }}
                        >
                          确认放弃
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          </section>

          {/* 3. 测试版内置 Git 版本控制（Steam 正式版自动隐藏） */}
          {showGitSection && (
            <section className="wl-settings-section">
              <div className="wl-settings-section__head">
                <GitBranch size={16} />
                <h3>开发者工具 · 内置 Git 版本控制（测试版专属）</h3>
              </div>

              <div className="wl-setting-row wl-setting-row--git">
                <div className="wl-setting-row__icon">
                  <GitBranch size={20} />
                </div>
                <div className="wl-setting-row__text">
                  <strong>
                    内置 Git 版本控制台
                    {gitStatus?.branch && gitStatus?.head?.shortHash && (
                      <span className="wl-git-chip">
                        {gitStatus.branch}@{gitStatus.head.shortHash}
                      </span>
                    )}
                    {gitStatus?.isDirty && (
                      <span className="wl-git-chip is-dirty">有未提交修改</span>
                    )}
                  </strong>
                  <span>
                    查看提交历史、拉取更新、预览文件差异与安全备份回滚（快捷键 F9；Steam 正式发行版自动剥离）
                  </span>
                </div>
                <div className="wl-setting-row__actions">
                  <button
                    type="button"
                    className="wl-btn-secondary wl-btn-git-open"
                    onClick={() => {
                      onClose();
                      onOpenGit?.();
                    }}
                  >
                    <span>打开控制台</span>
                    <ArrowUpRight size={14} />
                  </button>
                </div>
              </div>
            </section>
          )}

          {/* 4. 底部快捷说明 */}
          <footer className="wl-settings-footer">
            <div className="wl-hotkey-legend">
              <span><kbd>1-9/0</kbd> 快速选打手牌</span>
              <span><kbd>E</kbd> 结束回合</span>
              <span><kbd>B</kbd> 废土图鉴</span>
              <span><kbd>右键</kbd> 取消选牌 / 速查立牌图鉴</span>
              <span><kbd>Esc</kbd> 关闭弹窗</span>
              {showGitSection && <span><kbd>F9</kbd> Git 控制台</span>}
            </div>

            {onOpenCodex && (
              <button
                type="button"
                className="wl-btn-secondary"
                onClick={() => {
                  onClose();
                  onOpenCodex();
                }}
              >
                <BookOpen size={15} />
                <span>打开【废土图鉴】</span>
              </button>
            )}
          </footer>
        </div>
      </div>
    </div>
  );
};
