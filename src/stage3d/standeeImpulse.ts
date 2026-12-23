/**
 * 轻量高刚度发后即忘（Fire-and-Forget）立牌微物理弹簧冲击器
 *
 * 设计铁律（严格对齐《杀戮尖塔》极速手感）：
 * - 绝不做阻塞式骨骼动画或位移表演；
 * - 所有攻击前倾、开枪后坐、受击小跳均为高刚度短周期弹簧脉冲（~140ms 收束）；
 * - 连续 1 秒内连打多张牌时脉冲自然叠加并做软限幅，绝不发散、不产生 NaN、不吞输入；
 * - 击昏与阵亡通过切换目标倾角（targetTiltX）实现干脆拍倒在沙地，永不卡手。
 */

export type StandeePosture = 'standing' | 'stunned' | 'dead';

export interface StandeePose {
  offsetX: number;
  offsetY: number;
  offsetZ: number;
  /** 正值 = 向后仰/后倒（正面朝天）；负值 = 向前倾/前扑拍地 */
  tiltX: number;
  /** 绕 Z 轴侧倾：负值 = 顶部偏向 +X（向右前倾）；正值 = 顶部偏向 -X（向左后倾） */
  tiltZ: number;
  /** 悬停瞄准迎向偏航角（rad） */
  yawY: number;
}

export interface StandeeImpulseConfig {
  /** 水平/倾角弹簧刚度（默认 780 -> ~140ms 快速收敛） */
  stiffness: number;
  /** 阻尼系数（默认 40 -> 干脆回弹带极轻微木牌颤动） */
  damping: number;
  /** 竖直小跳重力加速度 */
  gravity: number;
  /** 倾角拍倒刚度（击昏/阵亡用，干脆利落拍地） */
  slamStiffness: number;
  slamDamping: number;
}

const DEFAULT_CONFIG: StandeeImpulseConfig = {
  stiffness: 780,
  damping: 40,
  gravity: 26,
  slamStiffness: 260,
  slamDamping: 22,
};

const MAX_SUBSTEP = 1 / 120;
const MAX_FRAME_DT = 0.05;

function clamp(v: number, min: number, max: number): number {
  if (!Number.isFinite(v)) return 0;
  return v < min ? min : v > max ? max : v;
}

export class StandeeImpulse {
  private readonly cfg: StandeeImpulseConfig;

  private offsetX = 0;
  private offsetY = 0;
  private offsetZ = 0;
  private tiltX = 0;
  private tiltZ = 0;
  private yawY = 0;

  private velX = 0;
  private velY = 0;
  private velZ = 0;
  private velTiltX = 0;
  private velTiltZ = 0;

  private targetTiltX = 0;
  private targetTiltZ = 0;
  private targetYawY = 0;

  private posture: StandeePosture = 'standing';
  private reduceMotion = false;

  constructor(config?: Partial<StandeeImpulseConfig>) {
    this.cfg = { ...DEFAULT_CONFIG, ...config };
  }

  setReduceMotion(enabled: boolean): void {
    this.reduceMotion = enabled;
  }

  getPosture(): StandeePosture {
    return this.posture;
  }

  getPose(): StandeePose {
    return {
      offsetX: this.offsetX,
      offsetY: this.offsetY,
      offsetZ: this.offsetZ,
      tiltX: this.tiltX,
      tiltZ: this.tiltZ,
      yawY: this.yawY,
    };
  }

  setTargetYaw(yawRad: number): void {
    this.targetYawY = clamp(yawRad, -0.35, 0.35);
  }

  /**
   * 攻击前扑脉冲：向目标方向轻推 +0.32 并干脆前倾，随后极速弹回原位
   * @param directionX +1 表示向右攻击（我方打敌人），-1 表示向左攻击（敌人打我方）
   */
  triggerAttackLunge(directionX: 1 | -1, power = 1): void {
    if (this.posture !== 'standing') return;
    const scale = (this.reduceMotion ? 0.35 : 1) * clamp(power, 0.5, 1.5);
    // 直接叠加瞬时偏移与回弹初速，确保首帧即可见力度感
    this.offsetX = clamp(this.offsetX + directionX * 0.16 * scale, -0.75, 0.75);
    this.velX = clamp(this.velX + directionX * 6.2 * scale, -14, 14);
    this.velY = clamp(Math.max(this.velY, 1.45 * scale), 0, 5.5);
    // 顶部朝攻击方向微倾
    this.velTiltZ = clamp(this.velTiltZ - directionX * 4.4 * scale, -10, 10);
    this.velTiltX = clamp(this.velTiltX - 2.4 * scale, -9, 9);
  }

  /**
   * 开枪后坐力：女枪手微后挫 + 微后仰迅速回正
   * @param shootingDirectionX +1 表示向右开枪，后坐方向为 -1
   */
  triggerGunRecoil(shootingDirectionX: 1 | -1 = 1): void {
    if (this.posture !== 'standing') return;
    const scale = this.reduceMotion ? 0.35 : 1;
    const recoilDir = -shootingDirectionX;
    this.offsetX = clamp(this.offsetX + recoilDir * 0.11 * scale, -0.75, 0.75);
    this.velX = clamp(this.velX + recoilDir * 4.6 * scale, -12, 12);
    this.velY = clamp(Math.max(this.velY, 0.9 * scale), 0, 4.5);
    this.velTiltZ = clamp(this.velTiltZ - recoilDir * 3.6 * scale, -9, 9);
    this.velTiltX = clamp(this.velTiltX + 3.4 * scale, -9, 9);
  }

  /**
   * 受击脉冲：瞬间小跳 + 后仰，支持高频连击自然叠加
   * @param impactDirectionX +1 表示受击冲量向右（如敌人被左侧子弹击中）
   * @param heavy 是否为强力打击（开枪 / 重锤等）
   */
  triggerHit(impactDirectionX: 1 | -1, heavy = false): void {
    const scale = this.reduceMotion ? 0.38 : 1;
    const kick = heavy ? 1.55 : 1.0;

    this.offsetX = clamp(this.offsetX + impactDirectionX * 0.12 * kick * scale, -0.82, 0.82);
    this.velX = clamp(this.velX + impactDirectionX * 5.2 * kick * scale, -15, 15);
    this.velY = clamp(this.velY * 0.4 + (heavy ? 2.45 : 1.8) * scale, 0, 6.2);
    this.velZ = clamp(this.velZ - 1.4 * kick * scale, -6, 6);

    // 立牌向后仰弹（heavy 对应 ~0.52 rad 级干脆后仰，普通 ~0.32 rad 级）
    this.tiltX = clamp(this.tiltX + (heavy ? 0.18 : 0.11) * scale, -1.52, 1.55);
    this.velTiltX = clamp(this.velTiltX + (heavy ? 11.5 : 7.2) * scale, -18, 18);
    this.velTiltZ = clamp(this.velTiltZ - impactDirectionX * 5.5 * kick * scale, -12, 12);
  }

  /**
   * 格挡/上盾稳身反馈：轻垫步稳住下盘
   */
  triggerBlockBrace(): void {
    if (this.posture !== 'standing') return;
    const scale = this.reduceMotion ? 0.35 : 1;
    this.velY = clamp(Math.max(this.velY, 1.05 * scale), 0, 4);
    this.velTiltX = clamp(this.velTiltX - 1.8 * scale, -8, 8);
  }

  /**
   * 切换非阻塞目标姿态（站立 / 阿拉斯加前扑击昏 / 敌人向后砸倒）
   */
  setPosture(next: StandeePosture, immediate = false): void {
    if (next === this.posture && !immediate) return;
    const prev = this.posture;
    this.posture = next;

    if (next === 'standing') {
      this.targetTiltX = 0;
      this.targetTiltZ = 0;
      if (immediate) {
        this.tiltX = 0;
        this.tiltZ = 0;
        this.velTiltX = 0;
        this.velTiltZ = 0;
        this.offsetX = 0;
        this.offsetY = 0;
        this.offsetZ = 0;
        this.velX = 0;
        this.velY = 0;
        this.velZ = 0;
      }
      return;
    }

    if (next === 'stunned') {
      // 阿拉斯加【击昏】：前侧拍倒在沙地（tiltX -> -1.38 rad）
      this.targetTiltX = -1.38;
      this.targetTiltZ = -0.14;
      if (immediate) {
        this.tiltX = this.targetTiltX;
        this.tiltZ = this.targetTiltZ;
        this.velTiltX = 0;
        this.velTiltZ = 0;
      } else if (prev === 'standing') {
        this.velTiltX = clamp(this.velTiltX - 9.5, -18, 18);
        this.velY = clamp(Math.max(this.velY, 1.5), 0, 5);
      }
      return;
    }

    // 敌人阵亡：干脆向后砸倒（tiltX -> +1.45 rad，正面朝天清晰露出弹孔）
    this.targetTiltX = 1.45;
    this.targetTiltZ = -0.08;
    if (immediate) {
      this.tiltX = this.targetTiltX;
      this.tiltZ = this.targetTiltZ;
      this.velTiltX = 0;
      this.velTiltZ = 0;
    } else if (prev !== 'dead') {
      this.velTiltX = clamp(this.velTiltX + 11.5, -18, 22);
      this.velY = clamp(Math.max(this.velY, 1.75), 0, 5.5);
    }
  }

  /**
   * 固定子步长推进微物理状态（在任意帧率下绝对稳定）
   */
  step(dtSeconds: number): StandeePose {
    const totalDt = clamp(dtSeconds, 0, MAX_FRAME_DT);
    if (totalDt <= 0) return this.getPose();

    const substeps = Math.max(1, Math.ceil(totalDt / MAX_SUBSTEP));
    const dt = totalDt / substeps;
    const isSlamming = this.posture !== 'standing';
    const rotK = isSlamming ? this.cfg.slamStiffness : this.cfg.stiffness;
    const rotC = isSlamming ? this.cfg.slamDamping : this.cfg.damping;

    for (let i = 0; i < substeps; i++) {
      // X 轴位置弹簧回中
      const ax = -this.cfg.stiffness * this.offsetX - this.cfg.damping * this.velX;
      this.velX = clamp(this.velX + ax * dt, -22, 22);
      this.offsetX = clamp(this.offsetX + this.velX * dt, -0.85, 0.85);

      // Z 轴位置弹簧回中
      const az = -this.cfg.stiffness * this.offsetZ - this.cfg.damping * this.velZ;
      this.velZ = clamp(this.velZ + az * dt, -14, 14);
      this.offsetZ = clamp(this.offsetZ + this.velZ * dt, -0.45, 0.45);

      // Y 轴弹跳 + 沙地着陆小回弹
      if (this.offsetY > 0 || this.velY > 0) {
        this.velY -= this.cfg.gravity * dt;
        this.offsetY += this.velY * dt;
        if (this.offsetY <= 0) {
          this.offsetY = 0;
          if (Math.abs(this.velY) > 0.75) {
            this.velY = -this.velY * 0.22;
          } else {
            this.velY = 0;
          }
        } else if (this.offsetY > 0.85) {
          this.offsetY = 0.85;
          this.velY = Math.min(0, this.velY);
        }
      }

      // 前后倾角 tiltX
      const aTiltX = -rotK * (this.tiltX - this.targetTiltX) - rotC * this.velTiltX;
      this.velTiltX = clamp(this.velTiltX + aTiltX * dt, -26, 26);
      this.tiltX = clamp(this.tiltX + this.velTiltX * dt, -1.52, 1.56);

      // 左右侧倾 tiltZ
      const aTiltZ = -rotK * (this.tiltZ - this.targetTiltZ) - rotC * this.velTiltZ;
      this.velTiltZ = clamp(this.velTiltZ + aTiltZ * dt, -20, 20);
      this.tiltZ = clamp(this.tiltZ + this.velTiltZ * dt, -0.75, 0.75);

      // 悬停迎向偏航（一阶平滑追踪）
      const yawAlpha = 1 - Math.exp(-16 * dt);
      this.yawY += (this.targetYawY - this.yawY) * yawAlpha;
    }

    return this.getPose();
  }

  /**
   * 判断弹簧是否已经基本收束静止
   */
  isSettled(epsilon = 0.015): boolean {
    return (
      Math.abs(this.offsetX) < epsilon &&
      Math.abs(this.offsetY) < epsilon &&
      Math.abs(this.offsetZ) < epsilon &&
      Math.abs(this.tiltX - this.targetTiltX) < epsilon &&
      Math.abs(this.tiltZ - this.targetTiltZ) < epsilon &&
      Math.abs(this.velX) < epsilon * 4 &&
      Math.abs(this.velY) < epsilon * 4 &&
      Math.abs(this.velTiltX) < epsilon * 4 &&
      Math.abs(this.velTiltZ) < epsilon * 4
    );
  }
}
