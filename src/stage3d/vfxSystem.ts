/**
 * 并行发后即忘（Fire-and-Forget）3D VFX 特效池（VfxSystem）
 *
 * 绝不阻塞逻辑与输入，全部对象预分配池化，零 GC 抖动：
 * 1. 0.07s 枪口闪光 PointLight（瞬时照亮沙盘与立牌）；
 * 2. 0.09s 金橙曳光弹道线（枪口直抵弹孔世界坐标）；
 * 3. 3D 旋转黄铜弹壳（InstancedMesh 抛物线抛出 + 沙地二次弹跳驻留）；
 * 4. 弹孔背面纸/铁碎屑 + 火星粒子（InstancedMesh）；
 * 5. 弹孔持续 2.4s 袅袅淡烟发射器（InstancedMesh）；
 * 6. 0.22s 蓝铜护盾弧光（获得格挡 / 格挡吸伤）；
 * 7. 0.42s 狗击昏护主免溢出金色贴地冲击波环。
 */
import * as THREE from 'three';

interface ShellInstance {
  active: boolean;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  rot: THREE.Euler;
  angVel: THREE.Vector3;
  age: number;
  maxAge: number;
  bounces: number;
}

interface DebrisInstance {
  active: boolean;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  rot: THREE.Euler;
  angVel: THREE.Vector3;
  scale: number;
  age: number;
  maxAge: number;
  color: THREE.Color;
}

interface SmokeInstance {
  active: boolean;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  age: number;
  maxAge: number;
  baseScale: number;
}

interface SmokeEmitter {
  origin: THREE.Vector3;
  timeLeft: number;
  spawnAccum: number;
}

interface TracerSlot {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  age: number;
  maxAge: number;
  active: boolean;
}

interface ShieldSlot {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  age: number;
  maxAge: number;
  active: boolean;
}

interface RippleSlot {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  age: number;
  maxAge: number;
  active: boolean;
}

const MAX_SHELLS = 28;
const MAX_DEBRIS = 96;
const MAX_SMOKE = 72;
const MAX_TRACERS = 8;
const MAX_SHIELDS = 4;
const MAX_RIPPLES = 3;

export class VfxSystem {
  public readonly group: THREE.Group;

  private readonly disposables: Array<{ dispose: () => void }> = [];
  private readonly muzzleLight: THREE.PointLight;
  private muzzleFlashTimer = 0;

  private readonly shellMesh: THREE.InstancedMesh;
  private readonly shells: ShellInstance[];
  private shellCursor = 0;

  private readonly debrisMesh: THREE.InstancedMesh;
  private readonly debris: DebrisInstance[];
  private debrisCursor = 0;

  private readonly smokeMesh: THREE.InstancedMesh;
  private readonly smokes: SmokeInstance[];
  private smokeCursor = 0;
  private readonly smokeEmitters: SmokeEmitter[] = [];

  private readonly tracers: TracerSlot[] = [];
  private tracerCursor = 0;

  private readonly shields: ShieldSlot[] = [];
  private shieldCursor = 0;

  private readonly ripples: RippleSlot[] = [];
  private rippleCursor = 0;

  private readonly dummyObj = new THREE.Object3D();
  private readonly tempVecA = new THREE.Vector3();
  private readonly tempVecB = new THREE.Vector3();
  private readonly upAxis = new THREE.Vector3(0, 1, 0);

  private reduceMotion = false;

  constructor(scene: THREE.Scene) {
    this.group = new THREE.Group();
    this.group.name = 'diorama_vfx';
    scene.add(this.group);

    // 1. 瞬时枪口闪光点光源（0.07s）
    this.muzzleLight = new THREE.PointLight('#ffae38', 0, 10.5, 1.8);
    this.muzzleLight.position.set(-2.9, 1.5, 0.2);
    this.group.add(this.muzzleLight);

    // 2. 3D 黄铜弹壳池
    const shellGeo = this.track(new THREE.CylinderGeometry(0.026, 0.028, 0.11, 8));
    const shellMat = this.track(
      new THREE.MeshStandardMaterial({
        color: '#e8b648',
        roughness: 0.28,
        metalness: 0.92,
      }),
    );
    this.shellMesh = new THREE.InstancedMesh(shellGeo, shellMat, MAX_SHELLS);
    this.shellMesh.castShadow = true;
    this.shellMesh.frustumCulled = false;
    this.shells = Array.from({ length: MAX_SHELLS }, () => ({
      active: false,
      pos: new THREE.Vector3(),
      vel: new THREE.Vector3(),
      rot: new THREE.Euler(),
      angVel: new THREE.Vector3(),
      age: 0,
      maxAge: 3.4,
      bounces: 0,
    }));
    this.hideAllInstances(this.shellMesh, MAX_SHELLS);
    this.group.add(this.shellMesh);

    // 3. 纸/铁碎屑与火花粒子池
    const debrisGeo = this.track(new THREE.BoxGeometry(0.085, 0.06, 0.02));
    const debrisMat = this.track(
      new THREE.MeshStandardMaterial({
        color: '#ffffff',
        roughness: 0.65,
        metalness: 0.35,
      }),
    );
    this.debrisMesh = new THREE.InstancedMesh(debrisGeo, debrisMat, MAX_DEBRIS);
    this.debrisMesh.frustumCulled = false;
    this.debris = Array.from({ length: MAX_DEBRIS }, () => ({
      active: false,
      pos: new THREE.Vector3(),
      vel: new THREE.Vector3(),
      rot: new THREE.Euler(),
      angVel: new THREE.Vector3(),
      scale: 1,
      age: 0,
      maxAge: 0.65,
      color: new THREE.Color('#c9974c'),
    }));
    this.hideAllInstances(this.debrisMesh, MAX_DEBRIS);
    this.group.add(this.debrisMesh);

    // 4. 弹孔袅袅淡烟池
    const smokeGeo = this.track(new THREE.IcosahedronGeometry(0.075, 0));
    const smokeMat = this.track(
      new THREE.MeshBasicMaterial({
        color: '#b8a898',
        transparent: true,
        opacity: 0.32,
        depthWrite: false,
      }),
    );
    this.smokeMesh = new THREE.InstancedMesh(smokeGeo, smokeMat, MAX_SMOKE);
    this.smokeMesh.frustumCulled = false;
    this.smokes = Array.from({ length: MAX_SMOKE }, () => ({
      active: false,
      pos: new THREE.Vector3(),
      vel: new THREE.Vector3(),
      age: 0,
      maxAge: 1.1,
      baseScale: 1,
    }));
    this.hideAllInstances(this.smokeMesh, MAX_SMOKE);
    this.group.add(this.smokeMesh);

    // 5. 瞬间金橙曳光弹道线池
    const tracerGeo = this.track(new THREE.CylinderGeometry(0.022, 0.012, 1, 6));
    for (let i = 0; i < MAX_TRACERS; i++) {
      const mat = this.track(
        new THREE.MeshBasicMaterial({
          color: '#ffd26a',
          transparent: true,
          opacity: 0,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        }),
      );
      const mesh = new THREE.Mesh(tracerGeo, mat);
      mesh.visible = false;
      this.group.add(mesh);
      this.tracers.push({ mesh, mat, age: 0, maxAge: 0.09, active: false });
    }

    // 6. 蓝铜护盾弧光池
    const shieldGeo = this.track(
      new THREE.CylinderGeometry(1.15, 1.15, 2.15, 20, 1, true, -Math.PI * 0.34, Math.PI * 0.68),
    );
    for (let i = 0; i < MAX_SHIELDS; i++) {
      const mat = this.track(
        new THREE.MeshBasicMaterial({
          color: '#56c2e8',
          transparent: true,
          opacity: 0,
          side: THREE.DoubleSide,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        }),
      );
      const mesh = new THREE.Mesh(shieldGeo, mat);
      mesh.visible = false;
      this.group.add(mesh);
      this.shields.push({ mesh, mat, age: 0, maxAge: 0.24, active: false });
    }

    // 7. 狗击昏护主免溢出金色贴地冲击波环池
    const rippleGeo = this.track(new THREE.RingGeometry(0.55, 0.88, 40));
    rippleGeo.rotateX(-Math.PI / 2);
    for (let i = 0; i < MAX_RIPPLES; i++) {
      const mat = this.track(
        new THREE.MeshBasicMaterial({
          color: '#fbbf24',
          transparent: true,
          opacity: 0,
          side: THREE.DoubleSide,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        }),
      );
      const mesh = new THREE.Mesh(rippleGeo, mat);
      mesh.visible = false;
      this.group.add(mesh);
      this.ripples.push({ mesh, mat, age: 0, maxAge: 0.44, active: false });
    }
  }

  private track<T extends { dispose: () => void }>(res: T): T {
    this.disposables.push(res);
    return res;
  }

  private hideAllInstances(mesh: THREE.InstancedMesh, count: number): void {
    this.dummyObj.position.set(0, -100, 0);
    this.dummyObj.scale.set(0, 0, 0);
    this.dummyObj.updateMatrix();
    for (let i = 0; i < count; i++) {
      mesh.setMatrixAt(i, this.dummyObj.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  }

  setReduceMotion(enabled: boolean): void {
    this.reduceMotion = enabled;
  }

  /**
   * 【开枪】0ms 并发组合：枪口闪光 + 金橙曳光 + 3D 黄铜弹壳弹跳 + 背面纸铁碎屑 + 弹孔细烟
   */
  spawnGunshotCombo(muzzlePos: THREE.Vector3, impactPos: THREE.Vector3): void {
    // 1. 0.07s 枪口闪光 PointLight
    this.muzzleLight.position.copy(muzzlePos);
    this.muzzleLight.intensity = this.reduceMotion ? 3.5 : 9.2;
    this.muzzleFlashTimer = 0.075;

    // 2. 0.09s 金橙曳光弹道线
    const slot = this.tracers[this.tracerCursor % MAX_TRACERS];
    this.tracerCursor++;
    this.tempVecA.subVectors(impactPos, muzzlePos);
    const len = Math.max(0.1, this.tempVecA.length());
    this.tempVecB.addVectors(muzzlePos, impactPos).multiplyScalar(0.5);
    slot.mesh.position.copy(this.tempVecB);
    slot.mesh.scale.set(1, len, 1);
    slot.mesh.quaternion.setFromUnitVectors(this.upAxis, this.tempVecA.normalize());
    slot.mat.opacity = 0.95;
    slot.mesh.visible = true;
    slot.age = 0;
    slot.maxAge = 0.09;
    slot.active = true;

    // 3. 抛出 1 枚旋转 3D 黄铜弹壳（向右后上方弹飞并落沙弹跳）
    this.spawnBrassShell(muzzlePos);

    // 4. 弹孔背面飞出 9 片磨损硬纸/铁碎屑 + 4 粒灼热火星
    const debrisCount = this.reduceMotion ? 4 : 11;
    for (let i = 0; i < debrisCount; i++) {
      const isSpark = i < 4;
      this.spawnDebrisPiece(
        impactPos,
        new THREE.Vector3(
          2.2 + Math.random() * 3.8,
          1.2 + Math.random() * 2.8,
          (Math.random() - 0.5) * 3.4,
        ),
        isSpark ? '#ffb833' : i % 2 === 0 ? '#6e4e34' : '#33241c',
        isSpark ? 0.55 : 0.95 + Math.random() * 0.55,
      );
    }

    // 5. 弹孔持续 2.4s 轻烟
    this.smokeEmitters.push({
      origin: impactPos.clone(),
      timeLeft: this.reduceMotion ? 1.0 : 2.4,
      spawnAccum: 0.12,
    });
    if (this.smokeEmitters.length > 14) {
      this.smokeEmitters.shift();
    }
  }

  private spawnBrassShell(origin: THREE.Vector3): void {
    const sh = this.shells[this.shellCursor % MAX_SHELLS];
    this.shellCursor++;
    sh.active = true;
    sh.pos.set(origin.x - 0.15, origin.y + 0.05, origin.z + 0.08);
    sh.vel.set(
      -0.6 + Math.random() * 1.4,
      2.4 + Math.random() * 1.1,
      1.35 + Math.random() * 1.1,
    );
    sh.rot.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
    sh.angVel.set(14 + Math.random() * 10, 8 + Math.random() * 8, 16 + Math.random() * 10);
    sh.age = 0;
    sh.maxAge = 3.6;
    sh.bounces = 0;
  }

  /**
   * 【犬咬】猩红爪光与火星碎屑爆发
   */
  spawnClawBurst(impactPos: THREE.Vector3): void {
    const count = this.reduceMotion ? 4 : 10;
    for (let i = 0; i < count; i++) {
      this.spawnDebrisPiece(
        impactPos,
        new THREE.Vector3(
          (Math.random() - 0.35) * 4.4,
          1.4 + Math.random() * 2.4,
          (Math.random() - 0.5) * 2.8,
        ),
        i % 2 === 0 ? '#ef4444' : '#fb923c',
        0.7 + Math.random() * 0.5,
      );
    }
  }

  /**
   * 通用近战 / 敌方受击尘土火星爆发
   */
  spawnMeleeSparks(impactPos: THREE.Vector3, colorHex = '#f5d0a0'): void {
    const count = this.reduceMotion ? 3 : 7;
    for (let i = 0; i < count; i++) {
      this.spawnDebrisPiece(
        impactPos,
        new THREE.Vector3(
          (Math.random() - 0.5) * 3.8,
          1.2 + Math.random() * 2.2,
          (Math.random() - 0.5) * 2.6,
        ),
        colorHex,
        0.65 + Math.random() * 0.45,
      );
    }
  }

  /**
   * 蓝铜护盾弧光闪现（获得格挡 / 格挡吸伤）
   */
  spawnBlockShield(anchorPos: THREE.Vector3, facing: 1 | -1 = 1): void {
    const slot = this.shields[this.shieldCursor % MAX_SHIELDS];
    this.shieldCursor++;
    slot.mesh.position.set(anchorPos.x + facing * 0.32, 1.18, anchorPos.z + 0.1);
    slot.mesh.rotation.y = facing > 0 ? Math.PI * 0.48 : -Math.PI * 0.48;
    slot.mesh.scale.set(0.85, 0.9, 0.85);
    slot.mat.opacity = 0.65;
    slot.mesh.visible = true;
    slot.age = 0;
    slot.maxAge = 0.24;
    slot.active = true;
  }

  /**
   * 狗触发【击昏】且挡下溢出伤害时，在地面炸开金色防溢冲击波环
   */
  spawnGuardOverflowRipple(dogFootPos: THREE.Vector3): void {
    const slot = this.ripples[this.rippleCursor % MAX_RIPPLES];
    this.rippleCursor++;
    slot.mesh.position.set(dogFootPos.x, 0.045, dogFootPos.z);
    slot.mesh.scale.set(0.4, 1, 0.4);
    slot.mat.opacity = 0.92;
    slot.mesh.visible = true;
    slot.age = 0;
    slot.maxAge = 0.44;
    slot.active = true;

    // 同步炸出一圈金色火花
    const count = this.reduceMotion ? 5 : 14;
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2;
      this.spawnDebrisPiece(
        new THREE.Vector3(dogFootPos.x, 0.35, dogFootPos.z),
        new THREE.Vector3(Math.cos(a) * 3.6, 1.8 + Math.random() * 1.4, Math.sin(a) * 3.6),
        '#fbbf24',
        0.72,
      );
    }
  }

  private spawnDebrisPiece(
    origin: THREE.Vector3,
    vel: THREE.Vector3,
    colorHex: string,
    scale: number,
  ): void {
    const d = this.debris[this.debrisCursor % MAX_DEBRIS];
    this.debrisCursor++;
    d.active = true;
    d.pos.copy(origin);
    d.vel.copy(vel);
    d.rot.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
    d.angVel.set((Math.random() - 0.5) * 16, (Math.random() - 0.5) * 16, (Math.random() - 0.5) * 16);
    d.scale = scale;
    d.age = 0;
    d.maxAge = 0.52 + Math.random() * 0.35;
    d.color.set(colorHex);
  }

  private spawnSmokePuff(origin: THREE.Vector3): void {
    const s = this.smokes[this.smokeCursor % MAX_SMOKE];
    this.smokeCursor++;
    s.active = true;
    s.pos.set(
      origin.x + (Math.random() - 0.5) * 0.07,
      origin.y + (Math.random() - 0.5) * 0.05,
      origin.z + 0.06,
    );
    s.vel.set(0.18 + Math.random() * 0.22, 0.72 + Math.random() * 0.42, (Math.random() - 0.5) * 0.14);
    s.age = 0;
    s.maxAge = 0.95 + Math.random() * 0.45;
    s.baseScale = 0.55 + Math.random() * 0.55;
  }

  clearAll(): void {
    this.muzzleFlashTimer = 0;
    this.muzzleLight.intensity = 0;
    this.smokeEmitters.length = 0;
    for (const s of this.shells) s.active = false;
    for (const d of this.debris) d.active = false;
    for (const m of this.smokes) m.active = false;
    for (const t of this.tracers) {
      t.active = false;
      t.mesh.visible = false;
    }
    for (const sh of this.shields) {
      sh.active = false;
      sh.mesh.visible = false;
    }
    for (const r of this.ripples) {
      r.active = false;
      r.mesh.visible = false;
    }
    this.hideAllInstances(this.shellMesh, MAX_SHELLS);
    this.hideAllInstances(this.debrisMesh, MAX_DEBRIS);
    this.hideAllInstances(this.smokeMesh, MAX_SMOKE);
  }

  update(dt: number): void {
    // 1. 枪口闪光快速衰减
    if (this.muzzleFlashTimer > 0) {
      this.muzzleFlashTimer = Math.max(0, this.muzzleFlashTimer - dt);
      const t = this.muzzleFlashTimer / 0.075;
      this.muzzleLight.intensity = (this.reduceMotion ? 3.5 : 9.2) * t * t;
    } else if (this.muzzleLight.intensity !== 0) {
      this.muzzleLight.intensity = 0;
    }

    // 2. 曳光弹道衰减
    for (const tr of this.tracers) {
      if (!tr.active) continue;
      tr.age += dt;
      if (tr.age >= tr.maxAge) {
        tr.active = false;
        tr.mesh.visible = false;
      } else {
        tr.mat.opacity = 1 - tr.age / tr.maxAge;
      }
    }

    // 3. 蓝铜护盾弧光
    for (const sh of this.shields) {
      if (!sh.active) continue;
      sh.age += dt;
      if (sh.age >= sh.maxAge) {
        sh.active = false;
        sh.mesh.visible = false;
      } else {
        const p = sh.age / sh.maxAge;
        const sc = 0.85 + p * 0.25;
        sh.mesh.scale.set(sc, 0.9 + p * 0.14, sc);
        sh.mat.opacity = (1 - p) * 0.65;
      }
    }

    // 4. 狗击昏免溢出金色波纹环
    for (const rp of this.ripples) {
      if (!rp.active) continue;
      rp.age += dt;
      if (rp.age >= rp.maxAge) {
        rp.active = false;
        rp.mesh.visible = false;
      } else {
        const p = rp.age / rp.maxAge;
        const sc = 0.45 + p * 3.1;
        rp.mesh.scale.set(sc, 1, sc);
        rp.mat.opacity = (1 - p) * (1 - p) * 0.92;
      }
    }

    // 5. 3D 黄铜弹壳物理弹跳更新
    let shellDirty = false;
    for (let i = 0; i < MAX_SHELLS; i++) {
      const sh = this.shells[i];
      if (!sh.active) continue;
      shellDirty = true;
      sh.age += dt;
      if (sh.age >= sh.maxAge) {
        sh.active = false;
        this.dummyObj.position.set(0, -100, 0);
        this.dummyObj.scale.set(0, 0, 0);
        this.dummyObj.updateMatrix();
        this.shellMesh.setMatrixAt(i, this.dummyObj.matrix);
        continue;
      }
      if (sh.bounces < 3) {
        sh.vel.y -= 17.5 * dt;
        sh.pos.addScaledVector(sh.vel, dt);
        sh.rot.x += sh.angVel.x * dt;
        sh.rot.y += sh.angVel.y * dt;
        sh.rot.z += sh.angVel.z * dt;
        if (sh.pos.y <= 0.03) {
          sh.pos.y = 0.03;
          sh.bounces++;
          if (sh.bounces < 3 && Math.abs(sh.vel.y) > 0.65) {
            sh.vel.y = -sh.vel.y * 0.42;
            sh.vel.x *= 0.65;
            sh.vel.z *= 0.65;
            sh.angVel.multiplyScalar(0.55);
          } else {
            sh.vel.set(0, 0, 0);
            sh.angVel.set(0, 0, 0);
            sh.rot.x = Math.PI / 2;
          }
        }
      }
      const fadeScale = sh.age > sh.maxAge - 0.5 ? Math.max(0, (sh.maxAge - sh.age) / 0.5) : 1;
      this.dummyObj.position.copy(sh.pos);
      this.dummyObj.rotation.copy(sh.rot);
      this.dummyObj.scale.setScalar(fadeScale);
      this.dummyObj.updateMatrix();
      this.shellMesh.setMatrixAt(i, this.dummyObj.matrix);
    }
    if (shellDirty) this.shellMesh.instanceMatrix.needsUpdate = true;

    // 6. 纸/铁碎屑粒子更新
    let debrisDirty = false;
    for (let i = 0; i < MAX_DEBRIS; i++) {
      const d = this.debris[i];
      if (!d.active) continue;
      debrisDirty = true;
      d.age += dt;
      if (d.age >= d.maxAge) {
        d.active = false;
        this.dummyObj.position.set(0, -100, 0);
        this.dummyObj.scale.set(0, 0, 0);
        this.dummyObj.updateMatrix();
        this.debrisMesh.setMatrixAt(i, this.dummyObj.matrix);
        continue;
      }
      d.vel.y -= 14.5 * dt;
      d.pos.addScaledVector(d.vel, dt);
      if (d.pos.y < 0.02) {
        d.pos.y = 0.02;
        d.vel.y = -d.vel.y * 0.25;
        d.vel.x *= 0.6;
        d.vel.z *= 0.6;
      }
      d.rot.x += d.angVel.x * dt;
      d.rot.y += d.angVel.y * dt;
      d.rot.z += d.angVel.z * dt;
      const sc = d.scale * (1 - d.age / d.maxAge);
      this.dummyObj.position.copy(d.pos);
      this.dummyObj.rotation.copy(d.rot);
      this.dummyObj.scale.setScalar(Math.max(0.01, sc));
      this.dummyObj.updateMatrix();
      this.debrisMesh.setMatrixAt(i, this.dummyObj.matrix);
      this.debrisMesh.setColorAt(i, d.color);
    }
    if (debrisDirty) {
      this.debrisMesh.instanceMatrix.needsUpdate = true;
      if (this.debrisMesh.instanceColor) {
        this.debrisMesh.instanceColor.needsUpdate = true;
      }
    }

    // 7. 弹孔余烟发射与飘散
    for (let i = this.smokeEmitters.length - 1; i >= 0; i--) {
      const em = this.smokeEmitters[i];
      em.timeLeft -= dt;
      em.spawnAccum += dt;
      if (em.spawnAccum >= 0.14) {
        em.spawnAccum = 0;
        this.spawnSmokePuff(em.origin);
      }
      if (em.timeLeft <= 0) {
        this.smokeEmitters.splice(i, 1);
      }
    }

    let smokeDirty = false;
    for (let i = 0; i < MAX_SMOKE; i++) {
      const s = this.smokes[i];
      if (!s.active) continue;
      smokeDirty = true;
      s.age += dt;
      if (s.age >= s.maxAge) {
        s.active = false;
        this.dummyObj.position.set(0, -100, 0);
        this.dummyObj.scale.set(0, 0, 0);
        this.dummyObj.updateMatrix();
        this.smokeMesh.setMatrixAt(i, this.dummyObj.matrix);
        continue;
      }
      s.pos.addScaledVector(s.vel, dt);
      const p = s.age / s.maxAge;
      const sc = s.baseScale * (0.45 + p * 1.45) * (1 - p * 0.78);
      this.dummyObj.position.copy(s.pos);
      this.dummyObj.rotation.set(p * 1.5, p * 2.2, 0);
      this.dummyObj.scale.setScalar(Math.max(0.01, sc));
      this.dummyObj.updateMatrix();
      this.smokeMesh.setMatrixAt(i, this.dummyObj.matrix);
    }
    if (smokeDirty) this.smokeMesh.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    this.clearAll();
    for (const d of this.disposables) {
      d.dispose();
    }
    this.disposables.length = 0;
    this.group.clear();
  }
}
