import type { WastelandEvent } from '../engine/types';
import { createCardInstance } from './cards';

export const WASTELAND_EVENTS: WastelandEvent[] = [
  {
    id: 'abandoned_armory',
    title: '沙埋军火箱',
    subtitle: '未知遭遇 · 废土遗迹',
    narrative:
      '阿拉斯加突然在干涸河床旁狂吠并刨开沙砾——半截军绿色金属弹药箱露出地面，但锁扣缠着老化的触发线。',
    choices: [
      {
        id: 'pry_carefully',
        label: '徒手拆线开箱',
        hint: '失去 10 点生命，获得 4 发【子弹】与 35$',
        resolve: (run) => ({
          run: {
            ...run,
            hp: Math.max(1, run.hp - 10),
            bullets: run.bullets + 4,
            gold: run.gold + 35,
          },
          outcomeText: '锈蚀弹簧崩伤了你的手腕（-10 HP），但箱内躺着 4 发保存完好的 .45 口径柯尔特子弹和 35$ 钞票！',
        }),
      },
      {
        id: 'dog_drag',
        label: '让阿拉斯加拖出散落弹壳',
        hint: '无伤获得 2 发【子弹】',
        resolve: (run) => ({
          run: {
            ...run,
            bullets: run.bullets + 2,
          },
          outcomeText: '阿拉斯加灵巧地避开绊线，从侧缝叼出了 2 发黄铜子弹。',
        }),
      },
      {
        id: 'leave',
        label: '保持警惕离开',
        hint: '无变化',
        resolve: (run) => ({
          run,
          outcomeText: '废土上越诱人的箱子越致命。你压了压破旧牛仔帽，继续赶路。',
        }),
      },
    ],
  },
  {
    id: 'drifting_gunsmith',
    title: '瞎眼枪匠的铁皮棚',
    subtitle: '未知遭遇 · 荒野交易',
    narrative:
      '一位戴着焊工护目镜的老人靠声音辨认出你腰间的古老柯尔特：“好家伙，战前的真家伙……给钱我就帮你打磨撞针，或者把烂铜换点现钱。”',
    choices: [
      {
        id: 'buy_ammo_bundle',
        label: '40$ 购买手工复装弹（3发）',
        hint: '消耗 40$，获得 3 发【子弹】',
        disabledReason: (run) => (run.gold < 40 ? '现金不足 40$' : null),
        resolve: (run) => ({
          run: {
            ...run,
            gold: run.gold - 40,
            bullets: run.bullets + 3,
          },
          outcomeText: '老人熟练地递来三发擦得发亮的复装子弹，比普通小贩划算得多。',
        }),
      },
      {
        id: 'learn_deadeye',
        label: '65$ 讨教拔枪秘技',
        hint: '消耗 65$，将 1 张稀有牌【死亡之眼】加入牌库',
        disabledReason: (run) => (run.gold < 65 ? '现金不足 65$' : null),
        resolve: (run) => ({
          run: {
            ...run,
            gold: run.gold - 65,
            deck: [...run.deck, createCardInstance('deadeye_execution')],
          },
          outcomeText: '老人演示了一招反手压锤拔枪，你习得了稀有卡牌【死亡之眼】！',
        }),
      },
      {
        id: 'rest_shelter',
        label: '借宿片刻整理装备',
        hint: '恢复 18 点生命值',
        resolve: (run) => ({
          run: {
            ...run,
            hp: Math.min(run.maxHp, run.hp + 18),
          },
          outcomeText: '你在铁皮棚里躲过了一波沙尘暴，伤口略微好转（+18 HP）。',
        }),
      },
    ],
  },
  {
    id: 'stray_caravan',
    title: '倾覆的商队残骸',
    subtitle: '未知遭遇 · 公路残骸',
    narrative:
      '一辆防爆卡车翻倒在公路旁，车厢散发着火药与罐头的味道。远处沙丘隐约传来掠夺者的引擎轰鸣。',
    choices: [
      {
        id: 'loot_cash',
        label: '搜刮保险箱',
        hint: '获得 60$，但仓促撤离失去 8 点生命',
        resolve: (run) => ({
          run: {
            ...run,
            gold: run.gold + 60,
            hp: Math.max(1, run.hp - 8),
          },
          outcomeText: '你撬开变形的保险箱卷走 60$，撤离时被流弹擦伤手臂（-8 HP）。',
        }),
      },
      {
        id: 'feed_hound',
        label: '拿走军用肉罐头喂狗',
        hint: '获得【熏肉干】加入牌库，并恢复 12 点生命',
        resolve: (run) => ({
          run: {
            ...run,
            hp: Math.min(run.maxHp, run.hp + 12),
            deck: [...run.deck, createCardInstance('meat_jerky')],
          },
          outcomeText: '阿拉斯加大口吞下牛肉罐头，精神抖擞！获得【熏肉干】并恢复 12 HP。',
        }),
      },
    ],
  },
];
