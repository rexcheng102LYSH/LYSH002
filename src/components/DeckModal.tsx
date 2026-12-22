import React from 'react';
import { X } from 'lucide-react';
import type { CardInstance } from '../engine/types';
import { CardComponent } from './CardComponent';

interface DeckModalProps {
  title: string;
  subtitle?: string;
  cards: CardInstance[];
  selectableFilter?: (card: CardInstance) => boolean;
  onSelectCard?: (card: CardInstance) => void;
  onInspectCard?: (cardId: string) => void;
  onClose: () => void;
}

export const DeckModal: React.FC<DeckModalProps> = ({
  title,
  subtitle,
  cards,
  selectableFilter,
  onSelectCard,
  onInspectCard,
  onClose,
}) => {
  return (
    <div className="wl-modal-backdrop" onClick={onClose}>
      <div className="wl-modal wl-modal--wide" onClick={(e) => e.stopPropagation()}>
        <div className="wl-modal__header">
          <div>
            <h2>{title}</h2>
            {subtitle && <p className="wl-modal__sub">{subtitle}</p>}
          </div>
          <button type="button" className="wl-icon-close" onClick={onClose}>
            <X size={20} />
          </button>
        </div>

        <div className="wl-deck-grid">
          {cards.length === 0 ? (
            <div className="wl-empty-hint">此处暂无卡牌</div>
          ) : (
            cards.map((card) => {
              const allowed = selectableFilter ? selectableFilter(card) : true;
              return (
                <CardComponent
                  key={card.uid}
                  card={card}
                  compact
                  disabled={Boolean(onSelectCard && !allowed)}
                  disabledReason={onSelectCard && !allowed ? '不可选择' : null}
                  onClick={
                    onSelectCard && allowed ? () => onSelectCard(card) : undefined
                  }
                  onInspect={onInspectCard ? () => onInspectCard(card.id) : undefined}
                />
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
