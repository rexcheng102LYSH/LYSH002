/**
 * 立体厚度立牌几何体构建器（纯 TS Alpha 轮廓提取 + Three.js ExtrudeGeometry）
 *
 * 能力：
 * 1. 从透明 PNG / 程序化画布的 RGBA 像素自动提取简化外轮廓并挤出带倒角的真实 3D 厚度；
 * 2. 对无透明底占位 JPG 自动优雅降级为切角铆钉废土厚铁牌（零白图、零硬锯齿）；
 * 3. 正反面自动映射归一化原画 UV，侧面独立材质槽映射磨损纸板/锈铁切边；
 * 4. 轮廓提取核心 extractAlphaContour 零 DOM 依赖，可直接由 Vitest 单元测试。
 */
import * as THREE from 'three';

export interface Point2D {
  x: number;
  y: number;
}

export interface AlphaContourResult {
  /** 是否检测到真实透明通道（false 表示不透明底图，应降级为切角铆钉铁牌） */
  isTransparentCutout: boolean;
  /** 归一化 [0, 1] 闭合轮廓点（x: 左->右, y: 下->上，已做 RDP 简化） */
  points: Point2D[];
  /** 不透明像素占比 */
  opaqueRatio: number;
}

export interface ContourExtractOptions {
  alphaThreshold?: number;
  gridWidth?: number;
  gridHeight?: number;
  simplifyEpsilon?: number;
}

function perpDistance(p: Point2D, a: Point2D, b: Point2D): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-10) {
    return Math.hypot(p.x - a.x, p.y - a.y);
  }
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

function rdpOpen(pts: Point2D[], eps: number): Point2D[] {
  if (pts.length <= 2) return pts;
  let maxDist = -1;
  let splitIdx = 0;
  const first = pts[0];
  const last = pts[pts.length - 1];
  for (let i = 1; i < pts.length - 1; i++) {
    const d = perpDistance(pts[i], first, last);
    if (d > maxDist) {
      maxDist = d;
      splitIdx = i;
    }
  }
  if (maxDist > eps) {
    const left = rdpOpen(pts.slice(0, splitIdx + 1), eps);
    const right = rdpOpen(pts.slice(splitIdx), eps);
    return [...left.slice(0, -1), ...right];
  }
  return [first, last];
}

function simplifyClosedPolygon(pts: Point2D[], eps: number): Point2D[] {
  if (pts.length <= 4) return pts;
  // 找最远的一对点把闭合环拆成两条开放折线分别做 RDP
  let idxA = 0;
  let idxB = Math.floor(pts.length / 2);
  let maxD = -1;
  for (let i = 0; i < pts.length; i++) {
    const d = Math.hypot(pts[i].x - pts[0].x, pts[i].y - pts[0].y);
    if (d > maxD) {
      maxD = d;
      idxB = i;
    }
  }
  if (idxB === idxA || idxB === pts.length - 1) {
    idxB = Math.floor(pts.length / 2);
  }
  const chain1 = pts.slice(idxA, idxB + 1);
  const chain2 = [...pts.slice(idxB), pts[0]];
  const s1 = rdpOpen(chain1, eps);
  const s2 = rdpOpen(chain2, eps);
  const merged = [...s1.slice(0, -1), ...s2.slice(0, -1)];
  return merged.length >= 3 ? merged : pts.slice(0, Math.min(pts.length, 8));
}

function createChamferRectNormalized(chamfer = 0.07): Point2D[] {
  const c = Math.max(0.02, Math.min(0.2, chamfer));
  return [
    { x: c, y: 0 },
    { x: 1 - c, y: 0 },
    { x: 1, y: c },
    { x: 1, y: 1 - c },
    { x: 1 - c, y: 1 },
    { x: c, y: 1 },
    { x: 0, y: 1 - c },
    { x: 0, y: c },
  ];
}

/**
 * 纯 TS 从 RGBA 像素数组提取主连通区域的外轮廓（零 DOM / Canvas 依赖）
 */
export function extractAlphaContour(
  rgba: Uint8ClampedArray,
  imgWidth: number,
  imgHeight: number,
  options?: ContourExtractOptions,
): AlphaContourResult {
  const threshold = options?.alphaThreshold ?? 40;
  const gw = Math.max(16, Math.min(96, options?.gridWidth ?? 64));
  const gh = Math.max(16, Math.min(120, options?.gridHeight ?? 80));
  const eps = options?.simplifyEpsilon ?? 0.015;

  if (imgWidth <= 0 || imgHeight <= 0 || rgba.length < imgWidth * imgHeight * 4) {
    return {
      isTransparentCutout: false,
      points: createChamferRectNormalized(),
      opaqueRatio: 1,
    };
  }

  // 1. 降采样至二值栅格（+1 圈零填充，确保边界不越界）
  const pw = gw + 2;
  const ph = gh + 2;
  const rawMask = new Uint8Array(pw * ph);
  let opaqueCount = 0;

  for (let gy = 0; gy < gh; gy++) {
    const sy = Math.min(imgHeight - 1, Math.floor(((gy + 0.5) / gh) * imgHeight));
    for (let gx = 0; gx < gw; gx++) {
      const sx = Math.min(imgWidth - 1, Math.floor(((gx + 0.5) / gw) * imgWidth));
      const alpha = rgba[(sy * imgWidth + sx) * 4 + 3];
      if (alpha >= threshold) {
        rawMask[(gy + 1) * pw + (gx + 1)] = 1;
        opaqueCount++;
      }
    }
  }

  const opaqueRatio = opaqueCount / (gw * gh);
  // 几乎全不透明（普通 JPG）或全透明异常图 -> 优雅降级为切角铆钉废土铁牌
  if (opaqueRatio > 0.94 || opaqueRatio < 0.02) {
    return {
      isTransparentCutout: false,
      points: createChamferRectNormalized(),
      opaqueRatio,
    };
  }

  // 2. 1 像素膨胀，连接细武器/描边并保证立体厚度稳定
  const dilated = new Uint8Array(pw * ph);
  for (let y = 1; y <= gh; y++) {
    for (let x = 1; x <= gw; x++) {
      const idx = y * pw + x;
      if (
        rawMask[idx] ||
        rawMask[idx - 1] ||
        rawMask[idx + 1] ||
        rawMask[idx - pw] ||
        rawMask[idx + pw]
      ) {
        dilated[idx] = 1;
      }
    }
  }

  // 3. 查找最大 4-连通实体（过滤孤立噪点）
  const visited = new Uint8Array(pw * ph);
  let bestCells: number[] = [];
  const queue = new Int32Array(pw * ph);

  for (let y = 1; y <= gh; y++) {
    for (let x = 1; x <= gw; x++) {
      const start = y * pw + x;
      if (!dilated[start] || visited[start]) continue;
      let qHead = 0;
      let qTail = 0;
      queue[qTail++] = start;
      visited[start] = 1;
      const cells: number[] = [];

      while (qHead < qTail) {
        const cur = queue[qHead++];
        cells.push(cur);
        const nb = [cur - 1, cur + 1, cur - pw, cur + pw];
        for (const n of nb) {
          if (dilated[n] && !visited[n]) {
            visited[n] = 1;
            queue[qTail++] = n;
          }
        }
      }
      if (cells.length > bestCells.length) {
        bestCells = cells;
      }
    }
  }

  if (bestCells.length < 4) {
    return {
      isTransparentCutout: false,
      points: createChamferRectNormalized(),
      opaqueRatio,
    };
  }

  const mask = new Uint8Array(pw * ph);
  for (const c of bestCells) mask[c] = 1;

  // 4. 从网格外边界提取严格不自交的有向边环（CCW，图像坐标系 y 向下）
  // 每个单元格 (x, y) 占据 [x, x+1] x [y, y+1]
  // 边编码为 vertexKey -> outgoing vertex list
  const vertKey = (vx: number, vy: number) => vy * (pw + 1) + vx;
  const outgoing = new Map<number, number[]>();
  const addEdge = (x1: number, y1: number, x2: number, y2: number) => {
    const k1 = vertKey(x1, y1);
    const k2 = vertKey(x2, y2);
    const list = outgoing.get(k1);
    if (list) list.push(k2);
    else outgoing.set(k1, [k2]);
  };

  let startVert = -1;
  let startMinY = Infinity;
  let startMinX = Infinity;

  for (let y = 1; y <= gh; y++) {
    for (let x = 1; x <= gw; x++) {
      if (!mask[y * pw + x]) continue;
      // 上邻为空：向右的顶边 (x, y) -> (x+1, y)
      if (!mask[(y - 1) * pw + x]) {
        addEdge(x, y, x + 1, y);
        if (y < startMinY || (y === startMinY && x < startMinX)) {
          startMinY = y;
          startMinX = x;
          startVert = vertKey(x, y);
        }
      }
      // 右邻为空：向下的右边 (x+1, y) -> (x+1, y+1)
      if (!mask[y * pw + (x + 1)]) {
        addEdge(x + 1, y, x + 1, y + 1);
      }
      // 下邻为空：向左的底边 (x+1, y+1) -> (x, y+1)
      if (!mask[(y + 1) * pw + x]) {
        addEdge(x + 1, y + 1, x, y + 1);
      }
      // 左邻为空：向上的左边 (x, y+1) -> (x, y)
      if (!mask[y * pw + (x - 1)]) {
        addEdge(x, y + 1, x, y);
      }
    }
  }

  if (startVert < 0) {
    return {
      isTransparentCutout: false,
      points: createChamferRectNormalized(),
      opaqueRatio,
    };
  }

  // 沿外轮廓行走一圈（遇到鞍点双出边时优先右转以贴紧外边界）
  const rawLoop: Point2D[] = [];
  let curV = startVert;
  let prevDx = 1;
  let prevDy = 0;
  const maxSteps = pw * ph * 4;

  for (let step = 0; step < maxSteps; step++) {
    const vx = curV % (pw + 1);
    const vy = Math.floor(curV / (pw + 1));
    // 归一化到 [0, 1]，并将 y 翻转使 y=0 在脚底、y=1 在头顶
    const nx = Math.max(0, Math.min(1, (vx - 1) / gw));
    const ny = Math.max(0, Math.min(1, 1 - (vy - 1) / gh));
    rawLoop.push({ x: nx, y: ny });

    const nextList = outgoing.get(curV);
    if (!nextList || nextList.length === 0) break;

    let chosenIdx = 0;
    if (nextList.length > 1) {
      // 在图像坐标（y向下）中，顺时针外轮廓的右转优先向量为 (-prevDy, prevDx)
      const prefDx = -prevDy;
      const prefDy = prevDx;
      for (let i = 0; i < nextList.length; i++) {
        const nv = nextList[i];
        const nvx = nv % (pw + 1);
        const nvy = Math.floor(nv / (pw + 1));
        if (nvx - vx === prefDx && nvy - vy === prefDy) {
          chosenIdx = i;
          break;
        }
      }
    }

    const nextV = nextList.splice(chosenIdx, 1)[0];
    const nvx = nextV % (pw + 1);
    const nvy = Math.floor(nextV / (pw + 1));
    prevDx = nvx - vx;
    prevDy = nvy - vy;
    curV = nextV;
    if (curV === startVert) break;
  }

  if (rawLoop.length < 4) {
    return {
      isTransparentCutout: false,
      points: createChamferRectNormalized(),
      opaqueRatio,
    };
  }

  // 5. RDP 简化为干净、无多余锯齿的多边形顶点
  const simplified = simplifyClosedPolygon(rawLoop, eps);

  // 确保面积方向为逆时针（CCW，Three.js Shape 标准正面朝向 +Z）
  let signedArea = 0;
  for (let i = 0; i < simplified.length; i++) {
    const a = simplified[i];
    const b = simplified[(i + 1) % simplified.length];
    signedArea += a.x * b.y - b.x * a.y;
  }
  const ordered = signedArea < 0 ? [...simplified].reverse() : simplified;

  return {
    isTransparentCutout: true,
    points: ordered,
    opaqueRatio,
  };
}

/**
 * 从 HTMLImageElement 或 HTMLCanvasElement 读取 RGBA 并提取轮廓
 */
export function extractContourFromSource(
  source: HTMLImageElement | HTMLCanvasElement,
): AlphaContourResult {
  if (typeof document === 'undefined') {
    return {
      isTransparentCutout: false,
      points: createChamferRectNormalized(),
      opaqueRatio: 1,
    };
  }

  const sampleW = 128;
  const sampleH = 160;
  const canvas = document.createElement('canvas');
  canvas.width = sampleW;
  canvas.height = sampleH;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    return {
      isTransparentCutout: false,
      points: createChamferRectNormalized(),
      opaqueRatio: 1,
    };
  }

  ctx.clearRect(0, 0, sampleW, sampleH);
  ctx.drawImage(source, 0, 0, sampleW, sampleH);
  const imgData = ctx.getImageData(0, 0, sampleW, sampleH);
  return extractAlphaContour(imgData.data, sampleW, sampleH, {
    alphaThreshold: 36,
    gridWidth: 64,
    gridHeight: 80,
    simplifyEpsilon: 0.015,
  });
}

export interface StandeeGeometryBuildResult {
  geometry: THREE.ExtrudeGeometry;
  isRivetedPlaque: boolean;
  vertexCount: number;
}

/**
 * 根据归一化轮廓点构建带倒角与双面归一化 UV 的 3D 立体立牌几何体
 */
export function buildStandeeExtrudeGeometry(
  contour: AlphaContourResult,
  width: number,
  height: number,
): StandeeGeometryBuildResult {
  const pts = contour.points.length >= 3 ? contour.points : createChamferRectNormalized();
  const shape = new THREE.Shape();

  pts.forEach((p, idx) => {
    const wx = (p.x - 0.5) * width;
    const wy = p.y * height;
    if (idx === 0) shape.moveTo(wx, wy);
    else shape.lineTo(wx, wy);
  });
  shape.closePath();

  const isPlaque = !contour.isTransparentCutout;
  const depth = isPlaque ? 0.095 : 0.09;

  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: isPlaque ? 0.018 : 0.016,
    bevelSize: isPlaque ? 0.015 : 0.013,
    bevelSegments: 2,
    curveSegments: 4,
  });

  // 居中厚度，使立牌中轴严格落在 z = 0，脚底落在 y = 0
  geometry.translate(0, 0, -depth / 2);

  // 将所有顶点的 UV 归一化至 [0, 1]，确保正反面精确贴合原画与战损弹孔坐标
  const pos = geometry.attributes.position as THREE.BufferAttribute;
  const uv = geometry.attributes.uv as THREE.BufferAttribute;
  const invW = 1 / Math.max(0.001, width);
  const invH = 1 / Math.max(0.001, height);

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const u = Math.max(0, Math.min(1, x * invW + 0.5));
    const v = Math.max(0, Math.min(1, y * invH));
    uv.setXY(i, u, v);
  }
  uv.needsUpdate = true;
  geometry.computeVertexNormals();
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();

  return {
    geometry,
    isRivetedPlaque: isPlaque,
    vertexCount: pos.count,
  };
}
