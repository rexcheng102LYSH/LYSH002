export type CardType = 'attack' | 'skill' | 'power';
export type CardRarity = 'starter' | 'common' | 'uncommon' | 'rare';
export type CardTarget = 'single_enemy' | 'all_enemies' | 'self';

export interface CardDefinition {
  id: string;
  name: string;
  englishName: string;
  cost: number;
  type: CardType;
  rarity: CardRarity;
  target: CardTarget;
  description: string;
  artId?: string;

  // 核心数值效果
  damage?: number;
  hits?: number;
  block?: number;
  draw?: number;
  gainEnergy?: number;
  gainBullets?: number;
  healDog?: number;
  applyVulnerable?: number;
  applyWeak?: number;
  gainStrength?: number;

  // 关键词与打出条件
  innate?: boolean; // 固有：首回合必抽到手牌
  retain?: boolean; // 保留：回合结束不弃置
  returnToHand?: boolean; // 打出后不进入弃牌堆，立刻回到手牌
  exhaust?: boolean; // 消耗：打出后移出本场战斗
  bulletCost?: number; // 消耗【子弹】数量
  requiresDogAlive?: boolean; // 需【狗】存活在场才可打出
  bonusDamageIfDogAlive?: number; // 狗存活时额外伤害
  upgraded?: boolean;
  upgradeDelta?: {
    cost?: number;
    damage?: number;
    block?: number;
    draw?: number;
    applyVulnerable?: number;
    applyWeak?: number;
    gainStrength?: number;
    healDog?: number;
    returnToHand?: boolean;
    description?: string;
  };
}

export interface CardInstance extends CardDefinition {
  uid: string;
}

export type MapNodeType =
  | 'weak_enemy'
  | 'strong_enemy'
  | 'elite'
  | 'campfire'
  | 'merchant'
  | 'event'
  | 'boss';

export interface MapNode {
  id: string;
  floor: number; // 1..20
  col: number; // 0..6
  type: MapNodeType;
  nextIds: string[];
  prevIds: string[];
  visited: boolean;
}

export interface GameMap {
  seed: number;
  nodes: Record<string, MapNode>;
  floors: string[][]; // index 0 = floor 1 ... index 19 = floor 20 (boss)
  stats: {
    nonBossCount: number;
    countsByType: Record<MapNodeType, number>;
  };
}

export type EnemyTier = 'weak' | 'strong' | 'elite' | 'boss';

export interface EnemyIntent {
  type: 'attack' | 'multi_attack' | 'defend' | 'attack_defend' | 'buff' | 'debuff';
  label: string;
  damage?: number;
  hits?: number;
  block?: number;
  strengthGain?: number;
  applyVulnerable?: number;
  applyWeak?: number;
}

export interface EnemyTemplate {
  id: string;
  name: string;
  title: string;
  tier: EnemyTier;
  maxHp: number;
  artEmoji: string;
  accentColor: string;
  pattern: EnemyIntent[];
}

export interface EnemyInstance {
  uid: string;
  templateId: string;
  name: string;
  title: string;
  tier: EnemyTier;
  hp: number;
  maxHp: number;
  block: number;
  strength: number;
  vulnerable: number;
  weak: number;
  artEmoji: string;
  accentColor: string;
  patternIndex: number;
  intent: EnemyIntent;
}

export interface RelicDefinition {
  id: string;
  name: string;
  rarity: 'starter' | 'common' | 'uncommon' | 'rare' | 'boss';
  description: string;
  icon: string;
  effect:
  | { kind: 'combat_start_block'; amount: number }
  | { kind: 'combat_start_strength'; amount: number }
  | { kind: 'combat_start_draw'; amount: number }
  | { kind: 'combat_start_bullets'; amount: number }
  | { kind: 'post_combat_heal'; amount: number }
  | { kind: 'dog_max_hp_bonus'; amount: number }
  | { kind: 'bullet_damage_bonus'; amount: number }
  | { kind: 'dog_bite_bonus'; amount: number }
  | { kind: 'gold_reward_bonus'; percent: number };
}

export type CombatEvent =
  | {
      type: 'card_played';
      cardName: string;
      detail: string;
      cardId?: string;
      cardType?: CardType;
      isBullet?: boolean;
      isDogAttack?: boolean;
      blockGain?: number;
      targetEnemyUid?: string | null;
    }
  | {
      type: 'enemy_damaged';
      enemyUid: string;
      enemyName: string;
      damage: number;
      blocked: number;
      cardId?: string;
      isBullet?: boolean;
      isDogAttack?: boolean;
      killed?: boolean;
      enemyHpAfter?: number;
      hitIndex?: number;
    }
  | {
      type: 'enemy_action';
      enemyUid: string;
      enemyName: string;
      intentType: EnemyIntent['type'];
      label: string;
      blockGain?: number;
      strengthGain?: number;
      appliedVulnerable?: number;
      appliedWeak?: number;
    }
  | {
      type: 'block_absorb';
      target: 'player';
      absorbed: number;
      enemyName: string;
      enemyUid?: string;
    }
  | {
      type: 'dog_damaged';
      absorbed: number;
      damage: number;
      dogHpAfter: number;
      enemyName: string;
      enemyUid?: string;
    }
  | {
      type: 'dog_stunned';
      absorbed: number;
      damage: number;
      overflowNegated: number;
      enemyName: string;
      enemyUid?: string;
    }
  | {
      type: 'player_damaged';
      absorbed: number;
      damage: number;
      playerHpAfter: number;
      enemyName: string;
      enemyUid?: string;
    }
  | { type: 'info'; text: string };

export interface CombatEntryMeta {
  encounterTier: EnemyTier;
  encounterName: string;
  enemyTemplateIds: string[];
  combatSeed: number;
}

export interface CombatState {
  encounterTier: EnemyTier;
  encounterName: string;
  turn: number;
  phase: 'player' | 'victory' | 'defeat';

  playerHp: number;
  playerMaxHp: number;
  playerBlock: number;
  playerStrength: number;
  playerVulnerable: number;
  playerWeak: number;

  dogHp: number;
  dogMaxHp: number;
  dogStunned: boolean;

  energy: number;
  maxEnergy: number;
  bullets: number;

  drawPile: CardInstance[];
  hand: CardInstance[];
  discardPile: CardInstance[];
  exhaustPile: CardInstance[];

  enemies: EnemyInstance[];
  relicIds: string[];
  logs: string[];
  lastEvents: CombatEvent[];
}

export interface CardRewardOffer {
  id: string;
  claimed: boolean;
  cards: CardDefinition[];
}

export interface RewardState {
  sourceTier: EnemyTier;
  gold: number;
  goldClaimed: boolean;
  cardOffers: CardRewardOffer[]; // 弱怪=1次, 强怪=2次, 精英=2次
  relicOffer: RelicDefinition | null; // 精英=1个遗物
  relicClaimed: boolean;
}

export interface ShopCardItem {
  id: string;
  card: CardDefinition;
  price: number;
  sold: boolean;
}

export interface ShopRelicItem {
  id: string;
  relic: RelicDefinition;
  price: number;
  sold: boolean;
}

export interface ShopState {
  bulletPrice: number; // 12..18$
  bulletStock: number; // 10..20发
  bulletMaxStock: number;
  cards: ShopCardItem[];
  relics: ShopRelicItem[];
  removeCost: number;
  removeUsed: boolean;
}

export interface EventChoice {
  id: string;
  label: string;
  hint: string;
  disabledReason?: (run: RunState) => string | null;
  resolve: (run: RunState) => { run: RunState; outcomeText: string };
}

export interface WastelandEvent {
  id: string;
  title: string;
  subtitle: string;
  narrative: string;
  choices: EventChoice[];
}

export type RunScreen =
  | 'title'
  | 'map'
  | 'combat'
  | 'reward'
  | 'shop'
  | 'campfire'
  | 'event'
  | 'victory'
  | 'defeat';

export interface RunState {
  seed: number;
  rngCalls: number;
  screen: RunScreen;

  // 角色与阿拉斯加状态
  heroName: string;
  dogName: string;
  hp: number;
  maxHp: number;
  dogHp: number;
  dogMaxHp: number;
  gold: number;
  bullets: number;

  // 牌库与遗物
  deck: CardInstance[];
  relics: RelicDefinition[];
  cardRemoveCount: number;

  // 地图进度
  map: GameMap;
  currentNodeId: string | null;
  currentFloor: number;

  // 当前子场景状态
  combat: CombatState | null;
  combatEntry: CombatEntryMeta | null;
  reward: RewardState | null;
  shop: ShopState | null;
  activeEvent: WastelandEvent | null;
  eventOutcome: string | null;
  campfireDone: boolean;

  // 统计
  stats: {
    combatsWon: number;
    elitesDefeated: number;
    bulletsFired: number;
    dogStunCount: number;
    overflowDamageNegated: number;
  };
}
