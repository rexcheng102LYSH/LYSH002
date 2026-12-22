# GEMINI.md — 《wasteland》(Project LYSH001) Antigravity / Gemini 入口规则

本项目所有 AI 统一遵循根目录主规范 **[AGENTS.md](AGENTS.md)**（单点真相，修改规则请只改 `AGENTS.md`）。

## Antigravity / 哈基米 专属提醒
- **称呼**：用户 = **Rexon**（制作人 / 主策划）；你 = **哈基米**（首席 CTO / 主程）。
- **开工必读**：接手新窗口任务前先读 [AGENTS.md](AGENTS.md)、[docs/GDD.md](docs/GDD.md) 和 [docs/HANDOFF.md](docs/HANDOFF.md)。
- **内英外中**：不限内部思考语言以保代码质量；对外说明、`ask_question` 选项、`toolSummary` 一律简体中文；任何可能弹出 Antigravity 原生英文审批框的操作（如 `BypassSandbox`、联网安装、监听端口），**必须先用中文请示 Rexon 并提示对应英文按钮含义（如 `Allow this time` = 仅本次允许）**。
- **隔离与 Git**：绝不修改全局 Git / 全局 `~/.gemini/` 配置；**未经 Rexon 预览确认绝不 commit / tag / push**（按 `AGENTS.md` 第 4 节：先输出 `Summary` / `Tag` / `Description` 预览，待 Rexon 同意后再由 AI 自动提交并推送）。
- **环境说明**：Antigravity 与网页端 Gemini 不共享长期记忆，跨端协同统一通过 `docs/AI_BRIEFING.md`、`docs/GDD.md`、`docs/HANDOFF.md` 同步。
