import { GAME_CONSTANTS } from '../data/constants';
import { REWARDABLE_CARDS } from '../data/cards';
import { RELIC_CATALOG } from '../data/relics';
import { SeededRNG } from './rng';
import type { CardRarity, ShopState } from './types';

function priceForCardRarity(rarity: CardRarity, rng: SeededRNG): number {
  switch (rarity) {
    case 'common':
      return rng.int(45, 55);
    case 'uncommon':
      return rng.int(70, 88);
    case 'rare':
      return rng.int(130, 155);
    default:
      return 50;
  }
}

/**
 * 生成废土小贩商店库存：
 * - 子弹单价：12$ ~ 18$ 随机
 * - 子弹库存：10 ~ 20 发随机
 * - 同时提供 5 张废土卡牌、2 个未拥有遗物与 1 次删牌服务
 */
export function generateShopState(
  seed: number,
  ownedRelicIds: string[],
  cardRemoveCount: number,
): ShopState {
  const rng = new SeededRNG(seed);

  const bulletPrice = rng.int(GAME_CONSTANTS.BULLET_PRICE_MIN, GAME_CONSTANTS.BULLET_PRICE_MAX);
  const bulletStock = rng.int(GAME_CONSTANTS.BULLET_STOCK_MIN, GAME_CONSTANTS.BULLET_STOCK_MAX);

  const pickedCards = rng.shuffle(REWARDABLE_CARDS).slice(0, 5);
  const cards = pickedCards.map((card, idx) => ({
    id: `shop_card_${idx}_${card.id}`,
    card,
    price: priceForCardRarity(card.rarity, rng),
    sold: false,
  }));

  const unownedRelics = RELIC_CATALOG.filter((r) => !ownedRelicIds.includes(r.id));
  const pickedRelics = rng.shuffle(unownedRelics).slice(0, 2);
  const relics = pickedRelics.map((relic, idx) => ({
    id: `shop_relic_${idx}_${relic.id}`,
    relic,
    price: relic.rarity === 'rare' ? rng.int(220, 250) : rng.int(135, 175),
    sold: false,
  }));

  const removeCost =
    GAME_CONSTANTS.SHOP_CARD_REMOVE_BASE_COST +
    cardRemoveCount * GAME_CONSTANTS.SHOP_CARD_REMOVE_STEP;

  return {
    bulletPrice,
    bulletStock,
    bulletMaxStock: bulletStock,
    cards,
    relics,
    removeCost,
    removeUsed: false,
  };
}
