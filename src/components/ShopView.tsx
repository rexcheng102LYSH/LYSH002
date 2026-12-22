import React, { useState } from 'react';
import { Crosshair, Trash2, ArrowRight, ShoppingBag } from 'lucide-react';
import type { RunState } from '../engine/types';
import { audioEngine } from '../services/audioEngine';
import { CardComponent } from './CardComponent';
import { DeckModal } from './DeckModal';

interface ShopViewProps {
  run: RunState;
  onBuyBullets: (qty: number) => void;
  onBuyCard: (itemId: string) => void;
  onBuyRelic: (itemId: string) => void;
  onRemoveCard: (cardUid: string) => void;
  onInspectCard?: (cardId: string) => void;
  onInspectRelic?: (relicId: string) => void;
  onLeave: () => void;
}

export const ShopView: React.FC<ShopViewProps> = ({
  run,
  onBuyBullets,
  onBuyCard,
  onBuyRelic,
  onRemoveCard,
  onInspectCard,
  onInspectRelic,
  onLeave,
}) => {
  const [removingDeck, setRemovingDeck] = useState(false);
  const shop = run.shop;
  if (!shop) return null;

  const maxAffordableBullets = Math.min(
    shop.bulletStock,
    Math.floor(run.gold / shop.bulletPrice),
  );

  return (
    <div className="wl-shop-page">
      <div className="wl-shop-header">
        <div>
          <div className="wl-panel-box__eyebrow">废土黑市 · 流动小贩</div>
          <h1 className="wl-scene-title">
            <ShoppingBag size={24} /> “真金白银换真子弹，枪手。”
          </h1>
        </div>
        <button type="button" className="wl-btn-primary" onClick={onLeave}>
          <span>离开小贩返回地图</span>
          <ArrowRight size={16} />
        </button>
      </div>

      {/* 专属弹药补给柜台（严格遵循 12-18$ 单价，10-20 发库存） */}
      <section className="wl-ammo-counter">
        <div className="wl-ammo-counter__info">
          <div className="wl-ammo-counter__icon">
            <Crosshair size={30} />
          </div>
          <div>
            <h2>.45 柯尔特黄铜【子弹】补给</h2>
            <p>
              本小贩报价：<strong>{shop.bulletPrice}$ / 发</strong>（市场波动 12–18$）·
              剩余库存：<strong>{shop.bulletStock} / {shop.bulletMaxStock} 发</strong>
            </p>
          </div>
        </div>

        <div className="wl-ammo-counter__actions">
          <button
            type="button"
            className="wl-btn-ammo"
            disabled={maxAffordableBullets < 1}
            onClick={() => {
              audioEngine.playCoin();
              onBuyBullets(1);
            }}
          >
            买 1 发（{shop.bulletPrice}$）
          </button>
          <button
            type="button"
            className="wl-btn-ammo"
            disabled={maxAffordableBullets < 3}
            onClick={() => {
              audioEngine.playCoin();
              onBuyBullets(3);
            }}
          >
            买 3 发（{shop.bulletPrice * 3}$）
          </button>
          <button
            type="button"
            className="wl-btn-ammo wl-btn-ammo--bulk"
            disabled={maxAffordableBullets < 1}
            onClick={() => {
              audioEngine.playCoin();
              onBuyBullets(Math.min(5, maxAffordableBullets));
            }}
          >
            最多买 {Math.min(5, Math.max(1, maxAffordableBullets))} 发（
            {shop.bulletPrice * Math.min(5, Math.max(1, maxAffordableBullets))}$）
          </button>
        </div>
      </section>

      {/* 货架：卡牌 */}
      <section className="wl-shop-section">
        <h3>黑市卡牌</h3>
        <div className="wl-shop-cards">
          {shop.cards.map((item) => {
            const cantAfford = run.gold < item.price;
            return (
              <div key={item.id} className={`wl-shop-card-slot ${item.sold ? 'is-sold' : ''}`}>
                <CardComponent
                  card={item.card}
                  compact
                  disabled={item.sold || cantAfford}
                  disabledReason={item.sold ? '已售罄' : cantAfford ? `需 ${item.price}$` : null}
                  onClick={() => {
                    if (item.sold || cantAfford) return;
                    audioEngine.playCoin();
                    onBuyCard(item.id);
                  }}
                  onInspect={onInspectCard ? () => onInspectCard(item.card.id) : undefined}
                />
                <div className="wl-price-tag">
                  {item.sold ? '已购入' : `${item.price}$`}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* 货架：遗物与删牌服务 */}
      <div className="wl-shop-bottom-grid">
        <section className="wl-shop-section">
          <h3>稀有遗物</h3>
          <div className="wl-shop-relics">
            {shop.relics.map((item) => {
              const cantAfford = run.gold < item.price;
              return (
                <button
                  key={item.id}
                  type="button"
                  disabled={item.sold || cantAfford}
                  className={`wl-shop-relic-card ${item.sold ? 'is-sold' : ''}`}
                  onClick={() => {
                    audioEngine.playCoin();
                    onBuyRelic(item.id);
                  }}
                  onContextMenu={(e) => {
                    if (onInspectRelic) {
                      e.preventDefault();
                      onInspectRelic(item.relic.id);
                    }
                  }}
                  title={onInspectRelic ? '右键查看遗物图鉴' : undefined}
                >
                  <span className="wl-shop-relic-icon">{item.relic.icon}</span>
                  <div className="wl-shop-relic-body">
                    <strong>{item.relic.name}</strong>
                    <p>{item.relic.description}</p>
                  </div>
                  <span className="wl-price-tag">
                    {item.sold ? '已售' : `${item.price}$`}
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        <section className="wl-shop-section">
          <h3>牌库精简服务</h3>
          <button
            type="button"
            disabled={shop.removeUsed || run.gold < shop.removeCost}
            className="wl-remove-card-box"
            onClick={() => setRemovingDeck(true)}
          >
            <Trash2 size={24} />
            <div>
              <strong>销毁 1 张卡牌</strong>
              <p>永久移除牌库中的 1 张牌，让核心牌更快上手。</p>
            </div>
            <span className="wl-price-tag">
              {shop.removeUsed ? '本场已用' : `${shop.removeCost}$`}
            </span>
          </button>
        </section>
      </div>

      {removingDeck && (
        <DeckModal
          title="选择要永久移除的卡牌"
          subtitle={`服务费：${shop.removeCost}$`}
          cards={run.deck}
          onSelectCard={(card) => {
            audioEngine.playCoin();
            onRemoveCard(card.uid);
            setRemovingDeck(false);
          }}
          onClose={() => setRemovingDeck(false)}
        />
      )}
    </div>
  );
};
