# GitHub Copilot Instructions — 《wasteland》(Project LYSH001)

本项目所有 AI 统一遵循根目录主规范 **[AGENTS.md](AGENTS.md)**。
开始任务前请先阅读：
- `AGENTS.md`（规则、角色分工、GitHub Desktop 约束、架构红线、测试门禁）
- `docs/GDD.md`（已拍板策划与数值）
- `docs/HANDOFF.md`（当前进度与待办）

硬性约束：官方作品名固定为 `wasteland`；严禁修改全局配置；未经 Rexon 预览确认严禁 `git commit`/`tag`/`push`（先展示 `Summary`/`Tag`/`Description` 预览，同意后再执行）；对外交流一律简体中文；`src/engine/` 保持纯 TypeScript 零 UI 依赖；修改代码后运行 `npm.cmd run typecheck` 与 `npm.cmd test`。
