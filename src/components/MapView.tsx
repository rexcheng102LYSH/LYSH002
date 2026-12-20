import React, { useEffect, useRef } from 'react';
import { GAME_CONSTANTS } from '../data/constants';
import { getAvailableNextNodeIds } from '../engine/runEngine';
import type { MapNode, MapNodeType, RunState } from '../engine/types';

interface MapViewProps {
  run: RunState;
  onSelectNode: (nodeId: string) => void;
}

const NODE_META: Record<
  MapNodeType,
  { label: string; desc: string; color: string; badge: string }
> = {
  weak_enemy: {
    label: '弱怪池',
    desc: '前6层全部小怪为弱怪；胜利获得 1 次卡牌奖励',
    color: '#c9a66b',
    badge: '弱',
  },
  strong_enemy: {
    label: '强怪池',
    desc: '6层后每层+8%刷新概率；独立重装徽章，胜利获得 2 次卡牌奖励',
    color: '#f97316',
    badge: '强',
  },
  elite: {
    label: '精英掠夺者',
    desc: '前6层不刷新，7层起8%概率；奖励 2 次卡牌 + 1 个遗物',
    color: '#ef4444',
    badge: '精',
  },
  campfire: {
    label: '废土篝火',
    desc: '8%随机出现，第5/10/15/19层必出，不相邻；可休整或强化卡牌',
    color: '#fb923c',
    badge: '火',
  },
  merchant: {
    label: '废土小贩',
    desc: '6%概率且全图至少1个、不相邻；出售子弹(12-18$, 10-20发)与物资',
    color: '#eab308',
    badge: '商',
  },
  event: {
    label: '未知遭遇',
    desc: '10%概率出现废土随机事件',
    color: '#38bdf8',
    badge: '?',
  },
  boss: {
    label: '最终 BOSS',
    desc: '第20层第一幕守关首领：焚炉军阀·铁颚',
    color: '#dc2626',
    badge: '王',
  },
};

/**
 * 专门为每类节点设计的差异化 SVG 图标（弱怪池 vs 强怪池一眼可辨！）
 */
function renderNodeIcon(type: MapNodeType) {
  switch (type) {
    case 'weak_enemy':
      // 弱怪：简洁朽骨骷髅（沙黄色）
      return (
        <svg viewBox="0 0 24 24" className="wl-node-svg">
          <path
            d="M12 4C8.1 4 5 6.9 5 10.6c0 2.2 1.1 4.1 2.8 5.2V18c0 .8.6 1.5 1.4 1.5h5.6c.8 0 1.4-.7 1.4-1.5v-2.2c1.7-1.1 2.8-3 2.8-5.2C19 6.9 15.9 4 12 4z"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
          />
          <circle cx="9.4" cy="10.8" r="1.4" fill="currentColor" />
          <circle cx="14.6" cy="10.8" r="1.4" fill="currentColor" />
          <path d="M10 16.5v2M14 16.5v2" stroke="currentColor" strokeWidth="1.6" />
        </svg>
      );
    case 'strong_enemy':
      // 强怪：双角尖刺重装凶兽徽章 + 交叉利刃（烈焰橙红，极具压迫感！）
      return (
        <svg viewBox="0 0 24 24" className="wl-node-svg">
          <path
            d="M4 5l4 4M20 5l-4 4M7 7l5-3 5 3 2 5-3 7H8l-3-7 2-5z"
            fill="currentColor"
            fillOpacity="0.22"
            stroke="currentColor"
            strokeWidth="1.9"
            strokeLinejoin="round"
          />
          <path d="M8.5 11.5l2 1.2-2 .8zM15.5 11.5l-2 1.2 2 .8z" fill="currentColor" />
          <path d="M9 16h6M10.5 15v2.5M13.5 15v2.5" stroke="currentColor" strokeWidth="1.7" />
        </svg>
      );
    case 'elite':
      // 精英：带尖角王冠的赤红恶鬼头颅
      return (
        <svg viewBox="0 0 24 24" className="wl-node-svg">
          <path
            d="M4 3l3.5 5L12 4l4.5 4L20 3l-1 9c0 4.2-3 7.5-7 8.5-4-1-7-4.3-7-8.5L4 3z"
            fill="currentColor"
            fillOpacity="0.26"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinejoin="round"
          />
          <circle cx="9.2" cy="12" r="1.5" fill="currentColor" />
          <circle cx="14.8" cy="12" r="1.5" fill="currentColor" />
          <path d="M9.5 16.5h5" stroke="currentColor" strokeWidth="1.8" />
        </svg>
      );
    case 'campfire':
      // 篝火：双层跳跃火焰 + 柴木
      return (
        <svg viewBox="0 0 24 24" className="wl-node-svg">
          <path
            d="M12 3.5c2.2 3.1 4.5 5.4 4.5 8.5a4.5 4.5 0 1 1-9 0c0-1.6.7-3 1.8-4.4.2 1.4.8 2 1.5 2.4-.3-2.5.4-4.7 1.2-6.5z"
            fill="currentColor"
            fillOpacity="0.28"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinejoin="round"
          />
          <path d="M6 19.5l12-2.5M6 17l12 2.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      );
    case 'merchant':
      // 小贩：废土钱袋 + $ 印记
      return (
        <svg viewBox="0 0 24 24" className="wl-node-svg">
          <path
            d="M9 4h6l-1.3 3h-3.4L9 4zM7 10.5C7 8.5 8.8 7 12 7s5 1.5 5 3.5c0 4.5 2 6.5-5 8.5-7-2-5-4-5-8.5z"
            fill="currentColor"
            fillOpacity="0.2"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinejoin="round"
          />
          <text x="12" y="15.5" textAnchor="middle" fontSize="8.5" fontWeight="900" fill="currentColor">
            $
          </text>
        </svg>
      );
    case 'event':
      // 随机事件：醒目问号路牌
      return (
        <svg viewBox="0 0 24 24" className="wl-node-svg">
          <path
            d="M9.2 8.8a3 3 0 1 1 4.8 2.4c-.9.7-1.8 1.3-1.8 2.6v.7"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.3"
            strokeLinecap="round"
          />
          <circle cx="12.2" cy="18.2" r="1.4" fill="currentColor" />
        </svg>
      );
    case 'boss':
      // 最终 BOSS：焚炉巨兽皇冠骷髅
      return (
        <svg viewBox="0 0 24 24" className="wl-node-svg">
          <path
            d="M3 7l4.5 4L12 4l4.5 7L21 7l-2 11H5L3 7z"
            fill="currentColor"
            fillOpacity="0.3"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinejoin="round"
          />
          <circle cx="9.2" cy="14" r="1.4" fill="currentColor" />
          <circle cx="14.8" cy="14" r="1.4" fill="currentColor" />
        </svg>
      );
  }
}

const SVG_WIDTH = 760;
const ROW_HEIGHT = 76;
const TOP_PAD = 72;
const BOTTOM_PAD = 64;
const TOTAL_HEIGHT = TOP_PAD + BOTTOM_PAD + (GAME_CONSTANTS.MAP_TOTAL_FLOORS - 1) * ROW_HEIGHT;

function getNodePos(node: MapNode): { x: number; y: number } {
  const usableW = SVG_WIDTH - 140;
  const colStep = usableW / (GAME_CONSTANTS.MAP_COLUMNS - 1);
  const x = node.type === 'boss' ? SVG_WIDTH / 2 : 70 + node.col * colStep;
  // 第 1 层在最底部，第 20 层 BOSS 在最顶部
  const y = TOP_PAD + (GAME_CONSTANTS.MAP_TOTAL_FLOORS - node.floor) * ROW_HEIGHT;
  return { x, y };
}

export const MapView: React.FC<MapViewProps> = ({ run, onSelectNode }) => {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const availableIds = new Set(getAvailableNextNodeIds(run));
  const fixedCampfireFloors = new Set<number>(GAME_CONSTANTS.MAP_FIXED_CAMPFIRE_FLOORS);

  // 自动滚动到玩家当前楼层（默认从底部第 1 层往上爬）
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const focusFloor = Math.min(GAME_CONSTANTS.MAP_TOTAL_FLOORS, Math.max(1, run.currentFloor + 1));
    const focusY = TOP_PAD + (GAME_CONSTANTS.MAP_TOTAL_FLOORS - focusFloor) * ROW_HEIGHT;
    const targetScrollTop = Math.max(0, focusY - el.clientHeight * 0.65);
    el.scrollTo({ top: targetScrollTop, behavior: 'smooth' });
  }, [run.currentFloor]);

  const allNodes = Object.values(run.map.nodes);
  const counts = run.map.stats.countsByType;

  return (
    <div className="wl-map-layout">
      {/* 左侧主地图卷轴 */}
      <div className="wl-map-canvas-wrap" ref={scrollRef}>
        <div className="wl-map-canvas" style={{ width: SVG_WIDTH, height: TOTAL_HEIGHT }}>
          {/* 背景楼层标尺线 */}
          {Array.from({ length: GAME_CONSTANTS.MAP_TOTAL_FLOORS }, (_, i) => {
            const floor = i + 1;
            const y = TOP_PAD + (GAME_CONSTANTS.MAP_TOTAL_FLOORS - floor) * ROW_HEIGHT;
            const isFixedCampfire = fixedCampfireFloors.has(floor);
            const strongRate =
              floor <= 6 ? 0 : Math.min(100, (floor - 6) * 8);
            return (
              <div
                key={floor}
                className={`wl-floor-band ${isFixedCampfire ? 'wl-floor-band--campfire' : ''}`}
                style={{ top: y - 14 }}
              >
                <span className="wl-floor-band__num">F{floor}</span>
                {isFixedCampfire && <span className="wl-floor-band__tag">固定篝火层</span>}
                {floor === 7 && <span className="wl-floor-band__tag wl-floor-band__tag--danger">强怪/精英解锁</span>}
                {floor > 6 && floor < 19 && !isFixedCampfire && (
                  <span className="wl-floor-band__prob">强怪 {strongRate}%</span>
                )}
              </div>
            );
          })}

          {/* SVG 路线连接线 */}
          <svg
            className="wl-map-lines"
            width={SVG_WIDTH}
            height={TOTAL_HEIGHT}
            viewBox={`0 0 ${SVG_WIDTH} ${TOTAL_HEIGHT}`}
          >
            {allNodes.map((node) => {
              const p1 = getNodePos(node);
              return node.nextIds.map((nextId) => {
                const nextNode = run.map.nodes[nextId];
                if (!nextNode) return null;
                const p2 = getNodePos(nextNode);
                const isTraversed = node.visited && nextNode.visited;
                const isNextStep = run.currentNodeId === node.id && availableIds.has(nextId);
                const midY = (p1.y + p2.y) / 2;

                return (
                  <path
                    key={`${node.id}-${nextId}`}
                    d={`M ${p1.x} ${p1.y} C ${p1.x} ${midY}, ${p2.x} ${midY}, ${p2.x} ${p2.y}`}
                    className={[
                      'wl-map-edge',
                      isTraversed ? 'wl-map-edge--visited' : '',
                      isNextStep ? 'wl-map-edge--available' : '',
                    ].join(' ')}
                  />
                );
              });
            })}
          </svg>

          {/* 节点按钮 */}
          {allNodes.map((node) => {
            const { x, y } = getNodePos(node);
            const meta = NODE_META[node.type];
            const isAvailable = availableIds.has(node.id);
            const isCurrent = run.currentNodeId === node.id;

            return (
              <button
                key={node.id}
                type="button"
                disabled={!isAvailable}
                onClick={() => onSelectNode(node.id)}
                style={{
                  left: x,
                  top: y,
                  ['--node-color' as string]: meta.color,
                }}
                title={`第 ${node.floor} 层 · ${meta.label} — ${meta.desc}`}
                className={[
                  'wl-map-node',
                  `wl-map-node--${node.type}`,
                  isAvailable ? 'wl-map-node--available' : '',
                  node.visited ? 'wl-map-node--visited' : '',
                  isCurrent ? 'wl-map-node--current' : '',
                ]
                  .filter(Boolean)
                  .join(' ')}
              >
                {renderNodeIcon(node.type)}
                <span className="wl-map-node__mini-tag">{meta.badge}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* 右侧废土战术图例 & 地图规则实时校验面板 */}
      <aside className="wl-map-sidebar">
        <div className="wl-panel-box">
          <div className="wl-panel-box__eyebrow">第一幕 · 荒原公路</div>
          <h2 className="wl-panel-box__title">行进路线图</h2>
          <p className="wl-panel-box__desc">
            {run.currentFloor === 0
              ? '请点击最底部第 1 层的任意【弱怪池】节点启程。'
              : `当前位于第 ${run.currentFloor} 层，请选择发光的下一层路线节点。`}
          </p>

          <div className="wl-map-metrics">
            <div className="wl-metric">
              <span className="wl-metric__label">路径总节点（除BOSS）</span>
              <strong className="wl-metric__val">{run.map.stats.nonBossCount} / 60</strong>
            </div>
            <div className="wl-metric">
              <span className="wl-metric__label">地图种子 Seed</span>
              <strong className="wl-metric__val">#{run.seed}</strong>
            </div>
          </div>
        </div>

        <div className="wl-panel-box">
          <h3 className="wl-panel-box__subtitle">图标区分与本局分布</h3>
          <div className="wl-legend-list">
            {(Object.keys(NODE_META) as MapNodeType[]).map((type) => {
              const meta = NODE_META[type];
              return (
                <div key={type} className="wl-legend-item">
                  <div
                    className="wl-legend-icon"
                    style={{ color: meta.color, borderColor: meta.color }}
                  >
                    {renderNodeIcon(type)}
                  </div>
                  <div className="wl-legend-info">
                    <div className="wl-legend-row">
                      <strong>{meta.label}</strong>
                      <span className="wl-legend-count">×{counts[type]}</span>
                    </div>
                    <p>{meta.desc}</p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </aside>
    </div>
  );
};
