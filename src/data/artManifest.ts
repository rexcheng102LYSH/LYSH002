/**
 * Nano Banana 美术资产映射清单
 * 将 Nano Banana 生成的图片放入 public/assets/art/ 即可热替换生效；
 * 未生成图片的占位卡牌自动回退到程序化废土矢量插画，零报错。
 */
export interface ArtAssetSpec {
  id: string;
  src: string;
  nanoBananaPrompt: string;
}

export const ART_MANIFEST: Record<string, ArtAssetSpec> = {
  hero_gunslinger: {
    id: 'hero_gunslinger',
    src: './assets/art/hero_gunslinger.jpg',
    nanoBananaPrompt:
      'Post-apocalyptic female gunslinger wearing vintage tattered cowboy hat and black face mask, wielding antique Colt revolver, dark western comic-ink painterly oil style',
  },
  companion_alaskan: {
    id: 'companion_alaskan',
    src: './assets/art/companion_alaskan.jpg',
    nanoBananaPrompt:
      'Fierce battle-scarred Alaskan Malamute guard dog snarling in wasteland dust, spiked collar, amber eyes, gritty western comic-ink painterly style',
  },
  card_buttstock_strike: {
    id: 'card_buttstock_strike',
    src: './assets/art/card_buttstock_strike.jpg',
    nanoBananaPrompt:
      'Close-up gloved hand smashing heavy wooden antique Colt revolver grip with dust impact shockwave, dark wasteland oil illustration',
  },
  card_elbow_block: {
    id: 'card_elbow_block',
    src: './assets/art/card_elbow_block.jpg',
    nanoBananaPrompt:
      'Dusty leather forearm with bolted iron elbow guard deflecting raider blade sparks in sandstorm, dark wasteland oil illustration',
  },
  card_fire_shot: {
    id: 'card_fire_shot',
    src: './assets/art/card_fire_shot.jpg',
    nanoBananaPrompt:
      'Antique engraved Colt revolver firing blinding amber-orange muzzle flash with brass glint and gunsmoke, dark western oil illustration',
  },
  card_hound_bite: {
    id: 'card_hound_bite',
    src: './assets/art/card_hound_bite.jpg',
    nanoBananaPrompt:
      'Fierce scarred Alaskan Malamute lunging with razor fangs glowing amber, tearing through wasteland armor, dark graphic novel style',
  },
};

export function getArtUrl(artId: string): string | null {
  return ART_MANIFEST[artId]?.src ?? null;
}
