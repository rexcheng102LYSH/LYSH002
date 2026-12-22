# CLAUDE.md — 《wasteland》(Project LYSH001)

本项目所有AI统一遵循根目录主规范 **[AGENTS.md](AGENTS.md)**（单点真相）。

接手任务前请依次阅读：
1. [AGENTS.md](AGENTS.md) — 大目标、角色分工（Rexon = 制作人/主策划）、GitHub Desktop 约束、架构红线与中文交互规范。
2. [docs/GDD.md](docs/GDD.md) — 已拍板的游戏策划、数值、地图与美术管线。
3. [docs/HANDOFF.md](docs/HANDOFF.md) — 当前进度、验证状态与待拍板事项。

核心提醒：
- 官方作品名固定为 **`wasteland`**，禁止改名或影响 `LYSH001` 以外的全局配置。
- 未经 Rexon 预览确认严禁 `git commit` / `git tag` / `git push`（先预览 `Summary` / `Tag` / `Description`，同意后再由 AI 自动提交推送）。
- 改完代码运行 `npm.cmd run typecheck` 与 `npm.cmd test`，收工前同步更新 `docs/HANDOFF.md`。
