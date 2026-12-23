/**
 * 0ms 瞬时战损着色器材质（MeshStandardMaterial + onBeforeCompile + 透光深度阴影材质）
 *
 * 特性：
 * - 穿透弹孔（最多 12 个/立牌）：`discard;` 真镂空透出背景 + 同步注入 `customDepthMaterial` 透光阴影 + 1.8s 灼热余烬冷却 + 焦黑碳化圈；
 * - 阿拉斯加 3 道利爪划痕（最多 6 组/立牌）：三条平行尖尾撕裂刮痕 + 瞬时猩红闪光；
 * - 瞬时受击闪白（110ms 衰减）+ 残血边缘焦痕 + 击昏去色微暗；
 * - 纯数据状态容器 StandeeDamageState 零 WebGL 依赖，可由 Vitest 直接校验上限与衰减逻辑。
 */
import * as THREE from 'three';

export const MAX_BULLET_HOLES = 12;
export const MAX_CLAW_MARKS = 6;
export const HIT_FLASH_DURATION = 0.11;

export interface BulletHoleRecord {
  u: number;
  v: number;
  radius: number;
  bornTime: number;
}

export interface ClawMarkRecord {
  u: number;
  v: number;
  angle: number;
  bornTime: number;
}

/**
 * 纯 TS 战损状态管理器（可脱离 WebGL 单元测试）
 */
export class StandeeDamageState {
  public readonly bulletHoles: BulletHoleRecord[] = [];
  public readonly clawMarks: ClawMarkRecord[] = [];

  public hitFlash = 0;
  public damageRatio = 0;
  public desaturate = 0;
  public opacityScale = 1;

  private bulletCursor = 0;
  private clawCursor = 0;
  private holeRngState = 19731;

  private nextPseudo(): number {
    this.holeRngState = (this.holeRngState * 1664525 + 1013904223) >>> 0;
    return this.holeRngState / 4294967296;
  }

  /**
   * 0ms 打穿一个真实穿透弹孔（超出 12 上限时按环形缓冲覆盖最旧弹孔，永不越界）
   */
  addBulletHole(
    nowSec: number,
    uv?: { u: number; v: number },
    radius = 0.056,
  ): BulletHoleRecord {
    // 避开立牌最外缘，落点集中在躯干/胸腹可见区域且彼此错位
    let u = uv?.u ?? 0.28 + this.nextPseudo() * 0.44;
    let v = uv?.v ?? 0.34 + this.nextPseudo() * 0.42;

    if (!uv && this.bulletHoles.length > 0) {
      // 最多重试 4 次避免与上一颗弹孔完全重叠
      for (let attempt = 0; attempt < 4; attempt++) {
        const last = this.bulletHoles[this.bulletHoles.length - 1];
        if (Math.hypot(u - last.u, v - last.v) > 0.11) break;
        u = 0.27 + this.nextPseudo() * 0.46;
        v = 0.32 + this.nextPseudo() * 0.45;
      }
    }

    const record: BulletHoleRecord = {
      u: Math.max(0.18, Math.min(0.82, u)),
      v: Math.max(0.2, Math.min(0.84, v)),
      radius: Math.max(0.032, Math.min(0.085, radius)),
      bornTime: nowSec,
    };

    if (this.bulletHoles.length < MAX_BULLET_HOLES) {
      this.bulletHoles.push(record);
    } else {
      this.bulletHoles[this.bulletCursor % MAX_BULLET_HOLES] = record;
      this.bulletCursor = (this.bulletCursor + 1) % MAX_BULLET_HOLES;
    }
    return record;
  }

  /**
   * 0ms 刻下阿拉斯加 3 道平行利爪划痕（上限 6 组）
   */
  addClawMark(
    nowSec: number,
    uv?: { u: number; v: number },
    angle?: number,
  ): ClawMarkRecord {
    const record: ClawMarkRecord = {
      u: Math.max(0.24, Math.min(0.76, uv?.u ?? 0.34 + this.nextPseudo() * 0.32)),
      v: Math.max(0.26, Math.min(0.76, uv?.v ?? 0.38 + this.nextPseudo() * 0.32)),
      angle: angle ?? -0.68 + (this.nextPseudo() - 0.5) * 0.55,
      bornTime: nowSec,
    };

    if (this.clawMarks.length < MAX_CLAW_MARKS) {
      this.clawMarks.push(record);
    } else {
      this.clawMarks[this.clawCursor % MAX_CLAW_MARKS] = record;
      this.clawCursor = (this.clawCursor + 1) % MAX_CLAW_MARKS;
    }
    return record;
  }

  triggerHitFlash(intensity = 1): void {
    this.hitFlash = Math.min(1.2, Math.max(this.hitFlash, intensity));
  }

  setHealthRatio(hpRatio: number): void {
    const clamped = Math.max(0, Math.min(1, hpRatio));
    this.damageRatio = 1 - clamped;
  }

  setDesaturate(amount: number): void {
    this.desaturate = Math.max(0, Math.min(1, amount));
  }

  setOpacityScale(alpha: number): void {
    this.opacityScale = Math.max(0.2, Math.min(1, alpha));
  }

  update(dt: number): void {
    if (this.hitFlash > 0) {
      this.hitFlash = Math.max(0, this.hitFlash - dt / HIT_FLASH_DURATION);
    }
  }

  clear(): void {
    this.bulletHoles.length = 0;
    this.clawMarks.length = 0;
    this.bulletCursor = 0;
    this.clawCursor = 0;
    this.hitFlash = 0;
    this.damageRatio = 0;
    this.desaturate = 0;
    this.opacityScale = 1;
  }
}

export interface StandeeMaterialBundle {
  faceMaterial: THREE.MeshStandardMaterial;
  edgeMaterial: THREE.MeshStandardMaterial;
  depthMaterial: THREE.MeshDepthMaterial;
  syncUniforms: (damage: StandeeDamageState, nowSec: number, aspect: number) => void;
  setTexture: (tex: THREE.Texture | null) => void;
  dispose: () => void;
}

const SHARED_HOLE_UNIFORMS_DECL = /* glsl */ `
varying vec2 vStandeeUv;
uniform float uTime;
uniform float uAspect;
uniform int uBulletCount;
uniform vec4 uBulletHoles[${MAX_BULLET_HOLES}];
uniform int uClawCount;
uniform vec4 uClawMarks[${MAX_CLAW_MARKS}];
uniform float uHitFlash;
uniform float uDamageRatio;
uniform float uDesaturate;
uniform float uOpacityScale;
`;

const DEPTH_HOLE_UNIFORMS_DECL = /* glsl */ `
varying vec2 vStandeeUv;
uniform float uAspect;
uniform int uBulletCount;
uniform vec4 uBulletHoles[${MAX_BULLET_HOLES}];
`;

const BULLET_DISCARD_GLSL = /* glsl */ `
float wlCharMask = 0.0;
float wlEmberMask = 0.0;
for (int i = 0; i < ${MAX_BULLET_HOLES}; i++) {
  if (i >= uBulletCount) break;
  vec4 h = uBulletHoles[i];
  vec2 delta = (vStandeeUv - h.xy) * vec2(uAspect, 1.0);
  float dist = length(delta);
  float ang = atan(delta.y, delta.x);
  float jag = 1.0 + 0.17 * sin(ang * 5.0 + h.x * 41.0) + 0.11 * cos(ang * 9.0 + h.y * 57.0);
  float holeR = h.z * jag;
  if (dist < holeR) {
    discard;
  }
  // 弹孔外缘焦黑碳化圈
  float ringChar = 1.0 - smoothstep(holeR, holeR * 2.05, dist);
  wlCharMask = max(wlCharMask, ringChar);

  // 击穿后 1.8 秒灼热橙红余烬冷却
  float age = max(0.0, uTime - h.w);
  float cool = 1.0 - smoothstep(0.0, 1.85, age);
  float rim = (1.0 - smoothstep(holeR, holeR * 1.42, dist)) * cool;
  wlEmberMask = max(wlEmberMask, rim);
}

// 阿拉斯加 3 道平行尖尾利爪划痕
float wlClawDark = 0.0;
float wlClawFlash = 0.0;
for (int j = 0; j < ${MAX_CLAW_MARKS}; j++) {
  if (j >= uClawCount) break;
  vec4 cm = uClawMarks[j];
  vec2 d = (vStandeeUv - cm.xy) * vec2(uAspect, 1.0);
  float ca = cos(-cm.z);
  float sa = sin(-cm.z);
  vec2 loc = vec2(d.x * ca - d.y * sa, d.x * sa + d.y * ca);
  float along = abs(loc.x) / 0.155;
  if (along < 1.0) {
    float taper = pow(max(0.0, 1.0 - along * along), 0.72);
    float halfW = 0.0085 * taper;
    float s1 = 1.0 - smoothstep(halfW * 0.45, halfW * 1.35, abs(loc.y + 0.036));
    float s2 = 1.0 - smoothstep(halfW * 0.45, halfW * 1.45, abs(loc.y));
    float s3 = 1.0 - smoothstep(halfW * 0.45, halfW * 1.35, abs(loc.y - 0.036));
    float slash = max(s1, max(s2, s3));
    wlClawDark = max(wlClawDark, slash);
    float cAge = max(0.0, uTime - cm.w);
    float cGlow = 1.0 - smoothstep(0.0, 0.42, cAge);
    wlClawFlash = max(wlClawFlash, slash * cGlow);
  }
}

// 残血边缘焦痕与战损暗斑
vec2 edgeDist = min(vStandeeUv, 1.0 - vStandeeUv);
float border = 1.0 - smoothstep(0.02, 0.24, min(edgeDist.x, edgeDist.y));
float grimeWave = 0.55 + 0.45 * sin(vStandeeUv.x * 29.0 + vStandeeUv.y * 17.0);
float lowHpScorch = border * smoothstep(0.2, 0.95, uDamageRatio) * grimeWave * 0.58;

// 合成碳化、爪痕与残血焦黑
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.04, 0.022, 0.015), clamp(wlCharMask * 0.9 + lowHpScorch, 0.0, 0.94));
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.24, 0.06, 0.035), clamp(wlClawDark * 0.85, 0.0, 0.9));

// 击昏去色与微暗
if (uDesaturate > 0.001) {
  float luma = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(luma * 0.58, luma * 0.54, luma * 0.5), uDesaturate);
}

// 0ms 瞬时受击闪白（110ms 衰减）
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0, 0.95, 0.86), clamp(uHitFlash * 0.72, 0.0, 0.88));
diffuseColor.a *= uOpacityScale;
`;

const DEPTH_BULLET_DISCARD_GLSL = /* glsl */ `
for (int i = 0; i < ${MAX_BULLET_HOLES}; i++) {
  if (i >= uBulletCount) break;
  vec4 h = uBulletHoles[i];
  vec2 delta = (vStandeeUv - h.xy) * vec2(uAspect, 1.0);
  float dist = length(delta);
  float ang = atan(delta.y, delta.x);
  float jag = 1.0 + 0.17 * sin(ang * 5.0 + h.x * 41.0) + 0.11 * cos(ang * 9.0 + h.y * 57.0);
  if (dist < h.z * jag) {
    discard;
  }
}
`;

/**
 * 创建一套立牌着色器材质（正面战损材质 + 侧面磨损硬纸板/锈铁切边 + 透光穿透阴影材质）
 */
export function createStandeeMaterialBundle(
  initialTexture: THREE.Texture | null,
  aspect: number,
  edgeColor = '#66462e',
): StandeeMaterialBundle {
  const holeVectors = Array.from({ length: MAX_BULLET_HOLES }, () => new THREE.Vector4(-10, -10, 0, -99));
  const clawVectors = Array.from({ length: MAX_CLAW_MARKS }, () => new THREE.Vector4(-10, -10, 0, -99));

  const sharedUniforms = {
    uTime: { value: 0 },
    uAspect: { value: aspect },
    uBulletCount: { value: 0 },
    uBulletHoles: { value: holeVectors },
    uClawCount: { value: 0 },
    uClawMarks: { value: clawVectors },
    uHitFlash: { value: 0 },
    uDamageRatio: { value: 0 },
    uDesaturate: { value: 0 },
    uOpacityScale: { value: 1 },
  };

  const faceMaterial = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    map: initialTexture ?? undefined,
    roughness: 0.76,
    metalness: 0.08,
    alphaTest: 0.35,
    transparent: true,
    side: THREE.DoubleSide,
  });

  faceMaterial.customProgramCacheKey = () => 'wasteland-standee-battle-damage-v1';
  faceMaterial.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, sharedUniforms);

    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vStandeeUv;')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\nvStandeeUv = uv;');

    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${SHARED_HOLE_UNIFORMS_DECL}`)
      .replace(
        '#include <alphatest_fragment>',
        `${BULLET_DISCARD_GLSL}\n#include <alphatest_fragment>`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        totalEmissiveRadiance += vec3(2.4, 0.72, 0.14) * wlEmberMask;
        totalEmissiveRadiance += vec3(1.9, 0.22, 0.12) * wlClawFlash;
        totalEmissiveRadiance += vec3(0.85, 0.76, 0.62) * clamp(uHitFlash, 0.0, 1.0);
        `,
      );
  };

  // 立体厚度切边（硬纸板 + 做旧锈铁质感）
  const edgeMaterial = new THREE.MeshStandardMaterial({
    color: edgeColor,
    roughness: 0.88,
    metalness: 0.22,
  });

  // 透光穿透深度材质：让太阳光穿过立牌弹孔在沙地投射真实的透光光斑！
  const depthMaterial = new THREE.MeshDepthMaterial({
    depthPacking: THREE.RGBADepthPacking,
    map: initialTexture ?? undefined,
    alphaTest: 0.35,
    side: THREE.DoubleSide,
  });

  depthMaterial.customProgramCacheKey = () => 'wasteland-standee-depth-hole-v1';
  depthMaterial.onBeforeCompile = (shader) => {
    shader.uniforms.uAspect = sharedUniforms.uAspect;
    shader.uniforms.uBulletCount = sharedUniforms.uBulletCount;
    shader.uniforms.uBulletHoles = sharedUniforms.uBulletHoles;

    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vStandeeUv;')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\nvStandeeUv = uv;');

    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${DEPTH_HOLE_UNIFORMS_DECL}`)
      .replace(
        '#include <alphatest_fragment>',
        `${DEPTH_BULLET_DISCARD_GLSL}\n#include <alphatest_fragment>`,
      );
  };

  const syncUniforms = (damage: StandeeDamageState, nowSec: number, currentAspect: number) => {
    sharedUniforms.uTime.value = nowSec;
    sharedUniforms.uAspect.value = currentAspect;
    sharedUniforms.uBulletCount.value = damage.bulletHoles.length;
    for (let i = 0; i < damage.bulletHoles.length; i++) {
      const h = damage.bulletHoles[i];
      holeVectors[i].set(h.u, h.v, h.radius, h.bornTime);
    }
    sharedUniforms.uClawCount.value = damage.clawMarks.length;
    for (let j = 0; j < damage.clawMarks.length; j++) {
      const c = damage.clawMarks[j];
      clawVectors[j].set(c.u, c.v, c.angle, c.bornTime);
    }
    sharedUniforms.uHitFlash.value = damage.hitFlash;
    sharedUniforms.uDamageRatio.value = damage.damageRatio;
    sharedUniforms.uDesaturate.value = damage.desaturate;
    sharedUniforms.uOpacityScale.value = damage.opacityScale;
  };

  const setTexture = (tex: THREE.Texture | null) => {
    faceMaterial.map = tex;
    faceMaterial.needsUpdate = true;
    depthMaterial.map = tex;
    depthMaterial.needsUpdate = true;
  };

  const dispose = () => {
    faceMaterial.dispose();
    edgeMaterial.dispose();
    depthMaterial.dispose();
  };

  return {
    faceMaterial,
    edgeMaterial,
    depthMaterial,
    syncUniforms,
    setTexture,
    dispose,
  };
}
