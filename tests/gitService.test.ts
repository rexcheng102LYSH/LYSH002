import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { afterEach, describe, expect, it } from 'vitest';
// @ts-expect-error JS module
import { GitControlService } from '../server/git-service.mjs';

const tempDirs: string[] = [];

function createTempRepo(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lysh-git-test-'));
  tempDirs.push(dir);
  execFileSync('git', ['init', '-b', 'main'], { cwd: dir });
  execFileSync('git', ['config', 'user.name', 'rexcheng102LYSH'], { cwd: dir });
  execFileSync('git', ['config', 'user.email', 'rex.cheng102@gmail.com'], { cwd: dir });
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('测试版内置 GitControlService 版本快照与安全回滚验证', () => {
  it('支持创建版本快照/标签、查看历史、安全回滚并自动生成防丢失备份标签', async () => {
    const dir = createTempRepo();
    const svc = new GitControlService(dir);

    // 1. 写入 v1 内容并使用 summary + description + tag 创建快照
    fs.writeFileSync(path.join(dir, 'balance.txt'), 'bullet_damage=66\n', 'utf8');
    const snap1 = await svc.createSnapshot({
      summary: 'init v1',
      description: 'baseline damage tuning',
      tag: 'v0.1.0',
    });
    expect(snap1.ok).toBe(true);
    expect(snap1.createdTag).toBe('v0.1.0');

    const hist1 = await svc.getHistory(10);
    expect(hist1.commits).toHaveLength(1);
    const v1Hash = hist1.commits[0].hash;

    // 2. 修改为 v2 并创建快照
    fs.writeFileSync(path.join(dir, 'balance.txt'), 'bullet_damage=999\n', 'utf8');
    const snap2 = await svc.createSnapshot({ summary: 'experiment v2', tag: 'v0.2.0' });
    expect(snap2.ok).toBe(true);
    expect(fs.readFileSync(path.join(dir, 'balance.txt'), 'utf8')).toContain('999');

    // 2.5 回滚差异预览应包含 balance.txt
    const preview = await svc.getRollbackPreview({ targetHash: v1Hash });
    expect(preview.ok).toBe(true);
    expect(preview.files?.some((f: { file: string }) => f.file === 'balance.txt')).toBe(true);

    // 3. 未传 confirmPush 时禁止主动 push
    await svc.setRemote({ url: 'https://github.com/rexcheng102LYSH/wasteland.git' });
    const blockedPush = await svc.pushCurrent();
    expect(blockedPush.ok).toBe(false);

    // 4. 安全回滚回 v1：文件内容恢复为 66，且自动生成 backup/pre-rollback-* 标签保留 v2！
    const rb = await svc.rollback({ targetHash: v1Hash, mode: 'hard-reset' });
    expect(rb.ok).toBe(true);
    expect(rb.backupTag).toMatch(/^backup\/pre-rollback-/);
    expect(fs.readFileSync(path.join(dir, 'balance.txt'), 'utf8')).toContain('66');

    const statusAfter = await svc.getStatus();
    expect(statusAfter.tags).toContain(rb.backupTag);
    expect(statusAfter.backupTags).toContain(rb.backupTag);
    expect(statusAfter.head?.fullHash).toBe(v1Hash);
  });

  it('支持配置 rexcheng102LYSH 远程仓库地址', async () => {
    const dir = createTempRepo();
    const svc = new GitControlService(dir);
    const url = 'https://github.com/rexcheng102LYSH/wasteland.git';
    const res = await svc.setRemote({ url });
    expect(res.ok).toBe(true);
    expect(res.status?.remoteUrl).toBe(url);
  });
});
