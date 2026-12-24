/**
 * 图鉴术语表：只“说明”引擎里已经存在的规则，不新增任何玩法。
 * 所有数值都从 GAME_CONSTANTS 实时读取，策划改常量后术语说明自动同步。
 */
import { GAME_CONSTANTS as K } from '../data/constants';

export type GlossaryCategory = '卡牌关键词' | '状态' | '资源' | '核心机制';

export interface GlossaryTerm {
  id: string;
  name: string;
  /** 在文本里出现时可识别的写法 */
  aliases: string[];
  category: GlossaryCategory;
  text: string;
}

export function getGlossary(): GlossaryTerm[] {
  return [
    {
      id: 'innate',
      name: '固有',
      aliases: ['固有'],
      category: '卡牌关键词',
      text: '战斗开始时必定出现在起手手牌中。',
    },
    {
      id: 'retain',
      name: '保留',
      aliases: ['保留'],
      category: '卡牌关键词',
      text: '回合结束时不会被弃置，继续留在手牌中。',
    },
    {
      id: 'return_to_hand',
      name: '回手',
      aliases: ['立刻回到手牌'],
      category: '卡牌关键词',
      text: '打出后不进入弃牌堆，立刻回到手牌（手牌已满时改为进入弃牌堆）。',
    },
    {
      id: 'exhaust',
      name: '消耗',
      aliases: ['消耗。'],
      category: '卡牌关键词',
      text: '打出后移出本场战斗（进入消耗堆）。能力牌打出后同样移出本场战斗。',
    },
    {
      id: 'bullet',
      name: '子弹',
      aliases: ['【子弹】'],
      category: '资源',
      text: `跨战斗保留的消耗型资源。初始 ${K.STARTING_BULLETS} 发；废土小贩售价 ${K.BULLET_PRICE_MIN}–${K.BULLET_PRICE_MAX}$，库存 ${K.BULLET_STOCK_MIN}–${K.BULLET_STOCK_MAX} 发。子弹不足时无法打出耗弹牌。`,
    },
    {
      id: 'dog',
      name: '狗',
      aliases: ['【狗】'],
      category: '核心机制',
      text: `阿拉斯加（${K.DOG_MAX_HP} HP）。标注“需【狗】存活”的卡牌只有在它未被【击昏】时才能打出。`,
    },
    {
      id: 'stun',
      name: '击昏',
      aliases: ['【击昏】', '击昏'],
      category: '核心机制',
      text: '狗的生命被打空时进入击昏，该次攻击剩余的溢出伤害全部作废；此后的攻击直接打向女枪手。战斗胜利后狗恢复满血。',
    },
    {
      id: 'vulnerable',
      name: '易伤',
      aliases: ['易伤'],
      category: '状态',
      text: '受到的攻击伤害 ×1.5（向下取整）。每回合结束时减少 1 层。',
    },
    {
      id: 'weak',
      name: '虚弱',
      aliases: ['虚弱'],
      category: '状态',
      text: '造成的攻击伤害 ×0.75（向下取整）。每回合结束时减少 1 层。',
    },
    {
      id: 'strength',
      name: '力量',
      aliases: ['力量'],
      category: '状态',
      text: '每点力量使攻击的每一段伤害 +1，本场战斗内持续有效。',
    },
    {
      id: 'block',
      name: '格挡',
      aliases: ['格挡'],
      category: '核心机制',
      text: '抵挡即将受到的伤害，下个玩家回合开始时清零。狗存活时，格挡会优先替狗挡下攻击。',
    },
    {
      id: 'energy',
      name: '费用',
      aliases: [],
      category: '资源',
      text: `每回合恢复至 ${K.BASE_ENERGY_PER_TURN} 点，用于打出卡牌。`,
    },
    {
      id: 'hand',
      name: '手牌',
      aliases: [],
      category: '核心机制',
      text: `每回合摸 ${K.BASE_DRAW_PER_TURN} 张，手牌上限 ${K.MAX_HAND_SIZE} 张；抽牌堆为空时将弃牌堆洗回。`,
    },
  ];
}

/** 人犬承伤规则分步说明（引擎 resolveIncomingEnemyHit 的白话版） */
export const DAMAGE_RULE_STEPS: { title: string; text: string }[] = [
  { title: '伤害 ≤ 格挡', text: '攻击被女枪手的格挡完全吸收，人与狗都不受伤。' },
  { title: '伤害 > 格挡', text: '格挡先全部抵消，剩余伤害由阿拉斯加承受。' },
  { title: '剩余伤害 ≥ 狗当前生命', text: '狗被【击昏】，本次攻击溢出的伤害全部作废，不会转嫁给女枪手。' },
  { title: '狗已击昏', text: '之后的攻击（包括多段攻击的后续段）直接作用于女枪手的格挡和生命。' },
  { title: '战斗胜利', text: '阿拉斯加只是被击昏，战后自动恢复到满血。' },
];
