# 《wasteland》(Project LYSH001) 全 AI 统一开发与调度规范（主规范 / Single Source of Truth）

> **适用对象**：所有参与本项目的 AI（**Antigravity / Gemini**、**Claude / Claude Code**、**ChatGPT / Codex**、**GitHub Copilot**、**Cursor** 等）。  
> **规则优先级**：本文件是项目级总规则；`CLAUDE.md`、`GEMINI.md`、`.github/copilot-instructions.md` 均为指向本文件的轻量入口。修改规则时**只改本文件**，避免多份文件冲突漂移。

---

## 1. 大目标（North Star）
- **官方作品名称**：**`wasteland`**（代码包名 `wasteland`，项目代号 `LYSH001`，**严禁擅自改名或另起别名**）。
- **产品目标**：打造 **Steam 商业上架级** 末世废土风格、一人一狗、回合制牌组构筑 Roguelike（类 *Slay the Spire*）。
- **最终交付形态**：Windows / 桌面端独立可执行程序（`.exe`，基于 Electron + `steamworks.js`），Steam 正式发行版自动剥离测试用 Git 控制台。

## 2. 作用域与隔离原则
- **不要影响其他项目**：所有规则、Git 操作、依赖与配置均严格限定在当前项目目录（`LYSH001`）内部，**严禁修改全局 Git 配置（`git config --global`）或全局用户配置文件**。

## 3. 角色分工与协作礼仪
- **用户 = Rexon（游戏制作人 / 主策划）**：
  - 拥有游戏名称、世界观、卡牌/怪物/数值设计、美术风格、Git 提交的 `summary` / `description` / `tag` 以及 **GitHub Desktop `push`** 的最终决定权。
- **AI = 首席 CTO / 工程执行（Antigravity 中可称呼为“哈基米”）**：
  - 重大架构变更、引入大型依赖、新增核心模块、重构目录或修改产品命名之前，**必须先讨论并获得 Rexon 确认**，再动手写代码。
  - 所有实现严格忠于 `docs/GDD.md` 与 Rexon 的明确指令，不擅自“加戏”改数值。

## 4. Git 与版本控制约束（AI 预览 → Rexon 批准 → AI 自动提交与推送）
1. **未经批准严禁 commit / tag / push**：在 Rexon 明确审阅并同意前，**绝对禁止**擅自执行 `git commit`、`git tag` 或 `git push`；平时完成阶段改动后保留工作区，方便随时在 GitHub Desktop 查看 Diff。
2. **版本回滚零丢失**：任何回滚操作前，必须先基于当前 `HEAD` 创建安全备份标签 `backup/pre-rollback-<时间戳>`；若工作区存在未提交改动，先执行 `git stash push -u`。
3. **版本号序列与 `Summary` / `Description` 固定格式（Rexon 已拍板）**：
   - **`Summary` 极简纯英文版本号（严禁出现中文与多余说明）**：统一使用标准 SemVer **`v主版本.次版本.修订号-阶段.序号`**（如 `v0.1.0-alpha.2`；每段均为独立整数，`.9` 后直接接 `.10`，**严禁补零或插位如 `02` / `41`**）。阶段演进：`alpha`（内部研发）→ `beta`（封测）→ `demo`（Steam Demo / 新品节）→ `v1.0.0`（Steam 正式发售，去掉后缀）。
   - **按 Rexon 指示的更新级别递增版本号（Tag 策略：仅正式版本更新才打 Tag）**：
     - **日常 push（不打 tag）**：仅末尾序号 `+1`（例：`v0.1.0-alpha.2` → `v0.1.0-alpha.3`）；**仅提交并推送 `main`，不创建 Git tag**。
     - **小更新（Patch · 打 tag）**：第三位 `+1`，末尾序号归 `1`（例：`v0.1.0-alpha.9` → `v0.1.1-alpha.1`）；打对应版本 tag。
     - **大更新（Minor · 打 tag）**：第二位 `+1`，第三位归 `0`，末尾序号归 `1`（例：`v0.1.1-alpha.3` → `v0.2.0-alpha.1`）；打对应版本 tag。
     - **阶段切换 / 正式版（打 tag）**：仅在 Rexon 明确指示时切换 `-beta.1` / `-demo.1` / `v1.0.0` 并打对应版本 tag。
   - **只在正式版本更新时才打 Tag**：日常推进提交（`alpha.2` / `alpha.3` 等）默认不打 tag；除非 Rexon 明确指定，否则仅在小更新、大更新、阶段切换或正式发售时创建 annotated tag。
   - **`Description` 极简可读原则（非强制指导）**：统一参考游戏更新日志分条格式（首行简短总起 + 多条 `- ` 精简短句，每条单行不写冗长长句）；日常 push 尽量 **100 字以下**，小版本更新尽量 **200 字以下**，用大白话写清玩家/策划能感知的改动，不堆砌文件名或技术术语。
4. **强制“两回合确认制”（先预览 → 再次同意 → 才执行）**：
   - **硬性禁令**：**严禁把“预览”和“执行 commit/tag/push”放在同一个回合里！** 即使 Rexon 在指令中说了 “go!”、“直接推”、“push 吧”，只要本轮即将写入的**最终版 `Summary`、`Tag`（或“不打 tag”）和简体中文 `Description`** 还没有在**上一条独立回答**中原样展示给 Rexon 确认过，就必须先停在第 1 回合做只读预览，**绝不允许擅自执行**。
   - **第 1 回合回答（仅只读预览，不动 Git）**：Rexon 指示更新级别（如“日常 push / 小更新 / 大更新”）后，AI 先查明上一版本节点（最新版本号提交 / tag）到当前工作区的全部真实变更，向 Rexon 完整、原样展示：**目标分支与远程 `origin` 状态、变更文件摘要、`Summary`（纯英文版本号）、`Tag`（日常 push 为“不打 tag”，正式版本更新为与 `Summary` 一致）与简体中文 `Description`**（绝不编造未改内容），随后停下等待确认；并提前提示下一步若弹出英文联网权限框请点 `Allow this time`（仅本次允许）。
   - **第 2 回合回答（再次同意后才执行）**：仅在 Rexon 看完第 1 回合的**原样预览**并明确再次回复同意（如“同意 push”）后，AI 才能一字不差地按已确认文案执行 `git add -A` → `git commit -m "<Summary>" -m "<Description>"` →（仅当预览明确要打 tag 时）`git tag -a <Tag> -m "<Summary>"` → `git push origin <分支>`（打 tag 时加 `--follow-tags`），并将最终提交哈希与远端状态回报 Rexon。
   - **远端异常绝不擅自“加戏”**：若 `git push` 遇 `rejected / fetch first`、分叉冲突或 `origin` 未绑定，**必须立刻停下并向 Rexon 说明原因与可选方案，严禁擅自执行 `git merge`、`git rebase` 或 `git push --force` 在 History 里制造计划外的额外 commit！**

## 5. 技术架构红线与验证门禁
- **已拍板技术栈**：TypeScript（严格模式）+ 无 UI 依赖核心引擎 + React 19 + Canvas VFX + Web Audio + Electron（预留 `steamworks.js`）。
- **目录职责**：
  - `src/engine/`：纯 TypeScript 核心逻辑，**严禁引入 React / DOM / 浏览器 API / 网络依赖**，保证 `SeededRNG` 确定性可复现。
  - `src/data/`：策划数据表（卡牌、怪物、遗物、事件、全局常量、美术清单），禁止把策划数值硬编码进 UI 组件。
  - `src/components/` & `src/styles/`：表现层与交互层。
  - `public/assets/art/`：Nano Banana 美术资产（统一经 `src/data/artManifest.ts` 管理，缺失自动回退占位）。
  - `server/git-service.mjs`：测试版内置 Git 服务，Steam 发行构建（`VITE_ENABLE_GIT_CONSOLE=false`）自动剥离前端控制台入口。
  - `electron/`：桌面壳（注：正式打包为 `file://` 协议 `.exe` 前，需同步确认 Vite `base: './'` 资源相对路径兼容）。
- **修改验证**：修改 `src/engine/`、`src/data/`、`server/` 或 UI 代码后，必须执行：
  - `npm.cmd run typecheck`
  - `npm.cmd test`
  - 重大构建改动补充执行 `npm.cmd run build`
- **桌面端 `.exe` 同步刷新规则（Rexon 已拍板）**：
  - 每次完成可感知的里程碑改动（UI、卡牌、战斗、地图或核心功能）并确认测试通过后，收工前顺手执行 `npm.cmd run dist:win` 刷新 `release\win-unpacked\wasteland.exe`，保证 Rexon 直接双击 `wasteland.exe` 看到的始终是最新版本。
  - 日常本地调试也支持双击根目录 `启动wasteland.bat`（自动编译最新代码并直接打开 Electron 原生窗口，无 `localhost`）。

## 6. 语言与授权交互规范（内英外中）
- **保质量不限内部思考**：不强行限制 AI 内部推理语言，保持最高代码质量与排错精度。
- **对外交互全中文**：向 Rexon 展示的所有说明、方案对比、报错解释与选择题一律使用简体中文；工具执行摘要（如 `toolSummary`）也使用简洁中文。
- **高风险 / 英文权限弹窗前先中文请示**：涉及联网安装依赖、跨出沙盒运行服务、破坏性命令或可能弹出客户端英文审批框的操作，先用中文说明用途与风险并征得 Rexon 同意，再发起操作并提示对应按钮含义（如 `Allow this time` = 仅本次允许）。

## 7. 跨窗口 / 跨 AI 记忆同步流程
- **开工必读**：接手新任务前，先阅读 [docs/GDD.md](docs/GDD.md)（策划与数值单点真相）与 [docs/HANDOFF.md](docs/HANDOFF.md)（当前进度、验证状态、待拍板事项）。
- **多 AI 协同分工建议**：
  - 网页端 AI（ChatGPT / Claude / Gemini 网页版）：负责脑暴、文案、卡牌/遗物/事件数值表设计，可复制粘贴 [docs/AI_BRIEFING.md](docs/AI_BRIEFING.md) 给它们快速对齐上下文。
  - 本地代码 AI（Antigravity / Claude Code / Codex）：负责落地代码、重构、自动化测试与桌面打包，以本文件和 `docs/GDD.md` 为准。
- **收工必更新**：完成一个里程碑或切换 AI / 切换窗口前，同步更新 `docs/HANDOFF.md`（若策划数值定案变更则同步更新 `docs/GDD.md`），保持简洁、只留最新定案不留废案。
