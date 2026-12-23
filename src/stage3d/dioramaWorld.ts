/**
 * 2.5D 废土微缩战争沙盘世界（DioramaWorld）
 *
 * 严格遵守企划书定案：
 * - 固定 32° 微距相机 (0, 4.15, 11.4) -> lookAt(0, 1.05, 0)，永不推拉、永不漂移；
 * - 统一「荒原赏金档案柜」焦土夕阳暖金主光 + 暗锈红背轮廓光 + 焦土暖棕指数雾；
 * - 18×10 细分荒原沙盘（中央站位走廊绝对平整 y=0，边缘自然隆起沙丘）+ 胡桃木/锈铁战争桌框 + 后景低面数微缩道具；
 * - 完整 dispose()，杜绝任何 WebGL 显存泄漏。
 */
import * as THREE from 'three';

export const CAMERA_BASE_POS = new THREE.Vector3(0, 4.15, 11.4);
export const CAMERA_LOOK_TARGET = new THREE.Vector3(0, 1.05, 0);

function createGroundSandTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  // 焦土暖棕沙地底色渐变
  const grad = ctx.createRadialGradient(size * 0.5, size * 0.54, 40, size * 0.5, size * 0.5, size * 0.62);
  grad.addColorStop(0, '#5a3d27');
  grad.addColorStop(0.55, '#3f291a');
  grad.addColorStop(1, '#22150d');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // 确定性沙粒与干裂纹路（零 Math.random 视觉抖动）
  let s = 133791;
  const rand = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };

  for (let i = 0; i < 6500; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 0.8 + rand() * 2.4;
    ctx.fillStyle =
      rand() > 0.5
        ? `rgba(218, 168, 112, ${0.04 + rand() * 0.08})`
        : `rgba(18, 10, 6, ${0.06 + rand() * 0.12})`;
    ctx.fillRect(x, y, r, r);
  }

  // 淡沙盘战术标线（呼应「荒原赏金档案柜」桌面推演感）
  ctx.strokeStyle = 'rgba(212, 165, 98, 0.09)';
  ctx.lineWidth = 1.5;
  const step = size / 12;
  for (let i = 1; i < 12; i++) {
    ctx.beginPath();
    ctx.moveTo(i * step, 0);
    ctx.lineTo(i * step, size);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(0, i * step);
    ctx.lineTo(size, i * step);
    ctx.stroke();
  }

  // 战场中央阵线分割粉笔线与靴印/焦痕
  ctx.save();
  ctx.strokeStyle = 'rgba(235, 185, 116, 0.18)';
  ctx.lineWidth = 3;
  ctx.setLineDash([14, 12]);
  ctx.beginPath();
  ctx.moveTo(size * 0.49, size * 0.2);
  ctx.lineTo(size * 0.49, size * 0.84);
  ctx.stroke();
  ctx.restore();

  // 若干风蚀岩印与车辙弧线
  ctx.strokeStyle = 'rgba(25, 15, 9, 0.24)';
  ctx.lineWidth = 6;
  for (let k = 0; k < 4; k++) {
    ctx.beginPath();
    const yBase = size * (0.28 + k * 0.16);
    ctx.moveTo(0, yBase);
    ctx.bezierCurveTo(size * 0.35, yBase + 26, size * 0.65, yBase - 22, size, yBase + 14);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

export class DioramaWorld {
  public readonly scene: THREE.Scene;
  public readonly camera: THREE.PerspectiveCamera;
  public readonly rootGroup: THREE.Group;

  private readonly disposables: Array<{ dispose: () => void }> = [];
  private dustPoints: THREE.Points | null = null;
  private dustBasePositions: Float32Array | null = null;

  // 克制的短促受击微震（<= 120ms, <= 0.08 世界单位）
  private shakeTimeLeft = 0;
  private shakeDuration = 0.11;
  private shakeMagnitude = 0;
  private reduceMotion = false;
  private elapsed = 0;

  constructor(aspect: number) {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#18100a');
    this.scene.fog = new THREE.FogExp2('#1d130c', 0.042);

    this.camera = new THREE.PerspectiveCamera(32, Math.max(0.5, aspect), 0.1, 60);
    this.camera.position.copy(CAMERA_BASE_POS);
    this.camera.lookAt(CAMERA_LOOK_TARGET);

    this.rootGroup = new THREE.Group();
    this.scene.add(this.rootGroup);

    this.buildLights();
    this.buildSandTable();
    this.buildTableFrame();
    this.buildBackdropProps();
    this.buildDustParticles();
  }

  setReduceMotion(enabled: boolean): void {
    this.reduceMotion = enabled;
    if (enabled) {
      this.shakeTimeLeft = 0;
      this.camera.position.copy(CAMERA_BASE_POS);
      this.camera.lookAt(CAMERA_LOOK_TARGET);
    }
  }

  resize(width: number, height: number): void {
    const safeW = Math.max(1, width);
    const safeH = Math.max(1, height);
    this.camera.aspect = safeW / safeH;
    this.camera.updateProjectionMatrix();
  }

  /**
   * 仅在【开枪】或【狗击昏】时叠加的克制微震（绝不影响鼠标点选精度）
   */
  triggerMicroShake(magnitude = 0.065, durationSec = 0.11): void {
    if (this.reduceMotion) return;
    this.shakeMagnitude = Math.min(0.08, Math.max(this.shakeMagnitude, magnitude));
    this.shakeDuration = Math.min(0.12, Math.max(0.05, durationSec));
    this.shakeTimeLeft = this.shakeDuration;
  }

  update(dt: number): void {
    this.elapsed += dt;

    // 相机微震极速衰减回绝对固定机位
    if (this.shakeTimeLeft > 0 && !this.reduceMotion) {
      this.shakeTimeLeft = Math.max(0, this.shakeTimeLeft - dt);
      const decay = this.shakeTimeLeft / this.shakeDuration;
      const amp = this.shakeMagnitude * decay * decay;
      const ox = Math.sin(this.elapsed * 95) * amp;
      const oy = Math.cos(this.elapsed * 118) * amp * 0.65;
      this.camera.position.set(
        CAMERA_BASE_POS.x + ox,
        CAMERA_BASE_POS.y + oy,
        CAMERA_BASE_POS.z,
      );
      this.camera.lookAt(CAMERA_LOOK_TARGET);
    } else if (
      this.camera.position.x !== CAMERA_BASE_POS.x ||
      this.camera.position.y !== CAMERA_BASE_POS.y ||
      this.camera.position.z !== CAMERA_BASE_POS.z
    ) {
      this.camera.position.copy(CAMERA_BASE_POS);
      this.camera.lookAt(CAMERA_LOOK_TARGET);
      this.shakeMagnitude = 0;
    }

    // 柔和飘动焦土尘埃（护眼模式下暂停漂移）
    if (this.dustPoints && this.dustBasePositions && !this.reduceMotion) {
      const posAttr = this.dustPoints.geometry.getAttribute('position') as THREE.BufferAttribute;
      const arr = posAttr.array as Float32Array;
      for (let i = 0; i < arr.length; i += 3) {
        arr[i] += dt * 0.28;
        if (arr[i] > 9.5) arr[i] = -9.5;
        arr[i + 1] =
          this.dustBasePositions[i + 1] + Math.sin(this.elapsed * 0.7 + i * 0.31) * 0.14;
      }
      posAttr.needsUpdate = true;
    }
  }

  private track<T extends { dispose: () => void }>(res: T): T {
    this.disposables.push(res);
    return res;
  }

  private buildLights(): void {
    // 煤烟柔和天顶/地面补光
    const hemi = new THREE.HemisphereLight('#e5ba8a', '#2c180e', 0.68);
    this.scene.add(hemi);

    // 焦土夕阳暖金平行主光（2048x2048 软阴影）
    const sun = new THREE.DirectionalLight('#ffcf8a', 2.45);
    sun.position.set(-7.2, 11.5, 6.2);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.near = 2;
    sun.shadow.camera.far = 32;
    sun.shadow.camera.left = -9.5;
    sun.shadow.camera.right = 9.5;
    sun.shadow.camera.top = 7;
    sun.shadow.camera.bottom = -6;
    sun.shadow.bias = -0.0005;
    sun.shadow.normalBias = 0.025;
    this.scene.add(sun);

    // 暗锈红背轮廓光（勾勒立牌立体厚度切边！）
    const rim = new THREE.DirectionalLight('#b84426', 1.18);
    rim.position.set(5.8, 5.2, -7.8);
    this.scene.add(rim);

    // 桌面柔和前补光，确保立牌正面原画清晰锐利
    const frontFill = new THREE.DirectionalLight('#f4d2a4', 0.42);
    frontFill.position.set(0.5, 3.8, 10.5);
    this.scene.add(frontFill);
  }

  private buildSandTable(): void {
    const width = 18;
    const depth = 10;
    const geo = this.track(new THREE.PlaneGeometry(width, depth, 72, 40));
    geo.rotateX(-Math.PI / 2);

    // 仅在四周边缘隆起自然沙丘，中央站位走廊 (|x| < 5.7, |z| < 2.2) 严格保持 y = 0 平整
    const pos = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const edgeX = Math.max(0, (Math.abs(x) - 5.8) / 3.2);
      const edgeZ = Math.max(0, (Math.abs(z) - 2.3) / 2.7);
      const edgeFactor = Math.min(1, Math.hypot(edgeX, edgeZ));
      if (edgeFactor > 0.01) {
        const dune =
          (Math.sin(x * 0.75 + z * 0.5) * 0.24 + Math.cos(x * 0.42 - z * 0.9) * 0.18 + 0.34) *
          edgeFactor *
          edgeFactor;
        pos.setY(i, Math.max(0, dune));
      } else {
        pos.setY(i, 0);
      }
    }
    geo.computeVertexNormals();

    const sandTex = createGroundSandTexture();
    if (sandTex) this.track(sandTex);

    const mat = this.track(
      new THREE.MeshStandardMaterial({
        color: sandTex ? '#ffffff' : '#4a3221',
        map: sandTex ?? undefined,
        roughness: 0.94,
        metalness: 0.05,
      }),
    );

    const ground = new THREE.Mesh(geo, mat);
    ground.receiveShadow = true;
    ground.name = 'diorama_ground';
    this.rootGroup.add(ground);
  }

  private buildTableFrame(): void {
    // 战争沙盘胡桃木 + 锈铁护角桌沿边框
    const woodMat = this.track(
      new THREE.MeshStandardMaterial({
        color: '#2c1b11',
        roughness: 0.78,
        metalness: 0.18,
      }),
    );
    const ironMat = this.track(
      new THREE.MeshStandardMaterial({
        color: '#4e3525',
        roughness: 0.55,
        metalness: 0.68,
      }),
    );
    const brassMat = this.track(
      new THREE.MeshStandardMaterial({
        color: '#b78644',
        roughness: 0.38,
        metalness: 0.82,
      }),
    );

    const frontBackGeo = this.track(new THREE.BoxGeometry(19.1, 0.58, 0.55));
    const sideGeo = this.track(new THREE.BoxGeometry(0.55, 0.58, 10.6));

    const frontRail = new THREE.Mesh(frontBackGeo, woodMat);
    frontRail.position.set(0, -0.04, 5.25);
    frontRail.receiveShadow = true;
    this.rootGroup.add(frontRail);

    const backRail = new THREE.Mesh(frontBackGeo, woodMat);
    backRail.position.set(0, 0.06, -5.25);
    backRail.receiveShadow = true;
    this.rootGroup.add(backRail);

    const leftRail = new THREE.Mesh(sideGeo, woodMat);
    leftRail.position.set(-9.25, 0.02, 0);
    this.rootGroup.add(leftRail);

    const rightRail = new THREE.Mesh(sideGeo, woodMat);
    rightRail.position.set(9.25, 0.02, 0);
    this.rootGroup.add(rightRail);

    // 桌框四角锈铁包角 + 黄铜铆钉
    const cornerGeo = this.track(new THREE.BoxGeometry(0.95, 0.66, 0.95));
    const rivetGeo = this.track(new THREE.CylinderGeometry(0.06, 0.06, 0.08, 10));
    const corners: [number, number][] = [
      [-9.15, 5.15],
      [9.15, 5.15],
      [-9.15, -5.15],
      [9.15, -5.15],
    ];
    for (const [cx, cz] of corners) {
      const cap = new THREE.Mesh(cornerGeo, ironMat);
      cap.position.set(cx, 0.02, cz);
      this.rootGroup.add(cap);

      const rivet = new THREE.Mesh(rivetGeo, brassMat);
      rivet.position.set(cx, 0.37, cz);
      this.rootGroup.add(rivet);
    }
  }

  private buildBackdropProps(): void {
    const rustMat = this.track(
      new THREE.MeshStandardMaterial({
        color: '#6e3820',
        roughness: 0.72,
        metalness: 0.48,
      }),
    );
    const darkMetalMat = this.track(
      new THREE.MeshStandardMaterial({
        color: '#34261e',
        roughness: 0.65,
        metalness: 0.58,
      }),
    );
    const rockMat = this.track(
      new THREE.MeshStandardMaterial({
        color: '#3c291d',
        roughness: 0.96,
        metalness: 0.04,
      }),
    );
    const signFaceMat = this.track(
      new THREE.MeshStandardMaterial({
        color: '#b47c3c',
        roughness: 0.64,
        metalness: 0.25,
      }),
    );

    // 1. 左后方废土锈油桶组（立着 + 斜倒）
    const drumGeo = this.track(new THREE.CylinderGeometry(0.38, 0.39, 1.02, 14));
    const drum1 = new THREE.Mesh(drumGeo, rustMat);
    drum1.position.set(-6.15, 0.55, -3.25);
    drum1.rotation.z = 0.06;
    drum1.castShadow = true;
    drum1.receiveShadow = true;
    this.rootGroup.add(drum1);

    const drum2 = new THREE.Mesh(drumGeo, darkMetalMat);
    drum2.position.set(-5.3, 0.36, -3.55);
    drum2.rotation.set(0.18, 0.6, Math.PI * 0.48);
    drum2.castShadow = true;
    drum2.receiveShadow = true;
    this.rootGroup.add(drum2);

    // 2. 右后方斜歪荒原公路牌
    const postGeo = this.track(new THREE.CylinderGeometry(0.05, 0.06, 2.35, 8));
    const signGroup = new THREE.Group();
    signGroup.position.set(6.05, 0.1, -3.45);
    signGroup.rotation.set(-0.08, -0.32, 0.14);

    const post = new THREE.Mesh(postGeo, darkMetalMat);
    post.position.y = 1.15;
    post.castShadow = true;
    signGroup.add(post);

    const plateGeo = this.track(new THREE.BoxGeometry(0.86, 0.86, 0.05));
    const plate = new THREE.Mesh(plateGeo, signFaceMat);
    plate.position.set(0.04, 2.0, 0.03);
    plate.rotation.z = Math.PI / 4;
    plate.castShadow = true;
    signGroup.add(plate);
    this.rootGroup.add(signGroup);

    // 3. 后景残岩剪影（勾勒西部峡谷地平线）
    const rockGeo = this.track(new THREE.DodecahedronGeometry(1, 0));
    const rocks: Array<{ pos: [number, number, number]; scale: [number, number, number]; rot: number }> = [
      { pos: [-7.2, 0.5, -3.9], scale: [1.55, 0.95, 1.1], rot: 0.4 },
      { pos: [-2.1, 0.32, -4.15], scale: [1.3, 0.65, 0.95], rot: 1.1 },
      { pos: [1.85, 0.42, -4.2], scale: [1.65, 0.78, 1.0], rot: 2.3 },
      { pos: [7.25, 0.56, -3.85], scale: [1.45, 1.05, 1.15], rot: 0.8 },
    ];
    for (const r of rocks) {
      const mesh = new THREE.Mesh(rockGeo, rockMat);
      mesh.position.set(...r.pos);
      mesh.scale.set(...r.scale);
      mesh.rotation.y = r.rot;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.rootGroup.add(mesh);
    }

    // 4. 废弃木桩栅栏（后景中段）
    const stakeGeo = this.track(new THREE.BoxGeometry(0.11, 0.95, 0.11));
    const railGeo = this.track(new THREE.BoxGeometry(1.75, 0.08, 0.06));
    const fenceX = [-3.9, -2.55, 3.65, 4.95];
    for (let i = 0; i < fenceX.length; i++) {
      const stake = new THREE.Mesh(stakeGeo, rockMat);
      stake.position.set(fenceX[i], 0.46, -3.45);
      stake.rotation.z = (i % 2 === 0 ? 1 : -1) * 0.09;
      stake.castShadow = true;
      this.rootGroup.add(stake);
    }
    const barL = new THREE.Mesh(railGeo, darkMetalMat);
    barL.position.set(-3.22, 0.66, -3.43);
    barL.rotation.z = 0.04;
    this.rootGroup.add(barL);

    const barR = new THREE.Mesh(railGeo, darkMetalMat);
    barR.position.set(4.3, 0.64, -3.43);
    barR.rotation.z = -0.06;
    this.rootGroup.add(barR);
  }

  private buildDustParticles(): void {
    const count = 72;
    const positions = new Float32Array(count * 3);
    const base = new Float32Array(count * 3);

    let s = 88421;
    const rand = () => {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };

    for (let i = 0; i < count; i++) {
      const x = (rand() - 0.5) * 18;
      const y = 0.35 + rand() * 3.8;
      const z = -3.8 + rand() * 7.2;
      positions[i * 3] = x;
      positions[i * 3 + 1] = y;
      positions[i * 3 + 2] = z;
      base[i * 3] = x;
      base[i * 3 + 1] = y;
      base[i * 3 + 2] = z;
    }

    const geo = this.track(new THREE.BufferGeometry());
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = this.track(
      new THREE.PointsMaterial({
        color: '#f2c17d',
        size: 0.065,
        transparent: true,
        opacity: 0.36,
        depthWrite: false,
      }),
    );

    this.dustBasePositions = base;
    this.dustPoints = new THREE.Points(geo, mat);
    this.rootGroup.add(this.dustPoints);
  }

  dispose(): void {
    for (const d of this.disposables) {
      d.dispose();
    }
    this.disposables.length = 0;
    this.rootGroup.clear();
    this.scene.clear();
  }
}
