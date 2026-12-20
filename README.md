# 尘土与獠牙 · Dust & Fang (Project LYSH001)

Steam 商业级末世废土风格 · 一人一狗 · 回合制牌组构筑 Roguelike（类 *Slay the Spire*）。

## 核心架构
- **核心引擎 (`src/engine/`)**：纯 TypeScript 无 UI 依赖确定性引擎（支持 Seed 复现与 Vitest 万局自动化测试）。
- **策划配置表 (`src/data/`)**：卡牌、怪物、遗物、随机事件、全局数值与 Nano Banana 美术映射清单分离，零代码负担扩充内容。
- **表现层 (`src/components/` + `src/styles/`)**：React 19 + Canvas 废土沙尘/枪焰特效层 + Web Audio 程序化废土音效。
- **测试版内置 Git 控制台 (`server/git-service.mjs` + `F9`)**：预绑定 `rexcheng102LYSH`，支持游戏内状态监控、创建快照/标签、拉取更新、安全回滚（自动打 `backup/pre-rollback-*` 防丢失备份标签）。
- **Steam 发行层 (`electron/`)**：Electron + `steamworks.js` 桥接骨架，正式版打包时通过 `npm run build:steam` 自动剥离内置 Git 测试面板。

## 快速启动
```powershell
npm.cmd install
npm.cmd run dev       # 启动本地开发与内置 Git 中间件 (http://localhost:5173)
npm.cmd test          # 运行战斗、小贩、1000种子地图约束与 Git 服务测试
npm.cmd run build     # TypeScript 类型检查 + 生产构建
```

## 游戏内测试快捷键
- `F9`：打开/关闭 **测试版内置 Git 版本控制台**（更新 / 快照 / 安全回滚 / 绑定 GitHub 远程仓）。
