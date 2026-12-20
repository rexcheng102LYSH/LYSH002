import type { EnemyTemplate, EnemyTier } from '../engine/types';

export interface EncounterDefinition {
  id: string;
  name: string;
  tier: EnemyTier;
  enemyIds: string[];
  goldMin: number;
  goldMax: number;
}

export const ENEMY_TEMPLATES: Record<string, EnemyTemplate> = {
  // === 弱怪池（前 6 层 100% 刷新，1 次卡牌奖励） ===
  rust_scavenger: {
    id: 'rust_scavenger',
    name: '锈铁拾荒客',
    title: '废土流寇',
    tier: 'weak',
    maxHp: 38,
    artEmoji: '🪓',
    accentColor: '#b97a4b',
    pattern: [
      { type: 'attack', label: '生锈砍刀', damage: 8 },
      { type: 'attack_defend', label: '废铁盾击', damage: 6, block: 5 },
      { type: 'attack', label: '疯狂劈砍', damage: 11 },
    ],
  },
  rad_hyena: {
    id: 'rad_hyena',
    name: '辐射鬣狗',
    title: '变异野兽',
    tier: 'weak',
    maxHp: 32,
    artEmoji: '🐺',
    accentColor: '#9e8a48',
    pattern: [
      { type: 'attack', label: '腐骨撕咬', damage: 9 },
      { type: 'debuff', label: '毒雾咆哮', applyVulnerable: 1, block: 4 },
      { type: 'multi_attack', label: '连环扑击', damage: 5, hits: 2 },
    ],
  },
  scrap_sniper: {
    id: 'scrap_sniper',
    name: '土枪伏击手',
    title: '游荡枪手',
    tier: 'weak',
    maxHp: 35,
    artEmoji: '🎯',
    accentColor: '#8d6c59',
    pattern: [
      { type: 'defend', label: '架枪装填', block: 7 },
      { type: 'attack', label: '土制铅弹', damage: 14 },
    ],
  },

  // === 强怪池（6层后每层+8%，独立图标，2 次卡牌奖励） ===
  diesel_brute: {
    id: 'diesel_brute',
    name: '柴油重锤狂徒',
    title: '强袭暴徒',
    tier: 'strong',
    maxHp: 74,
    artEmoji: '⚒️',
    accentColor: '#d95b38',
    pattern: [
      { type: 'attack', label: '破甲重锤', damage: 16 },
      { type: 'buff', label: '灌注柴油', strengthGain: 3, block: 10 },
      { type: 'attack', label: '粉碎砸击', damage: 22 },
    ],
  },
  razor_houndmaster: {
    id: 'razor_houndmaster',
    name: '铁链猎人',
    title: '强袭捕手',
    tier: 'strong',
    maxHp: 64,
    artEmoji: '⛓️',
    accentColor: '#c94a38',
    pattern: [
      { type: 'multi_attack', label: '铁钩三连抽', damage: 6, hits: 3 },
      { type: 'attack_defend', label: '链盾防反', damage: 12, block: 12 },
      { type: 'debuff', label: '震慑铁网', applyWeak: 2, applyVulnerable: 1 },
    ],
  },
  ash_flamer: {
    id: 'ash_flamer',
    name: '焦土喷火兵',
    title: '强袭纵火者',
    tier: 'strong',
    maxHp: 68,
    artEmoji: '🔥',
    accentColor: '#e06b24',
    pattern: [
      { type: 'attack', label: '烈焰喷射', damage: 15 },
      { type: 'attack', label: '燃料爆燃', damage: 24 },
      { type: 'defend', label: '冷却加压', block: 14 },
    ],
  },

  // === 精英怪（7层起8%刷新，2 次卡牌奖励 + 1 遗物） ===
  iron_juggernaut: {
    id: 'iron_juggernaut',
    name: '铁甲屠夫·克朗',
    title: '废土精英',
    tier: 'elite',
    maxHp: 118,
    artEmoji: '👹',
    accentColor: '#ef4444',
    pattern: [
      { type: 'attack', label: '锯齿冲撞', damage: 18 },
      { type: 'buff', label: '狂暴过载', strengthGain: 3, block: 14 },
      { type: 'attack', label: '断头巨斧', damage: 34 },
      { type: 'multi_attack', label: '乱刃横扫', damage: 10, hits: 2 },
    ],
  },
  sandstorm_warden: {
    id: 'sandstorm_warden',
    name: '沙暴双枪鬼',
    title: '废土精英',
    tier: 'elite',
    maxHp: 105,
    artEmoji: '💀',
    accentColor: '#f97316',
    pattern: [
      { type: 'multi_attack', label: '双枪连射', damage: 9, hits: 3 },
      { type: 'attack_defend', label: '翻滚换弹', damage: 14, block: 16 },
      { type: 'attack', label: '穿心冷枪', damage: 32 },
    ],
  },

  // === 第 20 层最终 BOSS ===
  furnace_warlord: {
    id: 'furnace_warlord',
    name: '焚炉军阀·铁颚',
    title: '第一幕最终首领',
    tier: 'boss',
    maxHp: 240,
    artEmoji: '👑',
    accentColor: '#dc2626',
    pattern: [
      { type: 'attack_defend', label: '蒸汽重拳', damage: 18, block: 16 },
      { type: 'multi_attack', label: '转轮机炮扫射', damage: 9, hits: 3 },
      { type: 'buff', label: '锅炉满压', strengthGain: 4, block: 20 },
      { type: 'attack', label: '焚城重击（极度危险！）', damage: 46 },
    ],
  },
};

export const ENCOUNTERS: Record<EnemyTier, EncounterDefinition[]> = {
  weak: [
    { id: 'w1', name: '孤身拾荒客', tier: 'weak', enemyIds: ['rust_scavenger'], goldMin: 14, goldMax: 22 },
    { id: 'w2', name: '辐射鬣狗群', tier: 'weak', enemyIds: ['rad_hyena', 'rad_hyena'], goldMin: 16, goldMax: 24 },
    { id: 'w3', name: '荒野伏击小组', tier: 'weak', enemyIds: ['rust_scavenger', 'scrap_sniper'], goldMin: 18, goldMax: 26 },
  ],
  strong: [
    { id: 's1', name: '柴油重锤狂徒', tier: 'strong', enemyIds: ['diesel_brute'], goldMin: 26, goldMax: 38 },
    { id: 's2', name: '铁链猎人与鬣狗', tier: 'strong', enemyIds: ['razor_houndmaster', 'rad_hyena'], goldMin: 28, goldMax: 42 },
    { id: 's3', name: '焦土纵火队', tier: 'strong', enemyIds: ['ash_flamer', 'scrap_sniper'], goldMin: 30, goldMax: 44 },
  ],
  elite: [
    { id: 'e1', name: '铁甲屠夫·克朗', tier: 'elite', enemyIds: ['iron_juggernaut'], goldMin: 40, goldMax: 58 },
    { id: 'e2', name: '沙暴双枪鬼', tier: 'elite', enemyIds: ['sandstorm_warden'], goldMin: 42, goldMax: 60 },
  ],
  boss: [
    { id: 'b1', name: '焚炉军阀·铁颚', tier: 'boss', enemyIds: ['furnace_warlord'], goldMin: 100, goldMax: 100 },
  ],
};
