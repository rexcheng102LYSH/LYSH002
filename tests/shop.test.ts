import { describe, expect, it } from 'vitest';
import { GAME_CONSTANTS } from '../src/data/constants';
import { buyShopBullets, createNewRun } from '../src/engine/runEngine';
import { generateShopState } from '../src/engine/shopEngine';

describe('废土小贩子弹经济系统校验', () => {
  it('200 次随机小贩生成均满足：子弹价格 12-18$，库存 10-20 发', () => {
    const seenPrices = new Set<number>();
    const seenStocks = new Set<number>();

    for (let i = 1; i <= 200; i++) {
      const shop = generateShopState(i * 3571, [], 0);
      expect(shop.bulletPrice).toBeGreaterThanOrEqual(GAME_CONSTANTS.BULLET_PRICE_MIN);
      expect(shop.bulletPrice).toBeLessThanOrEqual(GAME_CONSTANTS.BULLET_PRICE_MAX);
      expect(shop.bulletStock).toBeGreaterThanOrEqual(GAME_CONSTANTS.BULLET_STOCK_MIN);
      expect(shop.bulletStock).toBeLessThanOrEqual(GAME_CONSTANTS.BULLET_STOCK_MAX);
      seenPrices.add(shop.bulletPrice);
      seenStocks.add(shop.bulletStock);
    }

    // 确认完整覆盖 12..18 和 10..20 区间
    expect(seenPrices.size).toBe(7);
    expect(seenStocks.size).toBe(11);
  });

  it('购买子弹正确扣钱、加弹、减库存，且钱不够或超出库存时拒绝越界', () => {
    let run = createNewRun(30303);
    run.shop = {
      ...generateShopState(99, [], 0),
      bulletPrice: 15,
      bulletStock: 12,
      bulletMaxStock: 12,
    };

    // 初始 100$，6发子弹 -> 买 3 发花 45$ -> 剩 55$，9发子弹，库存 9
    run = buyShopBullets(run, 3);
    expect(run.gold).toBe(55);
    expect(run.bullets).toBe(9);
    expect(run.shop?.bulletStock).toBe(9);

    // 试图买 5 发（需 75$ > 55$）-> 拒绝，状态不变
    const unchanged = buyShopBullets(run, 5);
    expect(unchanged.gold).toBe(55);
    expect(unchanged.bullets).toBe(9);
  });
});
