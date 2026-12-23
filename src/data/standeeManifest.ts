/**
 * 2.5D 战损立牌清单与沙盘站位配置表（数据驱动）
 *
 * 透明立绘资产约定：
 * - 将透明底 PNG 放入 public/assets/standees/<actorId>.png 即可零代码热替换并自动挤出 3D 轮廓厚度；
 * - 未放入透明 PNG 时：
 *   - 角色/伙伴优先使用 public/assets/art/<id>.jpg 自动降级为铆钉废土铁牌；
 *   - 所有怪物均由 fallbackStandeeTexture.ts 实时绘制高对比度废土通缉剪影透明立牌（彻底消灭 Emoji！）。
 */
import { getArtUrl } from './artManifest';

export type StandeeRole = 'hero' | 'dog' | 'enemy';
export type StandeeBaseStyle = 'brass' | 'iron' | 'elite' | 'boss';

export type StandeeSilhouetteKind =
  | 'gunslinger'
  | 'alaskan'
  | 'rust_scavenger'
  | 'rad_hyena'
  | 'scrap_sniper'
  | 'diesel_brute'
  | 'razor_houndmaster'
  | 'ash_flamer'
  | 'iron_juggernaut'
  | 'sandstorm_warden'
  | 'furnace_warlord';

export interface StandeeVisualSpec {
  id: string;
  label: string;
  role: StandeeRole;
  /** 优先尝试加载的透明 PNG 立牌路径（相对路径，100% 兼容 Electron file://） */
  standeePngUrl: string;
  /** 无透明 PNG 时的现成 JPG 原画回退（null 则使用程序化透明剪影立牌） */
  fallbackArtUrl: string | null;
  /** 立牌在 3D 沙盘中的高度（世界单位） */
  height: number;
  /** 立牌宽高比 */
  aspect: number;
  /** 铸铁底座半径 */
  baseRadius: number;
  /** 底座金属样式 */
  baseStyle: StandeeBaseStyle;
  /** 主题强调色 */
  accentColor: string;
  /** 程序化废土剪影类型 */
  silhouetteKind: StandeeSilhouetteKind;
  /** 角色默认朝向（+1 朝右，-1 朝左） */
  facing: 1 | -1;
  /** 枪口世界发射相对偏移（相对立牌中心底部） */
  muzzleLocalOffset?: { x: number; y: number; z: number };
}

export interface FormationSlot {
  x: number;
  y: number;
  z: number;
  rotY: number;
}

export const ALLY_SLOTS: Record<'hero' | 'dog', FormationSlot> = {
  hero: { x: -3.75, y: 0, z: -0.35, rotY: 0.16 },
  dog: { x: -2.05, y: 0, z: 0.55, rotY: 0.18 },
};

export function getEnemyFormationSlots(count: number): FormationSlot[] {
  if (count <= 1) {
    return [{ x: 2.85, y: 0, z: 0.05, rotY: -0.16 }];
  }
  if (count === 2) {
    return [
      { x: 2.05, y: 0, z: 0.58, rotY: -0.18 },
      { x: 4.15, y: 0, z: -0.45, rotY: -0.15 },
    ];
  }
  if (count === 3) {
    return [
      { x: 1.7, y: 0, z: 0.72, rotY: -0.2 },
      { x: 3.25, y: 0, z: 0.02, rotY: -0.16 },
      { x: 4.75, y: 0, z: -0.62, rotY: -0.13 },
    ];
  }
  // 4+ 敌扩展兜底排布
  const slots: FormationSlot[] = [];
  for (let i = 0; i < count; i++) {
    const t = count > 1 ? i / (count - 1) : 0.5;
    slots.push({
      x: 1.55 + t * 3.4,
      y: 0,
      z: 0.78 - t * 1.45,
      rotY: -0.19 + t * 0.06,
    });
  }
  return slots;
}

export const STANDEE_MANIFEST: Record<string, StandeeVisualSpec> = {
  hero_gunslinger: {
    id: 'hero_gunslinger',
    label: '荒原女枪手',
    role: 'hero',
    standeePngUrl: './assets/standees/hero_gunslinger.png',
    fallbackArtUrl: getArtUrl('hero_gunslinger'),
    height: 2.35,
    aspect: 0.76,
    baseRadius: 0.88,
    baseStyle: 'brass',
    accentColor: '#e5a95c',
    silhouetteKind: 'gunslinger',
    facing: 1,
    muzzleLocalOffset: { x: 0.78, y: 1.38, z: 0.14 },
  },
  companion_alaskan: {
    id: 'companion_alaskan',
    label: '凶恶阿拉斯加',
    role: 'dog',
    standeePngUrl: './assets/standees/companion_alaskan.png',
    fallbackArtUrl: getArtUrl('companion_alaskan'),
    height: 1.45,
    aspect: 1.0,
    baseRadius: 0.72,
    baseStyle: 'brass',
    accentColor: '#f59e0b',
    silhouetteKind: 'alaskan',
    facing: 1,
  },

  // === 弱怪池 ===
  rust_scavenger: {
    id: 'rust_scavenger',
    label: '锈铁拾荒客',
    role: 'enemy',
    standeePngUrl: './assets/standees/rust_scavenger.png',
    fallbackArtUrl: null,
    height: 2.15,
    aspect: 0.82,
    baseRadius: 0.82,
    baseStyle: 'iron',
    accentColor: '#b97a4b',
    silhouetteKind: 'rust_scavenger',
    facing: -1,
  },
  rad_hyena: {
    id: 'rad_hyena',
    label: '辐射鬣狗',
    role: 'enemy',
    standeePngUrl: './assets/standees/rad_hyena.png',
    fallbackArtUrl: null,
    height: 1.72,
    aspect: 1.02,
    baseRadius: 0.76,
    baseStyle: 'iron',
    accentColor: '#9e8a48',
    silhouetteKind: 'rad_hyena',
    facing: -1,
  },
  scrap_sniper: {
    id: 'scrap_sniper',
    label: '土枪伏击手',
    role: 'enemy',
    standeePngUrl: './assets/standees/scrap_sniper.png',
    fallbackArtUrl: null,
    height: 2.22,
    aspect: 0.85,
    baseRadius: 0.82,
    baseStyle: 'iron',
    accentColor: '#8d6c59',
    silhouetteKind: 'scrap_sniper',
    facing: -1,
  },

  // === 强怪池 ===
  diesel_brute: {
    id: 'diesel_brute',
    label: '柴油重锤狂徒',
    role: 'enemy',
    standeePngUrl: './assets/standees/diesel_brute.png',
    fallbackArtUrl: null,
    height: 2.52,
    aspect: 0.88,
    baseRadius: 0.96,
    baseStyle: 'iron',
    accentColor: '#d95b38',
    silhouetteKind: 'diesel_brute',
    facing: -1,
  },
  razor_houndmaster: {
    id: 'razor_houndmaster',
    label: '铁链猎人',
    role: 'enemy',
    standeePngUrl: './assets/standees/razor_houndmaster.png',
    fallbackArtUrl: null,
    height: 2.38,
    aspect: 0.86,
    baseRadius: 0.9,
    baseStyle: 'iron',
    accentColor: '#c94a38',
    silhouetteKind: 'razor_houndmaster',
    facing: -1,
  },
  ash_flamer: {
    id: 'ash_flamer',
    label: '焦土喷火兵',
    role: 'enemy',
    standeePngUrl: './assets/standees/ash_flamer.png',
    fallbackArtUrl: null,
    height: 2.42,
    aspect: 0.88,
    baseRadius: 0.92,
    baseStyle: 'iron',
    accentColor: '#e06b24',
    silhouetteKind: 'ash_flamer',
    facing: -1,
  },

  // === 精英怪 ===
  iron_juggernaut: {
    id: 'iron_juggernaut',
    label: '铁甲屠夫·克朗',
    role: 'enemy',
    standeePngUrl: './assets/standees/iron_juggernaut.png',
    fallbackArtUrl: null,
    height: 2.82,
    aspect: 0.9,
    baseRadius: 1.06,
    baseStyle: 'elite',
    accentColor: '#ef4444',
    silhouetteKind: 'iron_juggernaut',
    facing: -1,
  },
  sandstorm_warden: {
    id: 'sandstorm_warden',
    label: '沙暴双枪鬼',
    role: 'enemy',
    standeePngUrl: './assets/standees/sandstorm_warden.png',
    fallbackArtUrl: null,
    height: 2.68,
    aspect: 0.86,
    baseRadius: 1.0,
    baseStyle: 'elite',
    accentColor: '#f97316',
    silhouetteKind: 'sandstorm_warden',
    facing: -1,
  },

  // === 第 20 层最终 BOSS ===
  furnace_warlord: {
    id: 'furnace_warlord',
    label: '焚炉军阀·铁颚',
    role: 'enemy',
    standeePngUrl: './assets/standees/furnace_warlord.png',
    fallbackArtUrl: null,
    height: 3.3,
    aspect: 0.92,
    baseRadius: 1.24,
    baseStyle: 'boss',
    accentColor: '#dc2626',
    silhouetteKind: 'furnace_warlord',
    facing: -1,
  },
};

export function getStandeeSpec(actorId: string, fallbackAccent = '#c97942'): StandeeVisualSpec {
  const existing = STANDEE_MANIFEST[actorId];
  if (existing) return existing;

  return {
    id: actorId,
    label: actorId,
    role: 'enemy',
    standeePngUrl: `./assets/standees/${actorId}.png`,
    fallbackArtUrl: null,
    height: 2.2,
    aspect: 0.84,
    baseRadius: 0.86,
    baseStyle: 'iron',
    accentColor: fallbackAccent,
    silhouetteKind: 'rust_scavenger',
    facing: -1,
  };
}
