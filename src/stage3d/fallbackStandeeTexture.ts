/**
 * 程序化废土通缉剪影 / 战损铁牌透明立牌贴图生成器
 *
 * 作用：
 * - 第一天即 100% 消灭战斗舞台中的 Emoji；
 * - 在离屏 512x640 透明画布上绘制带有粗西部漫画墨线、做旧牛皮纸纹、金属铆钉与专属武器/兽首剪影的轮廓立牌；
 * - 输出自带清晰 Alpha 通道边界，直接交由 standeeGeometry.ts 自动挤出不规则 3D 立体厚度立牌；
 * - 日后只需往 public/assets/standees/<id>.png 放入透明 PNG 即可零代码热替换！
 */
import type { StandeeVisualSpec } from '../data/standeeManifest';

const TEX_W = 512;
const TEX_H = 640;

function seededNoise(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hashString(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * 绘制不规则手工剪裁的立体纸/铁立牌背板轮廓路径
 */
function traceCutoutSilhouette(
  ctx: CanvasRenderingContext2D,
  kind: StandeeVisualSpec['silhouetteKind'],
): void {
  ctx.beginPath();
  switch (kind) {
    case 'rad_hyena':
      // 低伏冲锋野兽不规则剪影（带尖耳、背棘、低伏四爪）
      ctx.moveTo(76, 616);
      ctx.lineTo(54, 490);
      ctx.lineTo(42, 368);
      ctx.lineTo(86, 265);
      ctx.lineTo(76, 178);
      ctx.lineTo(132, 224);
      ctx.lineTo(174, 152);
      ctx.lineTo(220, 212);
      ctx.lineTo(290, 198);
      ctx.lineTo(356, 232);
      ctx.lineTo(426, 276);
      ctx.lineTo(466, 364);
      ctx.lineTo(448, 502);
      ctx.lineTo(432, 616);
      break;

    case 'diesel_brute':
      // 巨肩重锤狂徒剪影（高耸排气管 + 巨型右锤头）
      ctx.moveTo(96, 616);
      ctx.lineTo(74, 420);
      ctx.lineTo(44, 240);
      ctx.lineTo(82, 134);
      ctx.lineTo(154, 114);
      ctx.lineTo(192, 62);
      ctx.lineTo(298, 56);
      ctx.lineTo(356, 98);
      ctx.lineTo(382, 52);
      ctx.lineTo(448, 72);
      ctx.lineTo(464, 186);
      ctx.lineTo(434, 342);
      ctx.lineTo(422, 616);
      break;

    case 'iron_juggernaut':
      // 双角重甲屠夫剪影（巨角头盔 + 锯齿巨斧轮廓）
      ctx.moveTo(86, 616);
      ctx.lineTo(64, 370);
      ctx.lineTo(36, 198);
      ctx.lineTo(108, 128);
      ctx.lineTo(138, 42);
      ctx.lineTo(194, 92);
      ctx.lineTo(256, 64);
      ctx.lineTo(318, 92);
      ctx.lineTo(372, 42);
      ctx.lineTo(404, 132);
      ctx.lineTo(468, 224);
      ctx.lineTo(442, 420);
      ctx.lineTo(426, 616);
      break;

    case 'furnace_warlord':
      // 第 20 层焚炉军阀巨型剪影（双烟囱 + 锯齿铁冠 + 重型机炮肩甲）
      ctx.moveTo(68, 616);
      ctx.lineTo(48, 390);
      ctx.lineTo(28, 210);
      ctx.lineTo(74, 124);
      ctx.lineTo(94, 36);
      ctx.lineTo(148, 36);
      ctx.lineTo(168, 96);
      ctx.lineTo(212, 48);
      ctx.lineTo(256, 76);
      ctx.lineTo(300, 48);
      ctx.lineTo(344, 96);
      ctx.lineTo(364, 36);
      ctx.lineTo(418, 36);
      ctx.lineTo(438, 124);
      ctx.lineTo(484, 214);
      ctx.lineTo(462, 405);
      ctx.lineTo(444, 616);
      break;

    case 'sandstorm_warden':
      // 宽檐帽风衣双枪鬼剪影
      ctx.moveTo(96, 616);
      ctx.lineTo(76, 420);
      ctx.lineTo(54, 254);
      ctx.lineTo(132, 188);
      ctx.lineTo(84, 132);
      ctx.lineTo(176, 98);
      ctx.lineTo(214, 48);
      ctx.lineTo(304, 48);
      ctx.lineTo(342, 98);
      ctx.lineTo(432, 132);
      ctx.lineTo(384, 192);
      ctx.lineTo(458, 268);
      ctx.lineTo(432, 434);
      ctx.lineTo(414, 616);
      break;

    case 'scrap_sniper':
      // 兜帽长枪伏击手剪影（左伸长枪管）
      ctx.moveTo(108, 616);
      ctx.lineTo(96, 402);
      ctx.lineTo(32, 294);
      ctx.lineTo(36, 242);
      ctx.lineTo(148, 214);
      ctx.lineTo(186, 108);
      ctx.lineTo(248, 56);
      ctx.lineTo(322, 76);
      ctx.lineTo(386, 174);
      ctx.lineTo(438, 294);
      ctx.lineTo(416, 476);
      ctx.lineTo(404, 616);
      break;

    case 'ash_flamer':
      // 背罐喷火兵剪影
      ctx.moveTo(98, 616);
      ctx.lineTo(78, 390);
      ctx.lineTo(42, 274);
      ctx.lineTo(92, 196);
      ctx.lineTo(164, 118);
      ctx.lineTo(222, 64);
      ctx.lineTo(318, 66);
      ctx.lineTo(384, 104);
      ctx.lineTo(448, 166);
      ctx.lineTo(452, 344);
      ctx.lineTo(424, 496);
      ctx.lineTo(412, 616);
      break;

    case 'razor_houndmaster':
      // 铁链猎人剪影（宽大风衣领 + 钩链）
      ctx.moveTo(92, 616);
      ctx.lineTo(72, 412);
      ctx.lineTo(46, 250);
      ctx.lineTo(106, 162);
      ctx.lineTo(176, 86);
      ctx.lineTo(256, 56);
      ctx.lineTo(340, 88);
      ctx.lineTo(416, 152);
      ctx.lineTo(462, 266);
      ctx.lineTo(436, 434);
      ctx.lineTo(418, 616);
      break;

    case 'alaskan':
      ctx.moveTo(80, 616);
      ctx.lineTo(62, 456);
      ctx.lineTo(84, 286);
      ctx.lineTo(142, 224);
      ctx.lineTo(212, 154);
      ctx.lineTo(272, 206);
      ctx.lineTo(346, 138);
      ctx.lineTo(406, 212);
      ctx.lineTo(448, 326);
      ctx.lineTo(430, 616);
      break;

    default:
      // 锈铁拾荒客 / 通用西部流寇剪影
      ctx.moveTo(98, 616);
      ctx.lineTo(82, 405);
      ctx.lineTo(48, 256);
      ctx.lineTo(102, 152);
      ctx.lineTo(178, 86);
      ctx.lineTo(256, 58);
      ctx.lineTo(334, 84);
      ctx.lineTo(412, 148);
      ctx.lineTo(454, 268);
      ctx.lineTo(426, 432);
      ctx.lineTo(412, 616);
      break;
  }
  ctx.closePath();
}

/**
 * 绘制各敌人专属的废土粗墨线核心主体与兵器细节
 */
function drawCharacterArtwork(
  ctx: CanvasRenderingContext2D,
  spec: StandeeVisualSpec,
): void {
  const accent = spec.accentColor;

  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  // 底部地面暗沉渐变融合
  const baseGrad = ctx.createLinearGradient(0, 120, 0, 610);
  baseGrad.addColorStop(0, '#3a2a1e');
  baseGrad.addColorStop(0.55, '#251912');
  baseGrad.addColorStop(1, '#120b07');
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, TEX_W, TEX_H);

  // 背后焦土夕阳暖辉晕（烘托前景剪影）
  const halo = ctx.createRadialGradient(256, 240, 24, 256, 255, 220);
  halo.addColorStop(0, `${accent}78`);
  halo.addColorStop(0.55, `${accent}24`);
  halo.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, TEX_W, TEX_H);

  // 角色剪影主体（暗炭黑主体 + 焦橙/暗红边缘光 + 金属质感细节）
  ctx.fillStyle = '#17110d';
  ctx.strokeStyle = '#0a0705';
  ctx.lineWidth = 7;

  const drawGlowingEyes = (x1: number, y1: number, x2: number, y2: number, color = '#ff9d2e') => {
    ctx.save();
    ctx.fillStyle = color;
    ctx.shadowColor = color;
    ctx.shadowBlur = 16;
    ctx.beginPath();
    ctx.ellipse(x1, y1, 13, 6, -0.12, 0, Math.PI * 2);
    ctx.ellipse(x2, y2, 13, 6, 0.12, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  };

  switch (spec.silhouetteKind) {
    case 'rust_scavenger': {
      // 斗篷流寇身体
      ctx.beginPath();
      ctx.moveTo(155, 610);
      ctx.lineTo(148, 300);
      ctx.lineTo(192, 238);
      ctx.lineTo(318, 244);
      ctx.lineTo(364, 326);
      ctx.lineTo(356, 610);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // 头盔与防风目镜
      ctx.beginPath();
      ctx.arc(252, 178, 56, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // 锈铁尖刺护肩
      ctx.fillStyle = '#4e3322';
      ctx.beginPath();
      ctx.moveTo(312, 242);
      ctx.lineTo(392, 224);
      ctx.lineTo(386, 304);
      ctx.lineTo(324, 308);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // 锯齿生锈砍刀（朝左挥舞）
      ctx.fillStyle = '#7c6553';
      ctx.beginPath();
      ctx.moveTo(174, 326);
      ctx.lineTo(74, 212);
      ctx.lineTo(116, 176);
      ctx.lineTo(196, 286);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      drawGlowingEyes(228, 176, 272, 176, '#f59e0b');
      break;
    }

    case 'rad_hyena': {
      // 变异鬣狗肌肉躯干（朝左扑击）
      ctx.beginPath();
      ctx.moveTo(118, 608);
      ctx.lineTo(148, 428);
      ctx.lineTo(94, 344);
      ctx.lineTo(138, 258);
      ctx.lineTo(256, 256);
      ctx.lineTo(392, 314);
      ctx.lineTo(416, 466);
      ctx.lineTo(392, 608);
      ctx.lineTo(334, 608);
      ctx.lineTo(326, 470);
      ctx.lineTo(212, 468);
      ctx.lineTo(176, 608);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // 尖耳与背脊辐射刺
      ctx.fillStyle = '#5c4d26';
      const spikes: [number, number, number, number][] = [
        [114, 260, 102, 200],
        [172, 254, 186, 186],
        [232, 258, 258, 210],
        [292, 278, 328, 232],
      ];
      for (const [bx, by, tx, ty] of spikes) {
        ctx.beginPath();
        ctx.moveTo(bx - 16, by);
        ctx.lineTo(tx, ty);
        ctx.lineTo(bx + 18, by + 6);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }

      // 狰狞獠牙
      ctx.fillStyle = '#e7dac2';
      ctx.beginPath();
      ctx.moveTo(106, 356);
      ctx.lineTo(122, 386);
      ctx.lineTo(136, 352);
      ctx.lineTo(152, 382);
      ctx.lineTo(166, 350);
      ctx.closePath();
      ctx.fill();

      drawGlowingEyes(132, 306, 174, 302, '#bef264');
      break;
    }

    case 'scrap_sniper': {
      // 披风猎手主体
      ctx.beginPath();
      ctx.moveTo(158, 610);
      ctx.lineTo(178, 238);
      ctx.lineTo(252, 128);
      ctx.lineTo(334, 208);
      ctx.lineTo(378, 360);
      ctx.lineTo(354, 610);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // 长管土制步枪 + 瞄准镜
      ctx.fillStyle = '#57463a';
      ctx.fillRect(46, 262, 272, 24);
      ctx.strokeRect(46, 262, 272, 24);
      ctx.fillStyle = '#8b6f52';
      ctx.fillRect(142, 236, 92, 20);
      ctx.strokeRect(142, 236, 92, 20);

      // 狙击镜红点
      ctx.save();
      ctx.fillStyle = '#ef4444';
      ctx.shadowColor = '#ef4444';
      ctx.shadowBlur = 18;
      ctx.beginPath();
      ctx.arc(236, 186, 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      break;
    }

    case 'diesel_brute': {
      // 巨硕重锤狂徒躯干
      ctx.beginPath();
      ctx.moveTo(128, 610);
      ctx.lineTo(102, 250);
      ctx.lineTo(166, 146);
      ctx.lineTo(348, 152);
      ctx.lineTo(410, 268);
      ctx.lineTo(378, 610);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // 背后柴油排气管
      ctx.fillStyle = '#5d3b29';
      ctx.fillRect(344, 88, 32, 142);
      ctx.strokeRect(344, 88, 32, 142);

      // 巨型破甲重锤（斜扛）
      ctx.fillStyle = '#6f4830';
      ctx.save();
      ctx.translate(148, 224);
      ctx.rotate(-0.46);
      ctx.fillRect(-16, -24, 28, 280);
      ctx.strokeRect(-16, -24, 28, 280);
      ctx.fillStyle = '#8f4726';
      ctx.fillRect(-74, -84, 148, 76);
      ctx.strokeRect(-74, -84, 148, 76);
      ctx.restore();

      // 铁罩面具与护目槽
      ctx.fillStyle = '#2d1e17';
      ctx.beginPath();
      ctx.arc(254, 156, 54, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      drawGlowingEyes(230, 154, 276, 154, '#fb923c');
      break;
    }

    case 'razor_houndmaster': {
      // 铁链猎人高领风衣
      ctx.beginPath();
      ctx.moveTo(136, 610);
      ctx.lineTo(124, 232);
      ctx.lineTo(186, 166);
      ctx.lineTo(324, 166);
      ctx.lineTo(392, 242);
      ctx.lineTo(374, 610);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // 铁链斜缠胸口与铁钩
      ctx.strokeStyle = '#a38974';
      ctx.lineWidth = 10;
      ctx.setLineDash([16, 10]);
      ctx.beginPath();
      ctx.moveTo(148, 226);
      ctx.lineTo(364, 442);
      ctx.moveTo(120, 314);
      ctx.quadraticCurveTo(64, 380, 114, 456);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.strokeStyle = '#0a0705';
      ctx.lineWidth = 7;

      // 头部护罩
      ctx.beginPath();
      ctx.arc(256, 148, 48, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      drawGlowingEyes(234, 146, 276, 146, '#ef4444');
      break;
    }

    case 'ash_flamer': {
      // 背后双燃料罐
      ctx.fillStyle = '#8b3a1c';
      ctx.fillRect(324, 142, 74, 210);
      ctx.strokeRect(324, 142, 74, 210);

      // 重型防护服躯干
      ctx.fillStyle = '#1d1410';
      ctx.beginPath();
      ctx.moveTo(146, 610);
      ctx.lineTo(132, 238);
      ctx.lineTo(206, 148);
      ctx.lineTo(322, 166);
      ctx.lineTo(366, 314);
      ctx.lineTo(356, 610);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // 喷火枪管 + 蓝橙点火苗
      ctx.fillStyle = '#5c4b40';
      ctx.fillRect(62, 290, 218, 34);
      ctx.strokeRect(62, 290, 218, 34);
      ctx.save();
      ctx.fillStyle = '#fb923c';
      ctx.shadowColor = '#f97316';
      ctx.shadowBlur = 22;
      ctx.beginPath();
      ctx.moveTo(64, 306);
      ctx.quadraticCurveTo(32, 274, 68, 248);
      ctx.quadraticCurveTo(96, 280, 64, 306);
      ctx.fill();
      ctx.restore();

      // 防毒面罩滤罐
      ctx.fillStyle = '#2d221c';
      ctx.beginPath();
      ctx.arc(246, 152, 50, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      drawGlowingEyes(224, 146, 266, 146, '#fbbf24');
      break;
    }

    case 'iron_juggernaut': {
      // 铁甲屠夫重装肩甲与躯干
      ctx.beginPath();
      ctx.moveTo(116, 610);
      ctx.lineTo(94, 214);
      ctx.lineTo(176, 134);
      ctx.lineTo(336, 134);
      ctx.lineTo(418, 214);
      ctx.lineTo(392, 610);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // 重装弯角铁盔
      ctx.fillStyle = '#3b241c';
      ctx.beginPath();
      ctx.moveTo(192, 144);
      ctx.lineTo(148, 66);
      ctx.lineTo(222, 114);
      ctx.lineTo(290, 114);
      ctx.lineTo(364, 66);
      ctx.lineTo(320, 144);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // 胸口十字熔焊钢板
      ctx.strokeStyle = '#b9442b';
      ctx.lineWidth = 8;
      ctx.strokeRect(178, 246, 156, 148);
      ctx.strokeStyle = '#0a0705';
      ctx.lineWidth = 7;

      // 锯齿断头巨斧
      ctx.fillStyle = '#73574a';
      ctx.beginPath();
      ctx.moveTo(138, 290);
      ctx.lineTo(54, 214);
      ctx.lineTo(74, 378);
      ctx.lineTo(148, 356);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // 熔炉目槽
      ctx.save();
      ctx.fillStyle = '#ef4444';
      ctx.shadowColor = '#ef4444';
      ctx.shadowBlur = 20;
      ctx.fillRect(212, 152, 88, 13);
      ctx.restore();
      break;
    }

    case 'sandstorm_warden': {
      // 飘动西部长风衣
      ctx.beginPath();
      ctx.moveTo(124, 610);
      ctx.lineTo(114, 232);
      ctx.lineTo(256, 184);
      ctx.lineTo(396, 234);
      ctx.lineTo(386, 610);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // 宽檐赏金猎人帽
      ctx.fillStyle = '#2a1b12';
      ctx.beginPath();
      ctx.ellipse(256, 134, 136, 24, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(192, 132);
      ctx.lineTo(212, 68);
      ctx.lineTo(300, 68);
      ctx.lineTo(320, 132);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // 双左轮剪影
      ctx.fillStyle = '#8b6f54';
      ctx.fillRect(66, 292, 92, 22);
      ctx.fillRect(352, 292, 92, 22);
      ctx.strokeRect(66, 292, 92, 22);
      ctx.strokeRect(352, 292, 92, 22);

      // 橙色围巾
      ctx.fillStyle = '#c2410c';
      ctx.fillRect(194, 198, 124, 34);
      ctx.strokeRect(194, 198, 124, 34);

      drawGlowingEyes(228, 166, 282, 166, '#fb923c');
      break;
    }

    case 'furnace_warlord': {
      // 双锅炉烟囱
      ctx.fillStyle = '#4a2b1d';
      ctx.fillRect(102, 54, 44, 148);
      ctx.strokeRect(102, 54, 44, 148);
      ctx.fillRect(366, 54, 44, 148);
      ctx.strokeRect(366, 54, 44, 148);

      // 巨兽军阀机甲躯干
      ctx.fillStyle = '#18100c';
      ctx.beginPath();
      ctx.moveTo(96, 610);
      ctx.lineTo(66, 212);
      ctx.lineTo(154, 128);
      ctx.lineTo(358, 128);
      ctx.lineTo(446, 212);
      ctx.lineTo(416, 610);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // 铁冠王冠尖刺
      ctx.fillStyle = '#c9883b';
      ctx.beginPath();
      ctx.moveTo(192, 126);
      ctx.lineTo(212, 68);
      ctx.lineTo(256, 102);
      ctx.lineTo(300, 68);
      ctx.lineTo(320, 126);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // 胸腔熔炉炉栅（燃烧橙红）
      ctx.save();
      const furnaceGrad = ctx.createRadialGradient(256, 336, 12, 256, 336, 86);
      furnaceGrad.addColorStop(0, '#fde047');
      furnaceGrad.addColorStop(0.5, '#ea580c');
      furnaceGrad.addColorStop(1, '#7f1d1d');
      ctx.fillStyle = furnaceGrad;
      ctx.shadowColor = '#f97316';
      ctx.shadowBlur = 24;
      ctx.beginPath();
      ctx.roundRect(184, 266, 144, 134, 18);
      ctx.fill();
      ctx.restore();

      // 炉栅铁条
      ctx.strokeStyle = '#1c110b';
      ctx.lineWidth = 10;
      for (let gx = 208; gx <= 304; gx += 24) {
        ctx.beginPath();
        ctx.moveTo(gx, 266);
        ctx.lineTo(gx, 400);
        ctx.stroke();
      }
      ctx.strokeRect(184, 266, 144, 134);

      // 铁颚与双目红光
      drawGlowingEyes(224, 168, 288, 168, '#ff4500');
      break;
    }

    default: {
      ctx.beginPath();
      ctx.arc(256, 178, 56, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillRect(156, 236, 200, 360);
      drawGlowingEyes(232, 176, 280, 176, '#f59e0b');
      break;
    }
  }

  // 通缉档案柜专属：四缘锈铁铆钉与焦土磨边高光
  const rng = seededNoise(hashString(spec.id));
  ctx.fillStyle = 'rgba(245, 214, 165, 0.08)';
  for (let i = 0; i < 160; i++) {
    const x = rng() * TEX_W;
    const y = rng() * TEX_H;
    const w = 1 + rng() * 3.5;
    ctx.fillRect(x, y, w, w);
  }

  // 粗漫画墨线排线阴影（右下方）
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.34)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 24; i++) {
    const y = 390 + i * 10;
    ctx.beginPath();
    ctx.moveTo(86, y);
    ctx.lineTo(426, y - 34);
    ctx.stroke();
  }

  ctx.restore();
}

/**
 * 创建带真实透明 Alpha 通道的废土立牌离屏 Canvas（512×640）
 * 在 Node/Vitest 无 Canvas 环境下返回 null 以便安全降级。
 */
export function createFallbackStandeeCanvas(spec: StandeeVisualSpec): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = TEX_W;
  canvas.height = TEX_H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.clearRect(0, 0, TEX_W, TEX_H);

  // 1. 裁剪至不规则剪影轮廓内绘制主体
  ctx.save();
  traceCutoutSilhouette(ctx, spec.silhouetteKind);
  ctx.clip();
  drawCharacterArtwork(ctx, spec);
  ctx.restore();

  // 2. 沿剪影外缘描上西部漫画粗墨线 + 焦橙边缘反光 + 黄铜描边
  ctx.save();
  traceCutoutSilhouette(ctx, spec.silhouetteKind);
  ctx.lineJoin = 'round';
  ctx.strokeStyle = '#120b07';
  ctx.lineWidth = 14;
  ctx.stroke();

  ctx.strokeStyle = spec.baseStyle === 'boss' ? '#f59e0b' : spec.baseStyle === 'elite' ? '#ef4444' : '#c69350';
  ctx.lineWidth = 4.5;
  ctx.stroke();
  ctx.restore();

  // 3. 底部立牌插槽固定铆钉点缀
  ctx.save();
  const rivets = [
    [152, 594],
    [256, 598],
    [360, 594],
  ];
  for (const [rx, ry] of rivets) {
    ctx.beginPath();
    ctx.arc(rx, ry, 7, 0, Math.PI * 2);
    ctx.fillStyle = '#c9974c';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#2a180d';
    ctx.stroke();
  }
  ctx.restore();

  return canvas;
}
