/**
 * 2.5D 战损立体立牌实体（StandeeActor）
 *
 * 组合：
 * - 固定不漂移的 Raycaster 碰撞盒（高速连打永不点偏）；
 * - 贴地锁定准星光环（悬停 / 拖拽瞄准时点亮焦橙或猩红准星）；
 * - 重型铸铁/黄铜/熔炉双层底座；
 * - 立体厚度立牌（透明 PNG 自动轮廓挤出；无透明底 JPG 降级为四角黄铜铆钉铁牌）；
 * - 0ms 瞬时穿透弹孔 / 3 道犬爪划痕着色器；
 * - 发后即忘高刚度微物理弹簧（StandeeImpulse）。
 */
import * as THREE from 'three';
import type { FormationSlot, StandeeVisualSpec } from '../data/standeeManifest';
import { createFallbackStandeeCanvas } from './fallbackStandeeTexture';
import {
  buildStandeeExtrudeGeometry,
  extractContourFromSource,
  type AlphaContourResult,
} from './standeeGeometry';
import { StandeeImpulse, type StandeePosture } from './standeeImpulse';
import {
  createStandeeMaterialBundle,
  StandeeDamageState,
  type StandeeMaterialBundle,
} from './standeeMaterial';

export interface StandeeActorOptions {
  actorId: string;
  spec: StandeeVisualSpec;
  slot: FormationSlot;
  enemyUid?: string;
  templateId?: string;
}

export interface StandeeWorldAnchors {
  head: THREE.Vector3;
  center: THREE.Vector3;
  foot: THREE.Vector3;
  muzzle: THREE.Vector3;
}

const BASE_TOP_Y = 0.11;

function loadImageElement(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    if (typeof Image === 'undefined') {
      reject(new Error('No Image constructor'));
      return;
    }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Failed to load ${url}`));
    img.src = url;
  });
}

export class StandeeActor {
  public readonly actorId: string;
  public readonly enemyUid: string | null;
  public readonly templateId: string | null;
  public readonly spec: StandeeVisualSpec;
  public readonly slot: FormationSlot;

  public readonly rootGroup: THREE.Group;
  public readonly physicsPivot: THREE.Group;
  public readonly hitCollider: THREE.Mesh;

  public readonly impulse: StandeeImpulse;
  public readonly damage: StandeeDamageState;

  private readonly materials: StandeeMaterialBundle;
  private readonly disposables: Array<{ dispose: () => void }> = [];

  private standeeMesh: THREE.Mesh | null = null;
  private standeeGeometry: THREE.BufferGeometry | null = null;
  private activeTexture: THREE.Texture | null = null;
  private rivetGroup: THREE.Group;
  private reticleRing: THREE.Mesh;
  private reticleMat: THREE.MeshBasicMaterial;
  private shieldArcMat: THREE.MeshBasicMaterial | null = null;

  private disposed = false;
  private isHovered = false;
  private isTargeted = false;
  private isAimHighlight = false;
  private currentAspect: number;
  private width: number;
  private height: number;
  private deadFadeTimer = 0;

  constructor(options: StandeeActorOptions) {
    this.actorId = options.actorId;
    this.enemyUid = options.enemyUid ?? null;
    this.templateId = options.templateId ?? null;
    this.spec = options.spec;
    this.slot = options.slot;

    this.height = options.spec.height;
    this.currentAspect = options.spec.aspect;
    this.width = this.height * this.currentAspect;

    this.impulse = new StandeeImpulse();
    this.damage = new StandeeDamageState();

    this.rootGroup = new THREE.Group();
    this.rootGroup.position.set(this.slot.x, this.slot.y, this.slot.z);
    this.rootGroup.rotation.y = this.slot.rotY;
    this.rootGroup.name = `standee_${this.actorId}`;

    this.physicsPivot = new THREE.Group();
    this.rootGroup.add(this.physicsPivot);

    // 1. 贴地锁定准星环（始终平贴沙面，不随立牌翻倒）
    const rOuter = this.spec.baseRadius + 0.24;
    const rInner = this.spec.baseRadius + 0.09;
    const reticleGeo = this.track(new THREE.RingGeometry(rInner, rOuter, 36));
    reticleGeo.rotateX(-Math.PI / 2);
    this.reticleMat = this.track(
      new THREE.MeshBasicMaterial({
        color: '#f59e0b',
        transparent: true,
        opacity: 0,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    this.reticleRing = new THREE.Mesh(reticleGeo, this.reticleMat);
    this.reticleRing.position.y = 0.018;
    this.rootGroup.add(this.reticleRing);

    // 2. 重型铸铁/黄铜/熔炉底座
    this.buildCastIronBase();

    // 3. 四角黄铜铆钉组（仅在无透明底占位 JPG 降级模式显示）
    this.rivetGroup = new THREE.Group();
    this.rivetGroup.visible = false;
    this.physicsPivot.add(this.rivetGroup);
    this.buildCornerRivets();

    // 4. 固定不晃动的 Raycaster 拾取包围盒（高速连拍 100% 稳定点中）
    const hitGeo = this.track(
      new THREE.BoxGeometry(this.width * 1.12, this.height + 0.32, 0.9),
    );
    const hitMat = this.track(
      new THREE.MeshBasicMaterial({
        transparent: true,
        opacity: 0,
        depthWrite: false,
      }),
    );
    this.hitCollider = new THREE.Mesh(hitGeo, hitMat);
    this.hitCollider.position.set(0, (this.height + 0.2) * 0.5, 0);
    this.hitCollider.userData = {
      actorId: this.actorId,
      enemyUid: this.enemyUid,
      templateId: this.templateId,
      role: this.spec.role,
    };
    this.rootGroup.add(this.hitCollider);

    // 5. 战损着色器材质 + 第 0 帧立即可用的程序化废土立牌
    const edgeColor =
      this.spec.baseStyle === 'boss'
        ? '#7a4420'
        : this.spec.baseStyle === 'elite'
          ? '#6a2e22'
          : '#5c402a';
    this.materials = createStandeeMaterialBundle(null, this.currentAspect, edgeColor);

    this.applyProceduralFallback();
    void this.loadExternalTextures();
  }

  private track<T extends { dispose: () => void }>(res: T): T {
    this.disposables.push(res);
    return res;
  }

  private buildCastIronBase(): void {
    const r = this.spec.baseRadius;
    const isBoss = this.spec.baseStyle === 'boss';
    const isElite = this.spec.baseStyle === 'elite';
    const isBrass = this.spec.baseStyle === 'brass';

    const mainIronMat = this.track(
      new THREE.MeshStandardMaterial({
        color: isBoss ? '#2c1914' : '#251e1a',
        roughness: 0.55,
        metalness: 0.72,
      }),
    );
    const rimMat = this.track(
      new THREE.MeshStandardMaterial({
        color: isBoss ? '#e5a33b' : isElite ? '#b83724' : isBrass ? '#c8964c' : '#6b513e',
        roughness: 0.36,
        metalness: 0.82,
        emissive: isBoss ? new THREE.Color('#6b2508') : new THREE.Color('#000000'),
        emissiveIntensity: isBoss ? 0.55 : 0,
      }),
    );

    // 铸铁底座圆盘
    const baseGeo = this.track(new THREE.CylinderGeometry(r * 0.94, r, BASE_TOP_Y, 28));
    const baseMesh = new THREE.Mesh(baseGeo, mainIronMat);
    baseMesh.position.y = BASE_TOP_Y * 0.5;
    baseMesh.castShadow = true;
    baseMesh.receiveShadow = true;
    this.physicsPivot.add(baseMesh);

    // 金属装饰环
    const ringGeo = this.track(new THREE.TorusGeometry(r * 0.95, 0.028, 8, 32));
    ringGeo.rotateX(Math.PI / 2);
    const ringMesh = new THREE.Mesh(ringGeo, rimMat);
    ringMesh.position.y = BASE_TOP_Y * 0.82;
    this.physicsPivot.add(ringMesh);

    // 立牌卡槽夹具
    const clampGeo = this.track(new THREE.BoxGeometry(this.width * 0.68, 0.075, 0.19));
    const clampMesh = new THREE.Mesh(clampGeo, mainIronMat);
    clampMesh.position.y = BASE_TOP_Y + 0.025;
    clampMesh.castShadow = true;
    this.physicsPivot.add(clampMesh);

    // BOSS 双层熔炉暗金台座
    if (isBoss) {
      const tier2Geo = this.track(new THREE.CylinderGeometry(r * 0.76, r * 0.84, 0.08, 24));
      const tier2 = new THREE.Mesh(tier2Geo, rimMat);
      tier2.position.y = BASE_TOP_Y + 0.03;
      tier2.castShadow = true;
      this.physicsPivot.add(tier2);
    }
  }

  private buildCornerRivets(): void {
    const rivetGeo = this.track(new THREE.CylinderGeometry(0.036, 0.04, 0.13, 10));
    rivetGeo.rotateX(Math.PI / 2);
    const rivetMat = this.track(
      new THREE.MeshStandardMaterial({
        color: '#d4a154',
        roughness: 0.34,
        metalness: 0.85,
      }),
    );

    const insetX = this.width * 0.42;
    const lowY = BASE_TOP_Y + this.height * 0.08;
    const highY = BASE_TOP_Y + this.height * 0.92;
    const positions: [number, number][] = [
      [-insetX, lowY],
      [insetX, lowY],
      [-insetX, highY],
      [insetX, highY],
    ];
    for (const [rx, ry] of positions) {
      const m = new THREE.Mesh(rivetGeo, rivetMat);
      m.position.set(rx, ry, 0);
      this.rivetGroup.add(m);
    }
  }

  private applyStandeeVisual(
    texture: THREE.Texture,
    contour: AlphaContourResult,
  ): void {
    if (this.disposed) {
      texture.dispose();
      return;
    }

    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 4;
    texture.needsUpdate = true;

    const prevTexture = this.activeTexture;
    this.activeTexture = texture;
    this.materials.setTexture(texture);
    if (prevTexture && prevTexture !== texture) {
      prevTexture.dispose();
    }

    const built = buildStandeeExtrudeGeometry(contour, this.width, this.height);
    if (this.standeeMesh) {
      this.physicsPivot.remove(this.standeeMesh);
    }
    if (this.standeeGeometry) {
      this.standeeGeometry.dispose();
    }

    this.standeeGeometry = built.geometry;
    const mesh = new THREE.Mesh(built.geometry, [
      this.materials.faceMaterial,
      this.materials.edgeMaterial,
    ]);
    mesh.position.y = BASE_TOP_Y;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.customDepthMaterial = this.materials.depthMaterial;
    this.standeeMesh = mesh;
    this.physicsPivot.add(mesh);

    this.rivetGroup.visible = built.isRivetedPlaque;
  }

  private applyProceduralFallback(): void {
    const canvas = createFallbackStandeeCanvas(this.spec);
    if (!canvas) {
      // 无 DOM 测试环境兜底几何体
      const fallbackContour: AlphaContourResult = {
        isTransparentCutout: false,
        points: [
          { x: 0.06, y: 0 },
          { x: 0.94, y: 0 },
          { x: 1, y: 0.06 },
          { x: 1, y: 0.94 },
          { x: 0.94, y: 1 },
          { x: 0.06, y: 1 },
          { x: 0, y: 0.94 },
          { x: 0, y: 0.06 },
        ],
        opaqueRatio: 1,
      };
      const built = buildStandeeExtrudeGeometry(fallbackContour, this.width, this.height);
      this.standeeGeometry = built.geometry;
      this.standeeMesh = new THREE.Mesh(built.geometry, [
        this.materials.faceMaterial,
        this.materials.edgeMaterial,
      ]);
      this.standeeMesh.position.y = BASE_TOP_Y;
      this.physicsPivot.add(this.standeeMesh);
      return;
    }

    const contour = extractContourFromSource(canvas);
    const tex = new THREE.CanvasTexture(canvas);
    this.applyStandeeVisual(tex, contour);
  }

  private async loadExternalTextures(): Promise<void> {
    // 1. 优先尝试透明立绘 PNG（放入 public/assets/standees/<id>.png 即自动热升级）
    try {
      const pngImg = await loadImageElement(this.spec.standeePngUrl);
      if (this.disposed) return;
      const contour = extractContourFromSource(pngImg);
      const tex = new THREE.Texture(pngImg);
      this.applyStandeeVisual(tex, contour);
      return;
    } catch {
      // 未提供透明 PNG 属正常预期，静默回退
    }

    // 2. 若配置了现有 JPG 原画（女枪手 / 阿拉斯加），自动降级为切角黄铜铆钉废土铁牌
    if (this.spec.fallbackArtUrl) {
      try {
        const jpgImg = await loadImageElement(this.spec.fallbackArtUrl);
        if (this.disposed) return;
        const contour = extractContourFromSource(jpgImg);
        const tex = new THREE.Texture(jpgImg);
        this.applyStandeeVisual(tex, contour);
      } catch {
        // 保留程序化废土剪影立牌
      }
    }
  }

  setHighlightState(opts: { hovered?: boolean; targeted?: boolean; aiming?: boolean }): void {
    if (opts.hovered !== undefined) this.isHovered = opts.hovered;
    if (opts.targeted !== undefined) this.isTargeted = opts.targeted;
    if (opts.aiming !== undefined) this.isAimHighlight = opts.aiming;
  }

  setReduceMotion(enabled: boolean): void {
    this.impulse.setReduceMotion(enabled);
  }

  syncCombatVitals(hp: number, maxHp: number, stunned = false, immediate = false): void {
    const ratio = maxHp > 0 ? hp / maxHp : 0;
    this.damage.setHealthRatio(ratio);

    let nextPosture: StandeePosture = 'standing';
    if (this.spec.role === 'dog' && stunned) {
      nextPosture = 'stunned';
    } else if (this.spec.role === 'enemy' && hp <= 0) {
      nextPosture = 'dead';
    }

    this.impulse.setPosture(nextPosture, immediate);
    this.damage.setDesaturate(nextPosture === 'stunned' ? 0.82 : nextPosture === 'dead' ? 0.65 : 0);

    // 敌人阵亡后不再接受点击拾取，避免挡住后排存活敌人
    this.hitCollider.visible = nextPosture !== 'dead';
  }

  /**
   * 0ms 瞬时命中反馈：弹簧脉冲 + 闪白 + 可选穿透弹孔 / 3 道犬爪划痕
   * 返回穿透点在世界空间中的精确位置（用于驱动 3D 曳光线、碎屑与余烟！）
   */
  applyHitFeedback(
    nowSec: number,
    options: {
      impactDirectionX: 1 | -1;
      isBullet?: boolean;
      isDogAttack?: boolean;
      heavy?: boolean;
    },
  ): THREE.Vector3 {
    this.impulse.triggerHit(
      options.impactDirectionX,
      Boolean(options.heavy || options.isBullet),
    );
    this.damage.triggerHitFlash(options.isBullet ? 1.15 : 0.85);

    let hitU = 0.5;
    let hitV = 0.54;
    if (options.isBullet) {
      const hole = this.damage.addBulletHole(nowSec);
      hitU = hole.u;
      hitV = hole.v;
    } else if (options.isDogAttack) {
      const claw = this.damage.addClawMark(nowSec);
      hitU = claw.u;
      hitV = claw.v;
    }

    // 把 UV 落点转换为世界坐标，确保枪口曳光线与弹孔位置严丝合缝！
    const localPoint = new THREE.Vector3(
      (hitU - 0.5) * this.width,
      BASE_TOP_Y + hitV * this.height,
      0.06,
    );
    this.rootGroup.updateMatrixWorld(true);
    return localPoint.applyMatrix4(this.rootGroup.matrixWorld);
  }

  getWorldAnchors(): StandeeWorldAnchors {
    const base = this.rootGroup.position;
    const muzzleOff = this.spec.muzzleLocalOffset ?? {
      x: this.spec.facing * this.width * 0.48,
      y: this.height * 0.58,
      z: 0.12,
    };
    const muzzleLocal = new THREE.Vector3(muzzleOff.x, BASE_TOP_Y + muzzleOff.y, muzzleOff.z);
    this.rootGroup.updateMatrixWorld(true);
    const muzzle = muzzleLocal.applyMatrix4(this.rootGroup.matrixWorld);

    return {
      head: new THREE.Vector3(base.x, BASE_TOP_Y + this.height + 0.24, base.z),
      center: new THREE.Vector3(base.x, BASE_TOP_Y + this.height * 0.54, base.z),
      foot: new THREE.Vector3(base.x, 0.02, base.z + this.spec.baseRadius * 0.55),
      muzzle,
    };
  }

  update(dt: number, nowSec: number): void {
    const pose = this.impulse.step(dt);
    this.damage.update(dt);

    // 阵亡立牌砸倒后平稳降透明度至 0.42（不彻底消失，留出战损尸体氛围）
    if (this.impulse.getPosture() === 'dead') {
      this.deadFadeTimer += dt;
      const alpha = Math.max(0.42, 1 - Math.max(0, this.deadFadeTimer - 0.22) * 1.15);
      this.damage.setOpacityScale(alpha);
    } else {
      this.deadFadeTimer = 0;
      this.damage.setOpacityScale(1);
    }

    this.physicsPivot.position.set(pose.offsetX, pose.offsetY, pose.offsetZ);
    // tiltX > 0 表示向后仰/后倒（正面朝天） -> 绕局部 X 轴负向旋转
    this.physicsPivot.rotation.set(-pose.tiltX, pose.yawY, pose.tiltZ);

    // 贴地锁定准星环视觉响应
    const alive = this.impulse.getPosture() !== 'dead';
    if (alive && (this.isHovered || this.isTargeted || this.isAimHighlight)) {
      const pulse = 0.5 + 0.5 * Math.sin(nowSec * 7.5);
      if (this.isHovered || this.isAimHighlight) {
        this.reticleMat.color.set('#ef4444');
        this.reticleMat.opacity = 0.65 + pulse * 0.3;
        const s = 1.0 + pulse * 0.05;
        this.reticleRing.scale.set(s, 1, s);
      } else {
        this.reticleMat.color.set('#f59e0b');
        this.reticleMat.opacity = 0.48 + pulse * 0.18;
        this.reticleRing.scale.set(1, 1, 1);
      }
    } else {
      this.reticleMat.opacity = 0;
    }

    this.materials.syncUniforms(this.damage, nowSec, this.currentAspect);
  }

  dispose(): void {
    this.disposed = true;
    if (this.standeeGeometry) {
      this.standeeGeometry.dispose();
      this.standeeGeometry = null;
    }
    if (this.activeTexture) {
      this.activeTexture.dispose();
      this.activeTexture = null;
    }
    this.materials.dispose();
    if (this.shieldArcMat) {
      this.shieldArcMat.dispose();
      this.shieldArcMat = null;
    }
    for (const d of this.disposables) {
      d.dispose();
    }
    this.disposables.length = 0;
    this.rootGroup.clear();
  }
}
