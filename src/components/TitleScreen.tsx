import React, { useState } from 'react';
import { Play, GitBranch, Crosshair, Dog, Map as MapIcon, Shield } from 'lucide-react';
import { getArtUrl } from '../data/artManifest';

interface TitleScreenProps {
  gitShortHash: string | null;
  gitBranch: string | null;
  onStartRun: (seed?: number) => void;
  onOpenGit: () => void;
}

export const TitleScreen: React.FC<TitleScreenProps> = ({
  gitShortHash,
  gitBranch,
  onStartRun,
  onOpenGit,
}) => {
  const [seedInput, setSeedInput] = useState('');
  const heroArt = getArtUrl('hero_gunslinger');
  const dogArt = getArtUrl('companion_alaskan');

  const handleStart = () => {
    const parsed = parseInt(seedInput.trim(), 10);
    onStartRun(Number.isFinite(parsed) ? parsed : undefined);
  };

  return (
    <div className="wl-title-screen">
      <div className="wl-title-hero-grid">
        <div className="wl-title-left">
          <div className="wl-title-eyebrow">
            PROJECT LYSH001 · ALPHA TEST BUILD {gitShortHash ? `· ${gitBranch}@${gitShortHash}` : ''}
          </div>
          <h1 className="wl-title-logo">
            wasteland
            <span>PROJECT LYSH001</span>
          </h1>
          <p className="wl-title-tagline">
            末世废土 · 一人一狗 · 弹药经济学回合制牌组构筑 Roguelike
          </p>

          <div className="wl-feature-pills">
            <div className="wl-feature-pill">
              <Crosshair size={16} />
              <span>6发【子弹】跨战珍稀消耗 · 小贩 12–18$ 补给</span>
            </div>
            <div className="wl-feature-pill">
              <Dog size={16} />
              <span>凶恶阿拉斯加 30HP 前排承伤 · 击昏溢出全免伤</span>
            </div>
            <div className="wl-feature-pill">
              <Shield size={16} />
              <span>护盾代挡机制 · 战后狗恢复满血</span>
            </div>
            <div className="wl-feature-pill">
              <MapIcon size={16} />
              <span>20层 / 60路径点大地图 · 弱怪/强怪独立图标</span>
            </div>
          </div>

          <div className="wl-title-actions">
            <button type="button" className="wl-btn-start" onClick={handleStart}>
              <Play size={20} />
              <span>踏入废土（开始新局）</span>
            </button>

            <button type="button" className="wl-btn-git-launch" onClick={onOpenGit}>
              <GitBranch size={18} />
              <span>内置 Git 版本控制（更新 / 回滚）</span>
            </button>
          </div>

          <div className="wl-seed-row">
            <label htmlFor="wl-seed-input">自定义地图种子（可选，方便复现测试）：</label>
            <input
              id="wl-seed-input"
              type="text"
              placeholder="留空随机生成，例如 202601"
              value={seedInput}
              onChange={(e) => setSeedInput(e.target.value)}
            />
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
