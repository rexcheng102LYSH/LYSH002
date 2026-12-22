# 《wasteland》(LYSH001) 跨窗口进度交接单

> **更新日期**：2026-12-22  
> **用途**：供新聊天窗口的哈基米 **3 秒快速接班**，避免在超长老窗口中积累上下文噪音与额度浪费。  
> **维护约定**：每个里程碑完成或准备切换新窗口时更新本文件，始终保持简洁。

---

## 一、当前阶段与 Git 状态快照
- **当前阶段**：**`v0.1.1-alpha.2`（`2bf60d8`）已推送至 `LYSH002`**；当前工作区已完整落地**仿《杀戮尖塔》同款本地房间边界自动存档系统（零数据库 + 原子写盘 `.bak` 回退 + 历史战绩 `run-history.json` + Steam Cloud 目录预留，建议归属小版本 `v0.1.2-alpha.1`）**，保留未提交工作区，待 Rexon 验收后按两回合确认制提交与推送。
- **版本基线**：`v0.1.1-alpha.2`（`2bf60d8`，含主菜单商业级四大按钮改版与内置 Git 移入齿轮设置）。
- **远程仓库**：`origin` → `https://github.com/rexcheng102LYSH/LYSH002.git`（分支 `main`）。
- **隔离确认**：`git config --global` 与全局 `~/.gemini/GEMINI.md` 均未修改，未影响任何其他项目。

---

## 二、已落地且验证通过的模块

| 目录 / 文件 | 职责与现状 |
| :--- | :--- |
| `src/data/` | `constants.ts`、`cards.ts`（10 张初始牌 + Alpha 扩展卡池）、`enemies.ts`、`relics.ts`、`events.ts`、`artManifest.ts`（零数值变动） |
| `src/engine/` | `rng.ts`、`types.ts`（新增 `CombatEntryMeta`）、`mapGenerator.ts`（20F/60点+约束校验）、`combatEngine.ts`（人犬承伤/护盾代挡/溢出免伤/开枪耗弹）、`shopEngine.ts`（子弹 12–18$/10–20发）、`runEngine.ts`（仅补充 `combatEntry` 纯数据元数据）、`saveCodec.ts`（纯 TS 序列化/水合、`SaveFileV1`、`SaveSummary`、`RunRecord`、`decideSaveTransition`、战斗第 1 回合确定性重建、缺 ID 容错与 `schemaVersion` 校验） |
| `src/codex/` | `glossary.ts`、`codexIndex.ts`、`codexStore.ts`（零副本实时推导 + Vite HMR 体检） |
| `src/components/` | `TitleScreen.tsx`（四大按钮 + 「继续游戏」点亮与进度摘要 + 坏档/恢复提示）、`TopBar.tsx`（「保存并返回主菜单」+ 齿轮设置 + 遗物查图鉴）、`MapView.tsx`、`CombatView.tsx`、`CardComponent.tsx`、`RewardView.tsx`、`ShopView.tsx`、`CampfireView.tsx`、`EventView.tsx`、`DeckModal.tsx`、`SettingsModal.tsx`（三套风格切换 / 声音 / 护眼 / 本地存档目录与战绩数 / 二次确认「放弃本局」 / 内置 Git 入口）、`codex/`、`GitConsoleModal.tsx`（`F9`） |
| `src/services/` | `saveClient.ts`（Electron IPC 优先 + 浏览器 `localStorage` 双槽 `.bak` 透明降级）、`audioEngine.ts`、`settings.ts`、`codexProgress.ts`、`gitClient.ts` |
| `src/styles/` | `wasteland.css`、`themes.css`（三套主题 + 「继续游戏」点亮样式 / 覆盖确认弹窗 / 放弃本局 / 三套风格适配自动存档微提示浮标）、`codex.css` |
| `server/git-service.mjs` | 本地 Git 服务（测试版内置，Steam 正式版剥离） |
| `electron/` | `main.cjs`（集成 Steamworks 账号隔离与 `save:*` IPC）、`preload.cjs`（暴露 `window.electronSave`）、`save-service.cjs`（`userData/saves/<accountId>/` 原子写入 `.tmp -> .bak -> .json`、防路径穿越、坏档自动回退 `.bak`、`run-history.json` 保留最近 500 条）、`steamworks-bridge.cjs` |
| `public/assets/art/` | 首批 6 张 Nano Banana 废土风立绘与初始卡画（`.jpg`） |
| `tests/` | `combat.test.ts`（11）、`shop.test.ts`（2）、`codex.test.ts`（5）、`save.test.ts`（9）、`mapGenerator.test.ts`（1，1000 种子）、`gitService.test.ts`（2） |

---

## 三、最近一次验证结果
- `npm.cmd run typecheck`：通过（0 报错）
- `npm.cmd test`：**6 个测试文件，30 项用例全部通过**
- `npm.cmd run build`：通过（`base: './'` + 相对美术路径已验证）
- `npm.cmd run dist:win`：已刷新 **`release\win-unpacked\wasteland.exe`**（`release/` 已在 `.gitignore` 中忽略，不会污染 Git）

---

## 四、绝对红线（新窗口必守）
1. 官方项目名固定为 **`wasteland`**，严禁擅自改名或另起别名。
2. 严禁修改任何全局 Git 或全局用户配置（不影响其他项目）。
3. 严格执行 **两回合确认制**（第 1 回合只原样展示 `Summary`/`Tag`/中文 `Description` 预览并停手；第 2 回合获 Rexon 再次同意后才执行；**日常 push 不打 tag，仅每个正式版本更新/里程碑时才打 tag**；遇远端冲突绝不擅自 `merge`/`rebase`/`force-push`）。
4. 触发 Antigravity 系统英文权限弹窗前，**先用中文向 Rexon 请示说明**并提示英文按钮含义；`toolSummary` 全中文；内部推理语言不限以保代码质量。
5. 重大架构调整或新模块先与 Rexon 讨论拍板再动手写代码。

---

## 五、下一步候选事项 & 已知注意点
- 验收本地自动存档系统后按两回合确认制发布小更新（建议 **`v0.1.2-alpha.1`**，打 tag）；
- 确认 [docs/GDD.md](GDD.md) 第五节中的 **3 个边界问题**（手牌/牌库上限、狗未击昏战后是否回满、基础费用）；
- 进入 Phase 1：按 Rexon 策划扩充正式卡牌、怪物、BOSS、遗物与随机事件，并补充 Nano Banana 卡画；
- *(Steam 正式发行版：执行 `npm.cmd run dist:steam` 会剥离前端 `F9` Git 测试面板；存档路径已天然支持 Steam Auto-Cloud 同步 `WinAppDataRoaming/wasteland/saves/` 下 `*.json`；后期接 `steamworks.js` 并替换专属应用图标 `.ico`。)*

## 六、新窗口无缝开场口令（直接复制发送即可）
```text
请先阅读 AGENTS.md、docs/GDD.md 和 docs/HANDOFF.md 了解《wasteland》当前状态，遵守所有项目规则。接下来我们继续做：
```
