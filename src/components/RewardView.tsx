import React, { useState } from 'react';
import { DollarSign, Sparkles, Layers, ArrowRight, Check } from 'lucide-react';
import type { RewardState } from '../engine/types';
import { audioEngine } from '../services/audioEngine';
import { CardComponent } from './CardComponent';

interface RewardViewProps {
  reward: RewardState;
  dogMaxHp: number;
  onClaimGold: () => void;
  onClaimRelic: () => void;
  onPickCard: (offerId: string, cardId: string | null) => void;
  onInspectCard?: (cardId: string) => void;
  onInspectRelic?: (relicId: string) => void;
  onContinue: () => void;
}

export const RewardView: React.FC<RewardViewProps> = ({
  reward,
  dogMaxHp,
  onClaimGold,
  onClaimRelic,
  onPickCard,
  onInspectCard,
  onInspectRelic,
  onContinue,
}) => {
  const [openOfferId, setOpenOfferId] = useState<string | null>(null);
  const activeOffer = reward.cardOffers.find((o) => o.id === openOfferId && !o.claimed) ?? null;

  const tierTitle =
    reward.sourceTier === 'weak'
      ? '弱怪池肃清（1 次卡牌奖励）'
      : reward.sourceTier === 'strong'
        ? '强怪池肃清（2 次卡牌奖励）'
        : '精英掠夺者伏诛（2 次卡牌奖励 + 1 个遗物）';

  return (
    <div className="wl-scene-center">
      <div className="wl-reward-panel">
        <div className="wl-panel-box__eyebrow">战斗胜利 · 战利品清点</div>
        <h1 className="wl-scene-title">{tierTitle}</h1>
        <p className="wl-scene-sub">
          阿拉斯加已休整完毕，恢复至满血 <strong>{dogMaxHp} HP</strong>。
        </p>

        <div className="wl-reward-list">
          {/* 金币奖励 */}
          <button
            type="button"
            disabled={reward.goldClaimed}
            className={`wl-reward-row ${reward.goldClaimed ? 'is-claimed' : ''}`}
            onClick={() => {
              audioEngine.playCoin();
              onClaimGold();
            }}
          >
            <div className="wl-reward-row__left">
              <DollarSign size={20} className="text-gold" />
              <span>搜刮现金 +{reward.gold}$</span>
            </div>
            <span className="wl-reward-row__action">
              {reward.goldClaimed ? <Check size={16} /> : '领取'}
            </span>
          </button>

          {/* 精英遗物奖励 */}
          {reward.relicOffer && (
            <button
              type="button"
              disabled={reward.relicClaimed}
              className={`wl-reward-row wl-reward-row--relic ${
                reward.relicClaimed ? 'is-claimed' : ''
              }`}
              onClick={onClaimRelic}
              onContextMenu={(e) => {
                if (onInspectRelic && reward.relicOffer) {
                  e.preventDefault();
                  onInspectRelic(reward.relicOffer.id);
                }
              }}
              title={onInspectRelic ? '右键查看遗物图鉴' : undefined}
            >
              <div className="wl-reward-row__left">
                <span className="wl-reward-emoji">{reward.relicOffer.icon}</span>
                <div>
                  <strong>遗物：{reward.relicOffer.name}</strong>
                  <small>{reward.relicOffer.description}</small>
                </div>
              </div>
              <span className="wl-reward-row__action">
                {reward.relicClaimed ? <Check size={16} /> : '收下'}
              </span>
            </button>
          )}

          {/* 1 次或 2 次卡牌选择 */}
          {reward.cardOffers.map((offer, idx) => (
            <button
              key={offer.id}
              type="button"
              disabled={offer.claimed}
              className={`wl-reward-row ${offer.claimed ? 'is-claimed' : ''}`}
              onClick={() => setOpenOfferId(offer.id)}
            >
              <div className="wl-reward-row__left">
                <Layers size={20} className="text-amber" />
                <span>
                  卡牌奖励 #{idx + 1}（三选一加入牌库）
                </span>
              </div>
              <span className="wl-reward-row__action">
                {offer.claimed ? <Check size={16} /> : '挑选'}
              </span>
            </button>
          ))}
        </div>

        {/* 展开的选牌三选一区域 */}
        {activeOffer && (
          <div className="wl-card-pick-box">
            <div className="wl-card-pick-box__head">
              <Sparkles size={16} />
              <span>选择一张卡牌加入你的牌库</span>
              <button
                type="button"
                className="wl-btn-ghost"
                onClick={() => {
                  onPickCard(activeOffer.id, null);
                  setOpenOfferId(null);
                }}
              >
                跳过本次选牌
              </button>
            </div>

            <div className="wl-card-pick-row">
              {activeOffer.cards.map((card) => (
                <CardComponent
                  key={card.id}
                  card={card}
                  onClick={() => {
                    onPickCard(activeOffer.id, card.id);
                    setOpenOfferId(null);
                  }}
                  onInspect={onInspectCard ? () => onInspectCard(card.id) : undefined}
                />
              ))}
            </div>
          </div>
        )}

        <div className="wl-scene-footer">
          <button type="button" className="wl-btn-primary" onClick={onContinue}>
            <span>返回路线图继续前行</span>
            <ArrowRight size={17} />
          </button>
        </div>
      </div>
    </div>
  );
};
