export interface GitHeadInfo {
  fullHash: string;
  shortHash: string;
  subject: string;
  date: string;
  author: string;
}

export interface GitStatusResponse {
  initialized: boolean;
  repoRoot?: string;
  defaultAccount: string;
  branch?: string;
  detached?: boolean;
  head?: GitHeadInfo | null;
  isDirty?: boolean;
  dirtyFiles?: Array<{ status: string; file: string }>;
  userName?: string;
  userEmail?: string;
  remoteUrl?: string;
  ahead?: number;
  behind?: number;
  branches?: string[];
  tags?: string[];
  backupTags?: string[];
  error?: string;
}

export interface GitRollbackPreviewResponse {
  ok: boolean;
  targetHash?: string;
  files?: Array<{ status: string; file: string }>;
  error?: string;
}

export interface GitCommitItem {
  hash: string;
  shortHash: string;
  author: string;
  date: string;
  relativeDate: string;
  subject: string;
  refs: string[];
}

export interface GitActionResponse {
  ok: boolean;
  message?: string;
  error?: string;
  backupTag?: string;
  shouldReload?: boolean;
  status?: GitStatusResponse;
}

interface ElectronGitBridge {
  status: () => Promise<GitStatusResponse>;
  history: (limit: number) => Promise<{ commits: GitCommitItem[]; error?: string }>;
  snapshot: (payload: {
    summary: string;
    description?: string;
    tag?: string;
  }) => Promise<GitActionResponse>;
  pull: (payload: { autoStash?: boolean }) => Promise<GitActionResponse>;
  rollbackPreview: (targetHash: string) => Promise<GitRollbackPreviewResponse>;
  rollback: (payload: {
    targetHash: string;
    mode: 'hard-reset' | 'branch-checkout' | 'revert-commit';
  }) => Promise<GitActionResponse>;
  setRemote: (payload: { url: string }) => Promise<GitActionResponse>;
  push: (payload: { withTags?: boolean; confirmPush?: boolean }) => Promise<GitActionResponse>;
  checkout: (payload: { branch: string }) => Promise<GitActionResponse>;
}

declare global {
  interface Window {
    electronGit?: ElectronGitBridge;
  }
}

async function fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json' },
    ...init,
  });
  return (await res.json()) as T;
}

export const gitClient = {
  isEnabled(): boolean {
    return import.meta.env.VITE_ENABLE_GIT_CONSOLE !== 'false';
  },

  async getStatus(): Promise<GitStatusResponse> {
    if (window.electronGit) return window.electronGit.status();
    return fetchJson<GitStatusResponse>('/api/git/status');
  },

  async getHistory(limit = 30): Promise<{ commits: GitCommitItem[]; error?: string }> {
    if (window.electronGit) return window.electronGit.history(limit);
    return fetchJson<{ commits: GitCommitItem[]; error?: string }>(`/api/git/history?limit=${limit}`);
  },

  async createSnapshot(payload: {
    summary: string;
    description?: string;
    tag?: string;
  }): Promise<GitActionResponse> {
    if (window.electronGit) return window.electronGit.snapshot(payload);
    return fetchJson<GitActionResponse>('/api/git/snapshot', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async pullUpdate(payload: { autoStash?: boolean } = {}): Promise<GitActionResponse> {
    if (window.electronGit) return window.electronGit.pull(payload);
    return fetchJson<GitActionResponse>('/api/git/pull', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async getRollbackPreview(targetHash: string): Promise<GitRollbackPreviewResponse> {
    if (window.electronGit) return window.electronGit.rollbackPreview(targetHash);
    return fetchJson<GitRollbackPreviewResponse>(
      `/api/git/rollback-preview?targetHash=${encodeURIComponent(targetHash)}`,
    );
  },

  async rollback(payload: {
    targetHash: string;
    mode: 'hard-reset' | 'branch-checkout' | 'revert-commit';
  }): Promise<GitActionResponse> {
    if (window.electronGit) return window.electronGit.rollback(payload);
    return fetchJson<GitActionResponse>('/api/git/rollback', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async setRemote(payload: { url: string }): Promise<GitActionResponse> {
    if (window.electronGit) return window.electronGit.setRemote(payload);
    return fetchJson<GitActionResponse>('/api/git/remote', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async pushCurrent(payload: { withTags?: boolean; confirmPush?: boolean } = {}): Promise<GitActionResponse> {
    if (window.electronGit) return window.electronGit.push(payload);
    return fetchJson<GitActionResponse>('/api/git/push', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async checkoutBranch(payload: { branch: string }): Promise<GitActionResponse> {
    if (window.electronGit) return window.electronGit.checkout(payload);
    return fetchJson<GitActionResponse>('/api/git/checkout', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
};
