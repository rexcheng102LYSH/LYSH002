# wasteland (Project LYSH001)

Steam 商业级末世废土风格 · 一人一狗 · 回合制牌组构筑 Roguelike（类 *Slay the Spire*）。

## 核心架构
- **核心引擎 (`src/engine/`)**：纯 TypeScript 无 UI 依赖确定性引擎（支持 Seed 复现与 Vitest 万局自动化测试）。
- **策划配置表 (`src/data/`)**：卡牌、怪物、遗物、随机事件、全局数值与 Nano Banana 美术映射清单分离，零代码负担扩充内容。
- **表现层 (`src/components/` + `src/styles/`)**：React 19 + Canvas 废土沙尘/枪焰特效层 + Web Audio 程序化废土音效。
- **测试版内置 Git 控制台 (`server/git-service.mjs` + `F9`)**：预绑定 `rexcheng102LYSH`，支持游戏内状态监控、创建快照/标签、拉取更新、安全回滚（自动打 `backup/pre-rollback-*` 防丢失备份标签）。
- **Steam 发行层 (`electron/`)**：Electron + `steamworks.js` 桥接骨架，正式版打包时通过 `npm run build:steam` 自动剥离内置 Git 测试面板。

## 快速启动（支持一键最新窗口 & 独立 `.exe`）
- **日常测试推荐**：直接双击根目录 **`启动wasteland.bat`**（自动构建最新源码并以 Electron 独立窗口打开，无浏览器、无 `localhost`）。
- **独立 `.exe` 包**：直接双击 **`release\win-unpacked\wasteland.exe`**（里程碑完成后 AI 会自动同步刷新）。

```powershell
npm.cmd install
npm.cmd run app            # 构建并直接启动最新 Electron 独立窗口
npm.cmd run dist:win       # 离线快速刷新 release/win-unpacked/wasteland.exe
npm.cmd run dist:portable  # 打包单文件便携版 release/wasteland.exe
npm.cmd run dist:steam     # Steam 正式发行构建（自动剥离 F9 Git 控制台）
npm.cmd test               # 运行战斗、小贩、1000种子地图约束与 Git 服务测试
npm.cmd run build          # TypeScript 类型检查 + 生产构建
```

## 项目文档与跨 AI / 跨窗口统一调度
- [AGENTS.md](AGENTS.md)：**全 AI 统一主规范（单点真相）**，适用于 Codex / ChatGPT、Cursor、Windsurf、Antigravity、Claude 等。
- [GEMINI.md](GEMINI.md) / [CLAUDE.md](CLAUDE.md) / [.github/copilot-instructions.md](.github/copilot-instructions.md)：各工具自动加载的轻量入口，统一指向 `AGENTS.md`。
- [docs/AI_BRIEFING.md](docs/AI_BRIEFING.md)：给 **网页端 ChatGPT / Claude / Gemini** 一键复制粘贴的通用简报。
- [docs/GDD.md](docs/GDD.md)：已拍板的策划数值、战斗规则、地图规则、美术管线与待确认边界问题。
- [docs/HANDOFF.md](docs/HANDOFF.md)：当前开发进度、验证快照与新窗口交接开场口令。

## 游戏内测试快捷键
- `F9`：打开/关闭 **测试版内置 Git 版本控制台**（安全回滚 / 差异预览 / 本地快照 / 拉取更新）。
