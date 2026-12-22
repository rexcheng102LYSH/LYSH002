import React, { useCallback, useEffect, useState } from 'react';
import {
  X,
  GitBranch,
  RefreshCw,
  Download,
  RotateCcw,
  Tag,
  CheckCircle2,
  AlertCircle,
  Link2,
  ShieldAlert,
  FileDiff,
} from 'lucide-react';
import {
  gitClient,
  type GitCommitItem,
  type GitRollbackPreviewResponse,
  type GitStatusResponse,
} from '../services/gitClient';

interface GitConsoleModalProps {
  onClose: () => void;
  onStatusSynced: (status: GitStatusResponse) => void;
}

type TabKey = 'rollback' | 'update' | 'remote';
type RollbackMode = 'hard-reset' | 'branch-checkout' | 'revert-commit';

export const GitConsoleModal: React.FC<GitConsoleModalProps> = ({
  onClose,
  onStatusSynced,
}) => {
  const [tab, setTab] = useState<TabKey>('rollback');
  const [status, setStatus] = useState<GitStatusResponse | null>(null);
  const [commits, setCommits] = useState<GitCommitItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  // GitHub Desktop 风格：Summary + Description + Tag 全部由用户决定
  const [summaryInput, setSummaryInput] = useState('');
  const [descriptionInput, setDescriptionInput] = useState('');
  const [tagName, setTagName] = useState('');
  const [autoStash, setAutoStash] = useState(true);

  // 回滚配置与差异预览
  const [rollbackMode, setRollbackMode] = useState<RollbackMode>('hard-reset');
  const [confirmHash, setConfirmHash] = useState<string | null>(null);
  const [previewData, setPreviewData] = useState<GitRollbackPreviewResponse | null>(null);

  // 远程仓表单
  const [remoteInput, setRemoteInput] = useState('');

  const refreshAll = useCallback(async () => {
    setLoading(true);
    try {
      const [st, hist] = await Promise.all([gitClient.getStatus(), gitClient.getHistory(30)]);
      setStatus(st);
      setCommits(hist.commits ?? []);
      onStatusSynced(st);
      setRemoteInput(
        st.remoteUrl || `https://github.com/${st.defaultAccount || 'rexcheng102LYSH'}/LYSH002.git`,
      );
    } catch (err) {
      setFeedback({
        ok: false,
        text: `无法连接本地 Git 服务：${err instanceof Error ? err.message : String(err)}`,
      });
    } finally {
      setLoading(false);
    }
  }, [onStatusSynced]);

  useEffect(() => {
    void refreshAll();
  }, [refreshAll]);

  const runAction = async (
    fn: () => Promise<{ ok: boolean; message?: string; error?: string; shouldReload?: boolean }>,
  ) => {
    setLoading(true);
    setFeedback(null);
    try {
      const res = await fn();
      setFeedback({
        ok: res.ok,
        text: res.ok ? res.message || '操作已完成' : res.error || '操作失败',
      });
      await refreshAll();
      if (res.ok && res.shouldReload) {
        setTimeout(() => {
          window.location.reload();
        }, 1200);
      }
    } catch (err) {
      setFeedback({
        ok: false,
        text: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setLoading(false);
    }
  };

  const handleOpenRollbackConfirm = async (hash: string) => {
    setConfirmHash(hash);
    setPreviewData(null);
    try {
      const preview = await gitClient.getRollbackPreview(hash);
      setPreviewData(preview);
    } catch {
      // 忽略预览异常，不影响回滚确认
    }
  };

  return (
    <div className="wl-modal-backdrop" onClick={onClose}>
      <div className="wl-modal wl-git-modal" onClick={(e) => e.stopPropagation()}>
        {/* 头部 */}
        <div className="wl-modal__header">
          <div className="wl-git-title">
            <GitBranch size={22} className="text-amber" />
            <div>
              <h2>wasteland 测试版 Git 版本控制与回滚台</h2>
              <p className="wl-modal__sub">
                账号：{status?.userName || 'rexcheng102LYSH'} · 分支：
                <strong>{status?.branch || '...'}</strong> · 当前版本：
                <code>{status?.head?.shortHash || '无提交'}</code> · 推送交由 GitHub Desktop 手动控制
              </p>
            </div>
          </div>
          <div className="wl-git-head-actions">
            <button
              type="button"
              className="wl-hud-btn"
              disabled={loading}
              onClick={() => void refreshAll()}
            >
              <RefreshCw size={14} className={loading ? 'spin' : ''} />
              <span>刷新</span>
            </button>
            <button type="button" className="wl-icon-close" onClick={onClose}>
              <X size={20} />
            </button>
          </div>
        </div>

        {/* 当前状态条 */}
        {status && (
          <div className="wl-git-status-bar">
            <div>
              <span className="wl-git-label">当前 HEAD：</span>
              <strong>{status.head?.subject || '尚未创建初始提交'}</strong>
            </div>
            <div className="wl-git-badges">
              <span className={`wl-git-chip ${status.isDirty ? 'is-dirty' : 'is-clean'}`}>
                {status.isDirty ? `${status.dirtyFiles?.length ?? 0} 个未提交修改` : '工作区干净'}
              </span>
              {status.remoteUrl ? (
                <span className="wl-git-chip is-remote">
                  origin 已绑定（领先 {status.ahead ?? 0} / 落后 {status.behind ?? 0}）
                </span>
              ) : (
                <span className="wl-git-chip is-warn">本地仓（可在 GitHub Desktop 绑定并 Push）</span>
              )}
            </div>
          </div>
        )}

        {/* 反馈通知栏 */}
        {feedback && (
          <div className={`wl-git-alert ${feedback.ok ? 'is-ok' : 'is-err'}`}>
            {feedback.ok ? <CheckCircle2 size={16} /> : <AlertCircle size={16} />}
            <span>{feedback.text}</span>
          </div>
        )}

        {/* 页签切换 */}
        <div className="wl-git-tabs">
          <button
            type="button"
            className={tab === 'rollback' ? 'is-active' : ''}
            onClick={() => setTab('rollback')}
          >
            <RotateCcw size={15} />
            <span>历史版本与安全回滚 ({commits.length})</span>
          </button>
          <button
            type="button"
            className={tab === 'update' ? 'is-active' : ''}
            onClick={() => setTab('update')}
          >
            <Download size={15} />
            <span>本地快照与拉取更新</span>
          </button>
          <button
            type="button"
            className={tab === 'remote' ? 'is-active' : ''}
            onClick={() => setTab('remote')}
          >
            <Link2 size={15} />
            <span>GitHub Desktop 协同与标签 ({status?.defaultAccount || 'rexcheng102LYSH'})</span>
          </button>
        </div>

        {/* Tab 1: 历史版本与安全回滚 */}
        {tab === 'rollback' && (
          <div className="wl-git-body">
            <div className="wl-rollback-banner">
              <ShieldAlert size={18} />
              <div>
                <strong>零丢失安全回滚保护已开启：</strong>
                <span>
                  每次回滚前都会自动保存当前节点为 <code>backup/pre-rollback-时间戳</code>，未提交修改自动存入{' '}
                  <code>git stash</code>，随时可一键跳回。
                </span>
              </div>
            </div>

            {/* 快捷恢复最近自动备份点 */}
            {status?.backupTags && status.backupTags.length > 0 && (
              <div className="wl-git-card">
                <h3>一键恢复回滚前备份点（Undo Rollback）</h3>
                <div className="wl-tag-cloud">
                  {status.backupTags.slice(0, 6).map((bTag) => (
                    <button
                      key={bTag}
                      type="button"
                      className="wl-tag-pill"
                      disabled={loading}
                      onClick={() =>
                        void runAction(() =>
                          gitClient.rollback({ targetHash: bTag, mode: 'hard-reset' }),
                        )
                      }
                    >
                      <RotateCcw size={12} />
                      <span>恢复到 {bTag}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="wl-mode-selector">
              <label>回滚策略：</label>
              <button
                type="button"
                className={rollbackMode === 'hard-reset' ? 'is-active' : ''}
                onClick={() => setRollbackMode('hard-reset')}
              >
                回滚当前分支（自动备份标签）
              </button>
              <button
                type="button"
                className={rollbackMode === 'branch-checkout' ? 'is-active' : ''}
                onClick={() => setRollbackMode('branch-checkout')}
              >
                无损切出回滚测试分支
              </button>
              <button
                type="button"
                className={rollbackMode === 'revert-commit' ? 'is-active' : ''}
                onClick={() => setRollbackMode('revert-commit')}
              >
                反向撤销该提交（git revert）
              </button>
            </div>

            <div className="wl-commit-list">
              {commits.length === 0 ? (
                <div className="wl-empty-hint">暂无提交历史</div>
              ) : (
                commits.map((c, idx) => {
                  const isHead = idx === 0;
                  const isConfirming = confirmHash === c.hash;
                  return (
                    <div key={c.hash} className={`wl-commit-row-wrap ${isHead ? 'is-head' : ''}`}>
                      <div className="wl-commit-row">
                        <div className="wl-commit-main">
                          <div className="wl-commit-top">
                            <code className="wl-commit-hash">{c.shortHash}</code>
                            <strong>{c.subject}</strong>
                            {c.refs.map((ref) => (
                              <span key={ref} className="wl-ref-pill">
                                {ref}
                              </span>
                            ))}
                          </div>
                          <div className="wl-commit-meta">
                            <span>作者：{c.author}</span>
                            <span>·</span>
                            <span>{c.relativeDate}</span>
                            <span>({c.date.slice(0, 16)})</span>
                          </div>
                        </div>

                        <div className="wl-commit-actions">
                          {isHead && rollbackMode !== 'revert-commit' ? (
                            <span className="wl-head-tag">当前运行版本</span>
                          ) : isConfirming ? (
                            <div className="wl-confirm-group">
                              <button
                                type="button"
                                className="wl-btn-danger"
                                disabled={loading}
                                onClick={() => {
                                  setConfirmHash(null);
                                  setPreviewData(null);
                                  void runAction(() =>
                                    gitClient.rollback({
                                      targetHash: c.hash,
                                      mode: rollbackMode,
                                    }),
                                  );
                                }}
                              >
                                确认回滚
                              </button>
                              <button
                                type="button"
                                className="wl-btn-ghost"
                                onClick={() => {
                                  setConfirmHash(null);
                                  setPreviewData(null);
                                }}
                              >
                                取消
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              className="wl-btn-secondary"
                              disabled={loading}
                              onClick={() => void handleOpenRollbackConfirm(c.hash)}
                            >
                              <RotateCcw size={14} />
                              <span>回滚到此版</span>
                            </button>
                          )}
                        </div>
                      </div>

                      {isConfirming && previewData?.ok && (
                        <div className="wl-rollback-preview">
                          <div className="wl-rollback-preview__title">
                            <FileDiff size={14} />
                            <span>
                              将影响 {previewData.files?.length ?? 0} 个文件（与当前 HEAD 差异预览）：
                            </span>
                          </div>
                          <div className="wl-dirty-list">
                            {(previewData.files ?? []).slice(0, 10).map((f, i) => (
                              <div key={i} className="wl-dirty-row">
                                <span className="wl-dirty-code">{f.status}</span>
                                <code>{f.file}</code>
                              </div>
                            ))}
                            {(previewData.files?.length ?? 0) > 10 && (
                              <small>…… 其余 {(previewData.files?.length ?? 0) - 10} 个文件略</small>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}

        {/* Tab 2: 本地快照与拉取更新 */}
        {tab === 'update' && (
          <div className="wl-git-body">
            <div className="wl-git-grid-2">
              {/* 手动创建本地快照（完全遵循 Summary / Description / Tag 由用户填写） */}
              <div className="wl-git-card">
                <h3>创建本地提交快照（Summary / Description / Tag）</h3>
                <p>
                  Summary、Description 与 Tag 均由你亲自填写决定；提交后建议直接在{' '}
                  <strong>GitHub Desktop</strong> 中检查并 Push。
                </p>
                <input
                  type="text"
                  className="wl-input"
                  placeholder="Summary（必填，例如：feat: add new wasteland cards）"
                  value={summaryInput}
                  onChange={(e) => setSummaryInput(e.target.value)}
                />
                <textarea
                  className="wl-input wl-textarea"
                  rows={3}
                  placeholder="Description（可选，详细说明本次修改）"
                  value={descriptionInput}
                  onChange={(e) => setDescriptionInput(e.target.value)}
                />
                <div className="wl-input-with-icon">
                  <Tag size={14} />
                  <input
                    type="text"
                    className="wl-input"
                    placeholder="Tag（可选，由你决定，例如 v0.1.1-alpha）"
                    value={tagName}
                    onChange={(e) => setTagName(e.target.value)}
                  />
                </div>
                <button
                  type="button"
                  className="wl-btn-ammo"
                  disabled={loading || !summaryInput.trim()}
                  onClick={() =>
                    void runAction(async () => {
                      const res = await gitClient.createSnapshot({
                        summary: summaryInput,
                        description: descriptionInput || undefined,
                        tag: tagName || undefined,
                      });
                      if (res.ok) {
                        setSummaryInput('');
                        setDescriptionInput('');
                        setTagName('');
                      }
                      return res;
                    })
                  }
                >
                  <Tag size={15} />
                  <span>仅本地保存快照（不主动 Push）</span>
                </button>
              </div>

              {/* 拉取远端更新 */}
              <div className="wl-git-card">
                <h3>拉取远端更新（Pull Only）</h3>
                <p>
                  从 GitHub 拉取最新更新并重载游戏；出于安全规范，游戏内不主动执行 Push，推送请统一使用{' '}
                  <strong>GitHub Desktop</strong>。
                </p>
                <label className="wl-checkbox-row">
                  <input
                    type="checkbox"
                    checked={autoStash}
                    onChange={(e) => setAutoStash(e.target.checked)}
                  />
                  <span>存在本地未提交改动时自动暂存（Auto-Stash 保护）</span>
                </label>
                <div className="wl-git-btn-row">
                  <button
                    type="button"
                    className="wl-btn-primary"
                    disabled={loading}
                    onClick={() => void runAction(() => gitClient.pullUpdate({ autoStash }))}
                  >
                    <Download size={15} />
                    <span>拉取远端更新并重载</span>
                  </button>
                </div>
              </div>
            </div>

            {status?.isDirty && status.dirtyFiles && status.dirtyFiles.length > 0 && (
              <div className="wl-git-card">
                <h3>当前工作区改动（{status.dirtyFiles.length} 个文件，可在 GitHub Desktop 直接查看 Diff）</h3>
                <div className="wl-dirty-list">
                  {status.dirtyFiles.slice(0, 14).map((item, idx) => (
                    <div key={idx} className="wl-dirty-row">
                      <span className="wl-dirty-code">{item.status}</span>
                      <code>{item.file}</code>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Tab 3: GitHub Desktop 协同与标签 */}
        {tab === 'remote' && (
          <div className="wl-git-body">
            <div className="wl-git-card">
              <h3>GitHub Desktop 协同与远程仓库设置（账号：rexcheng102LYSH）</h3>
              <p>
                你在 GitHub Desktop 添加本地文件夹 <code>C:\Users\21518\Desktop\LYSH001</code>{' '}
                即可直接管理 Summary / Description / Push。如需预先绑定 origin 地址，可在此设置：
              </p>
              <div className="wl-remote-form">
                <input
                  type="text"
                  className="wl-input"
                  value={remoteInput}
                  onChange={(e) => setRemoteInput(e.target.value)}
                  placeholder="https://github.com/rexcheng102LYSH/LYSH002.git"
                />
                <button
                  type="button"
                  className="wl-btn-primary"
                  disabled={loading || !remoteInput.trim()}
                  onClick={() =>
                    void runAction(() => gitClient.setRemote({ url: remoteInput }))
                  }
                >
                  绑定 origin
                </button>
              </div>
            </div>

            <div className="wl-git-grid-2">
              <div className="wl-git-card">
                <h3>本地分支切换</h3>
                <div className="wl-branch-list">
                  {(status?.branches ?? []).map((b) => (
                    <button
                      key={b}
                      type="button"
                      disabled={loading || b === status?.branch}
                      className={`wl-branch-btn ${b === status?.branch ? 'is-current' : ''}`}
                      onClick={() =>
                        void runAction(() => gitClient.checkoutBranch({ branch: b }))
                      }
                    >
                      <GitBranch size={14} />
                      <span>{b}</span>
                      {b === status?.branch && <small>当前</small>}
                    </button>
                  ))}
                </div>
              </div>

              <div className="wl-git-card">
                <h3>全部标签（Tags &amp; 回滚备份点）</h3>
                <div className="wl-tag-cloud">
                  {(status?.tags ?? []).length === 0 ? (
                    <span className="wl-empty-hint">暂无标签</span>
                  ) : (
                    status?.tags?.map((t) => (
                      <button
                        key={t}
                        type="button"
                        className="wl-tag-pill"
                        title="点击安全回滚到此标签"
                        onClick={() => {
                          setTab('rollback');
                          void runAction(() =>
                            gitClient.rollback({ targetHash: t, mode: rollbackMode }),
                          );
                        }}
                      >
                        <Tag size={12} />
                        <span>{t}</span>
                      </button>
                    ))
                  )}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
