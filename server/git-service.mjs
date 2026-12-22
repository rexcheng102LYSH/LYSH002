import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import path from 'node:path';

const execFileAsync = promisify(execFile);

const DEFAULT_ACCOUNT = 'rexcheng102LYSH';
const SAFE_REF_REGEX = /^[a-zA-Z0-9._\-/]+$/;

function formatTimestampTag() {
  const now = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return (
    `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-` +
    `${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`
  );
}

export class GitControlService {
  constructor(repoRoot) {
    this.repoRoot = path.resolve(repoRoot);
  }

  async runGit(args, options = {}) {
    try {
      const { stdout, stderr } = await execFileAsync('git', args, {
        cwd: this.repoRoot,
        windowsHide: true,
        maxBuffer: 1024 * 1024 * 8,
        env: {
          ...process.env,
          GIT_TERMINAL_PROMPT: '0',
        },
        ...options,
      });
      return { ok: true, stdout: stdout.trim(), stderr: stderr.trim() };
    } catch (err) {
      return {
        ok: false,
        stdout: (err.stdout ?? '').toString().trim(),
        stderr: (err.stderr ?? err.message ?? 'Unknown git error').toString().trim(),
        code: err.code ?? 1,
      };
    }
  }

  async getStatus() {
    const inside = await this.runGit(['rev-parse', '--is-inside-work-tree']);
    if (!inside.ok || inside.stdout !== 'true') {
      return {
        initialized: false,
        repoRoot: this.repoRoot,
        defaultAccount: DEFAULT_ACCOUNT,
        error: '当前目录尚未初始化为 Git 仓库',
      };
    }

    const [
      branchRes,
      headRes,
      statusRes,
      userNameRes,
      userEmailRes,
      remoteRes,
      branchesRes,
      tagsRes,
    ] = await Promise.all([
      this.runGit(['symbolic-ref', '--short', 'HEAD']),
      this.runGit(['log', '-1', '--format=%H%x1f%h%x1f%s%x1f%ci%x1f%an']),
      this.runGit(['status', '--porcelain=v1']),
      this.runGit(['config', 'user.name']),
      this.runGit(['config', 'user.email']),
      this.runGit(['remote', 'get-url', 'origin']),
      this.runGit(['branch', '--format=%(refname:short)']),
      this.runGit(['tag', '--sort=-creatordate']),
    ]);

    const branch = branchRes.ok ? branchRes.stdout : 'HEAD (detached)';
    const detached = !branchRes.ok;

    let head = null;
    if (headRes.ok && headRes.stdout) {
      const [fullHash, shortHash, subject, date, author] = headRes.stdout.split('\x1f');
      head = { fullHash, shortHash, subject, date, author };
    }

    const dirtyFiles = statusRes.ok && statusRes.stdout
      ? statusRes.stdout
          .split(/\r?\n/)
          .filter(Boolean)
          .map((line) => ({
            status: line.slice(0, 2).trim() || 'M',
            file: line.slice(3),
          }))
      : [];

    let ahead = 0;
    let behind = 0;
    if (!detached && remoteRes.ok) {
      const abRes = await this.runGit([
        'rev-list',
        '--left-right',
        '--count',
        `origin/${branch}...HEAD`,
      ]);
      if (abRes.ok && abRes.stdout) {
        const parts = abRes.stdout.split(/\s+/).map(Number);
        if (parts.length === 2 && !Number.isNaN(parts[0]) && !Number.isNaN(parts[1])) {
          behind = parts[0];
          ahead = parts[1];
        }
      }
    }

    return {
      initialized: true,
      repoRoot: this.repoRoot,
      defaultAccount: DEFAULT_ACCOUNT,
      branch,
      detached,
      head,
      isDirty: dirtyFiles.length > 0,
      dirtyFiles,
      userName: userNameRes.ok ? userNameRes.stdout : DEFAULT_ACCOUNT,
      userEmail: userEmailRes.ok ? userEmailRes.stdout : '',
      remoteUrl: remoteRes.ok ? remoteRes.stdout : '',
      ahead,
      behind,
      branches: branchesRes.ok && branchesRes.stdout ? branchesRes.stdout.split(/\r?\n/).filter(Boolean) : [],
      tags: tagsRes.ok && tagsRes.stdout ? tagsRes.stdout.split(/\r?\n/).filter(Boolean) : [],
      backupTags:
        tagsRes.ok && tagsRes.stdout
          ? tagsRes.stdout
              .split(/\r?\n/)
              .filter((t) => t.startsWith('backup/pre-rollback-'))
          : [],
    };
  }

  async getHistory(limit = 30) {
    const safeLimit = Math.max(1, Math.min(100, Number(limit) || 30));
    const res = await this.runGit([
      'log',
      '-n',
      String(safeLimit),
      '--date=iso',
      '--format=%H%x1f%h%x1f%an%x1f%ad%x1f%ar%x1f%s%x1f%D',
    ]);

    if (!res.ok) {
      return { commits: [], error: res.stderr };
    }

    const commits = res.stdout
      ? res.stdout
          .split(/\r?\n/)
          .filter(Boolean)
          .map((line) => {
            const [hash, shortHash, author, date, relativeDate, subject, refsRaw] = line.split('\x1f');
            const refs = refsRaw
              ? refsRaw
                  .split(',')
                  .map((r) => r.trim())
                  .filter(Boolean)
              : [];
            return { hash, shortHash, author, date, relativeDate, subject, refs };
          })
      : [];

    return { commits };
  }

  async createSnapshot({ summary, description, message, tag }) {
    const cleanSummary = (summary ?? message ?? '').trim();
    const cleanDesc = (description ?? '').trim();
    if (!cleanSummary) {
      return { ok: false, error: '请输入提交摘要（Summary），由策划/制作人亲自确认' };
    }
    if (tag && !SAFE_REF_REGEX.test(tag.trim())) {
      return { ok: false, error: '版本号标签仅支持字母、数字、点、横杠和斜杠（例如 v0.1.1-alpha）' };
    }

    const addRes = await this.runGit(['add', '-A']);
    if (!addRes.ok) {
      return { ok: false, error: `暂存文件失败: ${addRes.stderr}` };
    }

    const diffCached = await this.runGit(['diff', '--cached', '--quiet']);
    let committed = false;
    if (!diffCached.ok) {
      const commitArgs = cleanDesc
        ? ['commit', '-m', cleanSummary, '-m', cleanDesc]
        : ['commit', '-m', cleanSummary];
      const commitRes = await this.runGit(commitArgs);
      if (!commitRes.ok) {
        return { ok: false, error: `提交失败: ${commitRes.stderr}` };
      }
      committed = true;
    }

    let createdTag = '';
    if (tag && tag.trim()) {
      const cleanTag = tag.trim();
      const tagMsg = cleanDesc ? `${cleanSummary}\n\n${cleanDesc}` : cleanSummary;
      const tagRes = await this.runGit(['tag', '-a', cleanTag, '-m', tagMsg]);
      if (!tagRes.ok) {
        return {
          ok: false,
          error: `提交${committed ? '已成功' : '无新变更'}，但打标签失败: ${tagRes.stderr}`,
        };
      }
      createdTag = cleanTag;
    }

    if (!committed && !createdTag) {
      return { ok: false, error: '工作区没有未提交的修改，且未指定新版本标签' };
    }

    return {
      ok: true,
      committed,
      createdTag,
      message: createdTag
        ? `已创建快照${committed ? '并提交' : ''}，标签：${createdTag}`
        : '已成功提交当前版本快照',
      status: await this.getStatus(),
    };
  }

  async pullUpdate({ autoStash = true } = {}) {
    const status = await this.getStatus();
    if (!status.remoteUrl) {
      return {
        ok: false,
        error: `尚未配置远程仓库 origin。请先在下方绑定 https://github.com/${DEFAULT_ACCOUNT}/<仓库名>.git`,
      };
    }

    let stashed = false;
    if (status.isDirty) {
      if (!autoStash) {
        return { ok: false, error: '本地有未提交的修改，请先创建快照或开启自动暂存（Auto-Stash）' };
      }
      const stashRes = await this.runGit(['stash', 'push', '-u', '-m', `auto-stash-before-pull-${formatTimestampTag()}`]);
      if (!stashRes.ok) {
        return { ok: false, error: `自动暂存失败: ${stashRes.stderr}` };
      }
      stashed = true;
    }

    const fetchRes = await this.runGit(['fetch', 'origin', '--tags']);
    if (!fetchRes.ok) {
      if (stashed) await this.runGit(['stash', 'pop']);
      return { ok: false, error: `拉取远端失败（请检查网络与 GitHub 凭据）: ${fetchRes.stderr}` };
    }

    const pullRes = await this.runGit(['pull', '--ff-only', 'origin', status.branch]);
    if (!pullRes.ok) {
      if (stashed) await this.runGit(['stash', 'pop']);
      return { ok: false, error: `快进合并失败（可能存在分叉冲突）: ${pullRes.stderr}` };
    }

    let stashNote = '';
    if (stashed) {
      const popRes = await this.runGit(['stash', 'pop']);
      stashNote = popRes.ok ? '（已自动恢复本地暂存修改）' : '（本地修改已安全保存在 git stash 中）';
    }

    return {
      ok: true,
      message: `版本更新完成${stashNote}`,
      output: pullRes.stdout,
      shouldReload: true,
      status: await this.getStatus(),
    };
  }

  async rollback({ targetHash, mode = 'hard-reset' }) {
    const cleanRef = (targetHash ?? '').trim();
    if (!cleanRef || !SAFE_REF_REGEX.test(cleanRef)) {
      return { ok: false, error: '无效的目标版本哈希或标签名' };
    }

    const verifyRes = await this.runGit(['rev-parse', '--verify', `${cleanRef}^{commit}`]);
    if (!verifyRes.ok) {
      return { ok: false, error: `找不到目标提交 ${cleanRef}: ${verifyRes.stderr}` };
    }
    const resolvedHash = verifyRes.stdout;

    const status = await this.getStatus();
    const stamp = formatTimestampTag();
    const backupTag = `backup/pre-rollback-${stamp}`;

    // Always create a safety backup tag at current HEAD before any rollback!
    if (status.head?.fullHash) {
      await this.runGit(['tag', backupTag, status.head.fullHash]);
    }

    let stashedDirty = false;
    if (status.isDirty) {
      const stashRes = await this.runGit(['stash', 'push', '-u', '-m', `pre-rollback-dirty-${stamp}`]);
      if (stashRes.ok) {
        stashedDirty = true;
      }
    }

    let opRes;
    let actionSummary = '';

    if (mode === 'revert-commit') {
      opRes = await this.runGit(['revert', '--no-edit', resolvedHash]);
      actionSummary = `已通过安全反向提交（git revert）撤销目标版本 ${cleanRef.slice(0, 7)}`;
    } else if (mode === 'branch-checkout') {
      const newBranch = `rollback/${resolvedHash.slice(0, 7)}-${stamp}`;
      opRes = await this.runGit(['checkout', '-b', newBranch, resolvedHash]);
      actionSummary = `已无损切出回滚测试分支 ${newBranch}`;
    } else {
      opRes = await this.runGit(['reset', '--hard', resolvedHash]);
      actionSummary = `已安全回滚当前分支至 ${resolvedHash.slice(0, 7)}`;
    }

    if (!opRes.ok) {
      return {
        ok: false,
        backupTag,
        error: `回滚操作失败: ${opRes.stderr}（已保留安全备份标签 ${backupTag}）`,
      };
    }

    return {
      ok: true,
      backupTag,
      stashedDirty,
      shouldReload: true,
      message: `${actionSummary}。已自动创建安全备份点：${backupTag}${stashedDirty ? '（未提交改动已自动存入 stash）' : ''}`,
      status: await this.getStatus(),
    };
  }

  async setRemote({ url }) {
    const cleanUrl = (url ?? '').trim();
    if (!cleanUrl) {
      return { ok: false, error: '请输入有效的远程仓库地址' };
    }
    if (!/^(https:\/\/|git@)[^\s]+$/.test(cleanUrl)) {
      return { ok: false, error: '远程地址需以 https:// 或 git@ 开头' };
    }

    const exists = await this.runGit(['remote', 'get-url', 'origin']);
    const res = exists.ok
      ? await this.runGit(['remote', 'set-url', 'origin', cleanUrl])
      : await this.runGit(['remote', 'add', 'origin', cleanUrl]);

    if (!res.ok) {
      return { ok: false, error: `配置远程仓失败: ${res.stderr}` };
    }

    return {
      ok: true,
      message: `已绑定远程仓库 origin -> ${cleanUrl}`,
      status: await this.getStatus(),
    };
  }

  async getRollbackPreview({ targetHash }) {
    const cleanRef = (targetHash ?? '').trim();
    if (!cleanRef || !SAFE_REF_REGEX.test(cleanRef)) {
      return { ok: false, error: '无效的目标版本哈希或标签名' };
    }
    const diffRes = await this.runGit(['diff', '--name-status', cleanRef, 'HEAD']);
    if (!diffRes.ok) {
      return { ok: false, error: `无法对比差异: ${diffRes.stderr}` };
    }
    const files = diffRes.stdout
      ? diffRes.stdout
          .split(/\r?\n/)
          .filter(Boolean)
          .map((line) => {
            const [status, ...rest] = line.split(/\t/);
            return { status, file: rest.join('\t') };
          })
      : [];
    return { ok: true, targetHash: cleanRef, files };
  }

  async pushCurrent({ withTags = true, confirmPush = false } = {}) {
    if (!confirmPush) {
      return {
        ok: false,
        error: '已启用防误推保护：默认交由 GitHub Desktop 手动 Push，除非明确确认推送。',
      };
    }
    const status = await this.getStatus();
    if (!status.remoteUrl) {
      return { ok: false, error: '尚未配置 origin 远程仓库地址' };
    }
    const pushRes = await this.runGit(['push', '-u', 'origin', status.branch]);
    if (!pushRes.ok) {
      return { ok: false, error: `推送失败（请确认已登录 ${DEFAULT_ACCOUNT} 且远端仓库已创建）: ${pushRes.stderr}` };
    }
    if (withTags) {
      await this.runGit(['push', 'origin', '--tags']);
    }
    return {
      ok: true,
      message: `已成功推送分支 ${status.branch}${withTags ? ' 及版本标签' : ''} 到远端`,
      status: await this.getStatus(),
    };
  }

  async checkoutBranch({ branch }) {
    const cleanBranch = (branch ?? '').trim();
    if (!cleanBranch || !SAFE_REF_REGEX.test(cleanBranch)) {
      return { ok: false, error: '无效的分支名' };
    }
    const res = await this.runGit(['checkout', cleanBranch]);
    if (!res.ok) {
      return { ok: false, error: `切换分支失败: ${res.stderr}` };
    }
    return {
      ok: true,
      shouldReload: true,
      message: `已切换至分支 ${cleanBranch}`,
      status: await this.getStatus(),
    };
  }
}
