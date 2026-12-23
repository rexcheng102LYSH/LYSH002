/**
 * 《杀戮尖塔》同款分段红色贝塞尔瞄准箭链（TargetingArrowOverlay）
 *
 * - 单体攻击拖拽/选牌时，绘制 14 节沿二次贝塞尔曲线排布的粗墨线矢链 + 旋转箭头尖端；
 * - 锁定敌方 3D 立牌时瞬间点亮鲜红高亮并放大准星箭头；
 * - 自身/全屏技能拖拽越过释放线时显示暖金释放指示光弧；
 * - pointer-events: none 绝对不干扰点击或 Raycaster 拾取。
 */
import React from 'react';

export interface TargetingArrowState {
  startX: number;
  startY: number;
  endX: number;
  endY: number;
  locked: boolean;
  mode: 'attack' | 'self';
}

interface TargetingArrowOverlayProps {
  arrow: TargetingArrowState | null;
}

const SEGMENT_COUNT = 14;

export const TargetingArrowOverlay: React.FC<TargetingArrowOverlayProps> = ({ arrow }) => {
  if (!arrow) return null;

  const { startX, startY, endX, endY, locked, mode } = arrow;
  // 控制点向上拱起，复刻 StS 极具手感的高弧度瞄准箭链
  const ctrlX = startX + (endX - startX) * 0.25;
  const ctrlY = Math.min(startY, endY) - Math.max(95, Math.abs(endY - startY) * 0.45);

  const evalQuad = (t: number) => {
    const inv = 1 - t;
    const x = inv * inv * startX + 2 * inv * t * ctrlX + t * t * endX;
    const y = inv * inv * startY + 2 * inv * t * ctrlY + t * t * endY;
    const tx = 2 * inv * (ctrlX - startX) + 2 * t * (endX - ctrlX);
    const ty = 2 * inv * (ctrlY - startY) + 2 * t * (endY - ctrlY);
    const angleDeg = (Math.atan2(ty, tx) * 180) / Math.PI;
    return { x, y, angleDeg };
  };

  const segments: Array<{ x: number; y: number; angleDeg: number; scale: number; idx: number }> = [];
  for (let i = 1; i <= SEGMENT_COUNT; i++) {
    const t = i / (SEGMENT_COUNT + 1);
    const pt = evalQuad(t);
    const scale = 0.56 + t * 0.62;
    segments.push({ ...pt, scale, idx: i });
  }

  const tip = evalQuad(0.99);
  const fillMain =
    mode === 'self'
      ? locked
        ? '#fbbf24'
        : '#d9a04b'
      : locked
        ? '#ff3b2f'
        : '#d95738';
  const strokeMain = locked ? '#fff3d1' : '#24120c';

  return (
    <svg className="wl-targeting-arrow-svg" aria-hidden="true">
      {/* 箭链节点 */}
      {segments.map((seg) => (
        <g
          key={seg.idx}
          transform={`translate(${seg.x.toFixed(1)}, ${seg.y.toFixed(1)}) rotate(${seg.angleDeg.toFixed(1)}) scale(${seg.scale.toFixed(2)})`}
        >
          <rect
            x={-9}
            y={-5}
            width={18}
            height={10}
            rx={3}
            fill={fillMain}
            stroke={strokeMain}
            strokeWidth={1.8}
            opacity={locked ? 0.96 : 0.82}
          />
        </g>
      ))}

      {/* 尖锐西部赏金箭头尖端 */}
      <g
        transform={`translate(${endX.toFixed(1)}, ${endY.toFixed(1)}) rotate(${tip.angleDeg.toFixed(1)}) scale(${locked ? 1.24 : 1.0})`}
      >
        <polygon
          points="16,0 -13,-13 -7,0 -13,13"
          fill={fillMain}
          stroke={strokeMain}
          strokeWidth={2.2}
          strokeLinejoin="round"
        />
        {locked && (
          <circle
            cx={0}
            cy={0}
            r={22}
            fill="none"
            stroke={fillMain}
            strokeWidth={2}
            strokeDasharray="6 5"
            opacity={0.85}
          />
        )}
      </g>
    </svg>
  );
};
