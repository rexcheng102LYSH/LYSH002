import React, { useState } from 'react';
import { Flame, Heart, Wrench, ArrowRight } from 'lucide-react';
import { GAME_CONSTANTS } from '../data/constants';
import type { RunState } from '../engine/types';
import { DeckModal } from './DeckModal';

interface CampfireViewProps {
  run: RunState;
  onRest: () => void;
  onUpgradeCard: (cardUid: string) => void;
  onLeave: () => void;
}

export const CampfireView: React.FC<CampfireViewProps> = ({
  run,
  onRest,
  onUpgradeCard,
  onLeave,
}) => {
  const [upgrading, setUpgrading] = useState(false);
  const healAmt = Math.round(run.maxHp * GAME_CONSTANTS.CAMPFIRE_HEAL_RATIO);
  const hasUpgradeable = run.deck.some((c) => !c.upgraded && c.upgradeDelta);

  return (
    <div className="wl-scene-center">
      <div className="wl-campfire-panel">
        <div className="wl-campfire-glow">
          <Flame size={44} />
        </div>
        <div className="wl-panel-box__eyebrow">废土营地 · 第 {run.currentFloor} 层</div>
        <h1 className="wl-scene-title">荒野篝火</h1>
        <p className="wl-scene-sub">
          夜风呼啸，阿拉斯加蜷缩在火堆旁警觉地扫视黑暗。你可以借着火光休整伤口或擦拭保养武器。
        </p>

        {!run.campfireDone ? (
          <div className="wl-campfire-actions">
            <button type="button" className="wl-campfire-choice" onClick={onRest}>
              <Heart size={28} className="text-hp" />
              <strong>休整包扎</strong>
              <span>恢复最大生命值的 30%（+{healAmt} HP）</span>
            </button>

            <button
              type="button"
              className="wl-campfire-choice"
              disabled={!hasUpgradeable}
              onClick={() => setUpgrading(true)}
            >
              <Wrench size={28} className="text-amber" />
              <strong>打磨强化</strong>
              <span>选择牌库中 1 张卡牌永久升级（+）</span>
            </button>
          </div>
        ) : (
          <div className="wl-campfire-done">
            <p>营地休整完毕，火堆已掩埋防风沙。准备继续前进！</p>
            <button type="button" className="wl-btn-primary" onClick={onLeave}>
              <span>返回大地图</span>
              <ArrowRight size={17} />
            </button>
          </div>
        )}
      </div>

      {upgrading && (
        <DeckModal
          title="选择一张卡牌进行打磨升级"
          subtitle="升级后将永久增强卡牌数值"
          cards={run.deck}
          selectableFilter={(c) => Boolean(!c.upgraded && c.upgradeDelta)}
          onSelectCard={(card) => {
            onUpgradeCard(card.uid);
            setUpgrading(false);
          }}
          onClose={() => setUpgrading(false)}
        />
      )}
    </div>
  );
};
